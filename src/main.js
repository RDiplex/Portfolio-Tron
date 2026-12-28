import '@fontsource-variable/saira/wdth.css';
import './style.css';
import * as THREE from 'three';
import { toSVG } from './glyphs.js';
import { createIntro, INTRO_END } from './intro.js';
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

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const small = Math.min(innerWidth, innerHeight) < 600;
  const post = createPost(renderer, { samples: small ? 0 : 2 });
  let ratio = Math.min(devicePixelRatio || 1, 1.5);

  const grid = createGrid(innerWidth / innerHeight);
  let intro = null;
  let introTime = 0;
  let arrive = 1;
  let progress = 0;
  let speed = 0;
  let flight = null;
  let time = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const ride = document.querySelector('#ride');
  const menu = [...document.querySelectorAll('header nav a')];
  let marks = [];
  let shown = -1;
  let way = 1;
  function drawRide() {
    const i = Math.min(marks.length - 2, Math.floor(progress));
    const x = marks[i] + (marks[i + 1] - marks[i]) * (progress - i);
    if (Math.abs(speed) > 0.04) way = Math.sign(speed);
    if (Math.abs(x - shown) < 0.05) return;
    shown = x;
    ride.style.setProperty('--x', `${x.toFixed(1)}px`);
    ride.style.setProperty('--way', way);
  }

  function resize() {
    marks = [menu[0].offsetLeft + 13, ...menu.map((a) => a.offsetLeft + a.offsetWidth / 2)];
    shown = -1;
    const w = innerWidth;
    const h = innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    post.composer.setPixelRatio(ratio);
    post.composer.setSize(w, h);
    grid.resize(w, h);
    intro?.resize(w / h);
  }

  function playIntro() {
    intro?.dispose();
    intro = createIntro(innerWidth / innerHeight);
    introTime = 0;
    arrive = 0;
    progress = 0;
    speed = 0;
    flight = null;
    scrollTo(0, 0);
    root.dataset.phase = 'intro';
  }

  function endIntro() {
    intro?.dispose();
    intro = null;
    root.dataset.phase = 'site';
  }

  const centerOf = (s) => s.offsetTop + s.offsetHeight / 2;

  function scrollTarget() {
    const mid = scrollY + innerHeight / 2;
    const centers = sections.map(centerOf);
    if (mid <= centers[0]) return 0;
    for (let i = 0; i < centers.length - 1; i++) {
      if (mid < centers[i + 1]) {
        // Ralentit à l'approche d'une section, sans palier ni cassure.
        const f = (mid - centers[i]) / (centers[i + 1] - centers[i]);
        return i + f - (0.6 * Math.sin(f * Math.PI * 2)) / (Math.PI * 2);
      }
    }
    return centers.length - 1;
  }

  // Un clic dans le menu : un seul vol, direct, même vers la dernière section.
  function flyTo(section) {
    const index = sections.indexOf(section);
    const top = centerOf(section) - innerHeight / 2;
    if (calm.matches) return scrollTo(0, top);
    const gap = Math.abs(index - progress);
    if (gap < 0.01) return;
    flight = { from: progress, to: index, y0: scrollY, y1: top, t: 0, length: 0.95 + 0.12 * Math.max(0, gap - 1) };
    sections.forEach((s) => s.classList.toggle('goal', s === section));
    root.dataset.flight = '';
  }

  function land() {
    flight = null;
    delete root.dataset.flight;
  }

  function travel(dt) {
    const before = progress;
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / flight.length);
      const t = flight.t;
      const e = t * t * t * (t * (t * 6 - 15) + 10);
      progress = flight.from + (flight.to - flight.from) * e;
      scrollTo(0, flight.y0 + (flight.y1 - flight.y0) * e);
      speed = dt > 0 ? (progress - before) / dt : 0;
      if (t === 1) land();
      return;
    }
    // Ressort amorti : la vitesse reste continue, même à la molette.
    const w = 13;
    const gap = progress - scrollTarget();
    const k = Math.exp(-w * dt);
    const v = (speed + w * gap) * dt;
    progress += (gap + v) * k - gap;
    speed = (speed - w * v) * k;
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
      if (calm.matches) progress = Math.round(scrollTarget());
      else travel(dt);
      grid.update(progress, speed, calm.matches ? 8 : time, dt, calm.matches ? { x: 0, y: 0 } : pointer, arrive);
      drawRide();
      post.use(grid.scene, grid.camera);
      post.final.uFlash.value = Math.pow(1 - clamp01(arrive * 2.4), 2);
      post.final.uWarp.value = 1 - arrive;
    }
    post.composer.render(dt);
  }

  // Si l'appareil peine, on baisse la définition, puis on retire le halo.
  // Jamais pendant un déplacement, où le changement se verrait.
  let mean = 16;
  let count = 0;
  let previous = Infinity;
  function adapt(ms) {
    if (document.hidden || ms > 250) return;
    mean += (ms - mean) * 0.04;
    if (++count < 100 || mean < 20 || flight || Math.abs(speed) > 0.02) return;
    if (mean > previous * 0.92) return; // la baisse précédente n'a rien changé
    previous = mean;
    if (ratio > 0.8) ratio = Math.max(0.75, ratio * 0.8);
    else if (post.bloom.enabled) post.bloom.enabled = false;
    else return;
    count = 0;
    resize();
  }

  // Dessine une fois chaque lieu avant de commencer : tout est compilé et chargé
  // d'avance, rien ne se prépare en plein trajet.
  function warmUp() {
    post.use(grid.scene, grid.camera);
    for (const p of [0, 0.7, 1, 1.8, 3, 4]) {
      grid.update(p, 0, 0, 0, pointer, 1);
      post.composer.render(0);
    }
  }

  resize();
  warmUp();
  addEventListener('resize', resize);
  document.fonts?.ready.then(resize);
  for (const type of ['wheel', 'touchstart']) addEventListener(type, () => flight && land(), { passive: true });
  document.querySelectorAll('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const section = document.querySelector(a.hash);
      if (!section) return;
      e.preventDefault();
      flyTo(section);
      section.focus({ preventScroll: true });
    }),
  );
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.tx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / innerHeight) * 2 - 1;
  });
  skip.addEventListener('click', endIntro);
  addEventListener('keydown', (e) => {
    if (flight && /^(Arrow|Page|Home|End)/.test(e.key)) land();
    if (e.key === 'Escape' && intro) endIntro();
  });
  replay.addEventListener('click', () => playIntro());

  document.querySelectorAll('.floors details').forEach((d, i) => {
    d.addEventListener('toggle', () => d.open && grid.setFloor(i));
    d.addEventListener('pointerenter', () => grid.setFloor(i));
  });
  document.querySelector('.floors').addEventListener('pointerleave', () => {
    const i = [...document.querySelectorAll('.floors details')].findIndex((d) => d.open);
    if (i >= 0) grid.setFloor(i);
  });
  document.querySelectorAll('.projects li').forEach((li, i) => {
    li.addEventListener('pointerenter', () => grid.setFocus(i));
    li.addEventListener('focusin', () => grid.setFocus(i));
  });

  const direct = location.hash.length > 1;
  if (calm.matches || direct) root.dataset.phase = 'site';
  else playIntro();
  if (calm.matches) replay.hidden = true;

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('step')) {
    // Rendu image par image, pour les captures de contrôle.
    window.tron = {
      intro(t) {
        if (!intro) playIntro();
        introTime = t;
        time = t;
        frame(0);
      },
      site(p, a = 1) {
        if (intro) endIntro();
        const s = sections[p];
        scrollTo({ top: s.offsetTop + s.offsetHeight / 2 - innerHeight / 2, behavior: 'instant' });
        progress = p;
        speed = 0;
        arrive = a;
        time = 6;
        frame(0.0001);
      },
      between(p) {
        progress = p;
        grid.update(p, 0, 6, 0, pointer, 1);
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

// Fiches des projets.
document.querySelectorAll('[data-open]').forEach((b) =>
  b.addEventListener('click', () => {
    const sheet = document.querySelector(`#fiche-${b.dataset.open}`);
    sheet.showModal();
    sheet.scrollTop = 0;
  }),
);
document.querySelectorAll('dialog').forEach((d) =>
  d.addEventListener('click', (e) => (e.target === d || e.target.closest('.close')) && d.close()),
);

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
