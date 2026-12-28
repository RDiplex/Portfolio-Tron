import '@fontsource-variable/saira/wdth.css';
import './style.css';
import * as THREE from 'three';
import { toSVG } from './glyphs.js';
import { createIntro, INTRO_END, INTRO_SHORT } from './intro.js';
import { createGrid } from './grid.js';
import { createPost } from './post.js';
import { clamp01 } from './curves.js';

const root = document.documentElement;
const canvas = document.querySelector('#scene');
const skip = document.querySelector('#skip');
const replay = document.querySelector('#replay');
const sections = [...document.querySelectorAll('main > section')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

document.querySelector('#mark').innerHTML = toSVG(['MARTIN HOUZIAUX']);
document.querySelector('#still').innerHTML = toSVG(['MARTIN', 'HOUZIAUX']);

const memory = {
  get seen() {
    try {
      return localStorage.getItem('tron-intro') === '1';
    } catch {
      return false;
    }
  },
  save() {
    try {
      localStorage.setItem('tron-intro', '1');
    } catch {
      /* stockage indisponible : l'intro complète se rejouera */
    }
  },
};

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const small = Math.min(innerWidth, innerHeight) < 600;
  const post = createPost(renderer, { samples: small ? 0 : 2 });
  let ratio = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75);

  const grid = createGrid(innerWidth / innerHeight);
  let intro = null;
  let introTime = 0;
  let arrive = 1;
  let progress = 0;
  let time = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    post.composer.setPixelRatio(ratio);
    post.composer.setSize(w, h);
    grid.resize(w, h);
    intro?.resize(w / h);
  }

  function playIntro(from) {
    intro?.dispose();
    intro = createIntro(innerWidth / innerHeight);
    introTime = from;
    arrive = 0;
    progress = 0;
    scrollTo(0, 0);
    root.dataset.phase = 'intro';
  }

  function endIntro() {
    intro?.dispose();
    intro = null;
    memory.save();
    root.dataset.phase = 'site';
  }

  function scrollTarget() {
    const mid = scrollY + innerHeight / 2;
    const centers = sections.map((s) => s.offsetTop + s.offsetHeight / 2);
    if (mid <= centers[0]) return 0;
    for (let i = 0; i < centers.length - 1; i++) {
      if (mid < centers[i + 1]) {
        // Palier autour de chaque section, trajet entre deux.
        const f = (mid - centers[i]) / (centers[i + 1] - centers[i]);
        return i + clamp01((f - 0.12) / 0.76);
      }
    }
    return centers.length - 1;
  }

  function frame(dt) {
    time += dt;
    const k = 1 - Math.exp(-dt * 4);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    post.final.uTime.value = time;

    if (intro) {
      introTime += dt;
      if (introTime >= INTRO_END) endIntro();
    }
    if (intro) {
      intro.update(introTime, time, pointer);
      post.use(intro.scene, intro.camera);
      post.final.uFlash.value = intro.flash(introTime);
      post.final.uWarp.value = intro.flash(introTime) + clamp01((introTime - 12.6) / 2);
    } else {
      arrive = Math.min(1, arrive + dt / 2.6);
      const target = calm.matches ? Math.round(scrollTarget()) : scrollTarget();
      progress = calm.matches ? target : progress + (target - progress) * (1 - Math.exp(-dt * 5));
      grid.update(progress, calm.matches ? 8 : time, dt, calm.matches ? { x: 0, y: 0 } : pointer, arrive);
      post.use(grid.scene, grid.camera);
      post.final.uFlash.value = Math.pow(1 - clamp01(arrive * 2.4), 2);
      post.final.uWarp.value = 1 - arrive;
    }
    post.composer.render(dt);
  }

  // Si l'appareil peine, on baisse la définition, puis on retire le halo.
  let slow = 0;
  let seen = 0;
  function adapt(ms) {
    if (++seen < 40 || document.hidden) return;
    slow = slow * 0.95 + ms * 0.05;
    if (slow > 25 && seen > 90) {
      if (ratio > 0.8) ratio = Math.max(0.75, ratio * 0.8);
      else if (post.bloom.enabled) post.bloom.enabled = false;
      else return;
      seen = 40;
      slow = 16;
      resize();
    }
  }

  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  });
  skip.addEventListener('click', endIntro);
  addEventListener('keydown', (e) => e.key === 'Escape' && intro && endIntro());
  replay.addEventListener('click', () => playIntro(0));

  document.querySelectorAll('.projects li').forEach((li, i) => {
    li.addEventListener('pointerenter', () => grid.setFocus(i));
    li.addEventListener('focusin', () => grid.setFocus(i));
  });

  const direct = location.hash.length > 1;
  if (calm.matches || direct) root.dataset.phase = 'site';
  else playIntro(memory.seen ? INTRO_SHORT : 0);
  if (calm.matches) replay.hidden = true;

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('step')) {
    // Rendu image par image, pour les captures de contrôle.
    window.tron = {
      intro(t) {
        if (!intro) playIntro(0);
        introTime = t;
        time = t;
        frame(0);
      },
      site(p, a = 1) {
        if (intro) endIntro();
        const s = sections[p];
        scrollTo({ top: s.offsetTop + s.offsetHeight / 2 - innerHeight / 2, behavior: 'instant' });
        progress = p;
        arrive = a;
        time = 6;
        frame(0.0001);
      },
      between(p) {
        progress = p;
        grid.update(p, 6, 0, pointer, 1);
        post.composer.render(0);
      },
    };
    return;
  }

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const ms = now - last;
    last = now;
    adapt(ms);
    frame(Math.min(ms / 1000, 0.05));
  });
}

try {
  start();
} catch (error) {
  // Pas de WebGL : le contenu reste lisible, avec le nom en version dessinée.
  console.warn('Scène 3D indisponible', error);
  root.dataset.phase = 'site';
  root.dataset.flat = '';
  replay.hidden = true;
}

const links = [...document.querySelectorAll('header nav a')];
const spy = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      e.target.classList.toggle('on', e.isIntersecting);
      const a = links.find((l) => l.hash === `#${e.target.id}`);
      if (e.isIntersecting) a?.setAttribute('aria-current', 'true');
      else a?.removeAttribute('aria-current');
    }
  },
  { rootMargin: '-45% 0px -45% 0px' },
);
sections.forEach((s) => spy.observe(s));
