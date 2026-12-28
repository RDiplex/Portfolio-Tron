import '@fontsource-variable/saira/wdth.css';
import './style.css';
import * as THREE from 'three';
import { toSVG } from './glyphs.js';
import { createIntro, INTRO_END } from './intro.js';
import { createGrid } from './grid.js';
import { createPost } from './post.js';
import { createDerez, FORM } from './derez.js';
import { createDuel } from './duel.js';
import { clamp01, track } from './curves.js';

const root = document.documentElement;
const canvas = document.querySelector('#scene');
const skip = document.querySelector('#skip');
const replay = document.querySelector('#replay');
const sections = [...document.querySelectorAll('main > section')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

document.querySelector('#mark').innerHTML = toSVG(['MARTIN HOUZIAUX']);
document.querySelector('#still').innerHTML = toSVG(['MARTIN', 'HOUZIAUX']);

const noReplay = () => document.querySelectorAll('#replay, [data-replay]').forEach((b) => (b.hidden = true));

function markMenu(section) {
  document.querySelectorAll('header nav a').forEach((a) => {
    if (a.hash === `#${section.id}`) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
}

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // Hauteur de l'image : sur téléphone, elle ne dépend pas de la barre d'adresse, qui va et vient.
  const tall = () => canvas.clientHeight || innerHeight;
  const small = Math.min(innerWidth, innerHeight) < 600;
  const post = createPost(renderer, { samples: small ? 0 : 2 });
  let ratio = Math.min(devicePixelRatio || 1, 1.5);

  const grid = createGrid(innerWidth / tall(), (t) => renderer.initTexture(t));
  const derez = createDerez(small);
  post.over.scene = derez.scene;
  post.over.camera = derez.camera;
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
  let ridden = -1;
  let way = 1;
  function drawRide() {
    const i = Math.min(marks.length - 2, Math.floor(progress));
    const x = marks[i] + (marks[i + 1] - marks[i]) * (progress - i);
    if (Math.abs(speed) > 0.04) way = Math.sign(speed);
    if (Math.abs(x - ridden) < 0.05) return;
    ridden = x;
    ride.style.setProperty('--x', `${x.toFixed(1)}px`);
    ride.style.setProperty('--way', way);
  }

  // Projets : au défilement, chacun se présente à son tour dans son anneau.
  const projects = [...document.querySelectorAll('#projets li')];
  let step = null;
  function tour() {
    let k = -1;
    while (k + 1 < halts.length && scrollY > halts[k + 1] - innerHeight * 0.25) k++;
    if (k === step) return;
    step = k;
    projects.forEach((li, i) => li.classList.toggle('current', i === k));
    document.querySelector('#projets').classList.toggle('touring', k >= 0);
    grid.setFocus(Math.max(0, k));
  }

  // Un trait relie chaque domaine de compétences à son étage de la tour.
  const floors = [...document.querySelectorAll('.floors > div')];
  const skills = document.querySelector('#competences');
  const board = document.querySelector('#wires');
  board.innerHTML = floors.map(() => `<g><path pathLength="1" /><circle r="4" /></g>`).join('');
  const wires = [...board.children];
  function drawWires() {
    if (Math.abs(progress - 3) > 0.3 || !board.getClientRects().length) return;
    const ends = floors.map((row, i) => {
      const r = row.firstElementChild.getBoundingClientRect();
      return { x0: r.right + 14, y0: r.top + r.height / 2, to: grid.anchor(i) };
    });
    const edge = floors[0].getBoundingClientRect().right;
    const room = Math.min(...ends.map((e) => e.to[0])) - edge;
    board.classList.toggle('tight', room < 30); // fenêtre trop étroite : pas de place pour les traits
    // Les coudes se décalent d'une ligne à l'autre pour que les traits ne se croisent pas.
    wires.forEach((w, i) => {
      const { x0, y0, to } = ends[i];
      const step = to[1] < y0 ? i + 1 : ends.length - i;
      const bend = edge + room * (0.12 + 0.09 * step);
      w.firstElementChild.setAttribute('d', `M${x0.toFixed(1)} ${y0.toFixed(1)}H${bend.toFixed(1)}V${to[1].toFixed(1)}H${to[0].toFixed(1)}`);
      w.lastElementChild.setAttribute('transform', `translate(${to[0].toFixed(1)} ${to[1].toFixed(1)})`);
    });
  }

  // Le texte d'une section se brise en cubes dès qu'il commence à glisser hors de sa place,
  // et se compose quand on arrive.
  let here = null;
  let spotted = null; // section en cours et avancée dedans, pour s'y retrouver si l'écran tourne
  let shown = null; // section dont le texte est là, ou en train de se composer
  const paneTop = (s, y) => Math.max(0, s.offsetTop - y) + Math.min(0, s.offsetTop + s.offsetHeight - s.firstElementChild.offsetHeight - y);
  const topNow = (s) => paneTop(s, flight && s === sections[flight.to] ? flight.y1 : scrollY);
  function place() {
    if (flight) return (1 - flight.t) * flight.length <= FORM * 0.72 ? sections[flight.to] : null;
    const h = innerHeight;
    return sections.find((s) => {
      const out = Math.max(s.offsetTop - scrollY, scrollY - (s.offsetTop + s.offsetHeight - h));
      return out <= h * (s === shown ? 0.14 : 0.1);
    });
  }
  function showText(dt, instant = calm.matches) {
    const next = place() ?? null;
    if (next !== shown) {
      const way = speed < 0 ? -1 : 1;
      if (instant) {
        derez.clear();
        sections.forEach((s) => derez.show(s, s === next));
      } else {
        if (shown) derez.leave(shown, way, topNow);
        if (next) derez.enter(next, way, topNow);
      }
      shown = next;
    }
    derez.update(dt, shown, topNow, innerWidth <= 700 || innerWidth / innerHeight <= 0.9);
    board.classList.toggle('off', topNow(skills) !== 0 || Math.abs(progress - 3) > 0.12);
    const now = sections.findLast((s) => s.offsetTop <= scrollY + innerHeight / 2) ?? sections[0];
    spotted = [now, (scrollY - now.offsetTop) / now.offsetHeight];
    if (now === here) return;
    here = now;
    markMenu(now);
  }

  // Les domaines apparaissent un par un au défilement, tous présents au centre de la section.
  let built = 0;
  let since = 0;
  function build(dt) {
    since += dt;
    const f = (scrollY + innerHeight / 2 - skills.offsetTop) / skills.offsetHeight;
    const want = calm.matches ? floors.length : Math.round(clamp01((f - 0.18) / 0.27) * floors.length);
    if (want === built || (since < 0.07 && !calm.matches)) return;
    since = 0;
    built += Math.sign(want - built) * (calm.matches ? floors.length : 1);
    floors.forEach((row, i) => row.classList.toggle('up', i < built));
    wires.forEach((w, i) => w.classList.toggle('up', i < built));
    grid.setBuilt(built);
  }

  // Écrans des passions : ils s'allument à tour de rôle tant que personne n'y touche.
  const passions = [...document.querySelectorAll('#passions li')];
  let screen = -1; // -1 : aucun écran allumé
  let rest = 0;
  function showScreen(i, held = false) {
    rest = held ? -9 : 0;
    if (i === screen) return;
    screen = i;
    grid.setScreen(i);
    passions.forEach((li, k) => li.classList.toggle('lit', k === i));
  }
  function cycle(dt) {
    if (flight) return;
    // Tout est bleuté quand on arrive, et le redevient quand on s'en va.
    if (Math.abs(progress - 4) > 0.3) return showScreen(-1);
    if (calm.matches || Math.abs(speed) > 0.05) return;
    rest += dt;
    if (rest > 3) showScreen((screen + 1) % passions.length);
  }

  function resize() {
    plan();
    marks = [menu[0].offsetLeft + 13, ...menu.map((a) => a.offsetLeft + a.offsetWidth / 2)];
    ridden = -1;
    const w = innerWidth;
    const h = tall();
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    post.composer.setPixelRatio(ratio);
    post.composer.setSize(w, h);
    grid.resize(w, h);
    derez.resize(w, h);
    intro?.resize(w / h);
    duel?.resize(w, h);
  }

  function playIntro() {
    intro?.dispose();
    intro = createIntro(innerWidth / tall());
    introTime = 0;
    arrive = 0;
    progress = 0;
    speed = 0;
    flight = null;
    scrollTo(0, 0);
    root.dataset.phase = 'intro';
    post.over.enabled = false;
    derez.clear();
    sections.forEach((s) => derez.show(s, false));
    shown = null;
  }

  function endIntro() {
    intro?.dispose();
    intro = null;
    post.over.enabled = true;
    root.dataset.phase = 'site';
  }

  // Correspondance entre le défilement (en pixels) et le trajet : une courbe continue,
  // qui ralentit devant chaque section et devant chaque projet.
  let route = () => 0;
  let homes = []; // position de défilement de chaque section
  let halts = []; // idem pour chaque projet
  let rests = [0]; // progressions où la caméra se pose
  function plan() {
    const h = tall();
    const keys = [];
    const box = sections.map((s) => ({ top: s.offsetTop, end: s.offsetTop + s.offsetHeight - h }));
    homes = box.map(({ top, end }) => (top + end) / 2);
    homes[0] = 0;
    homes[1] = box[1].top + h * 0.1;
    halts = projects.map((_, k) => box[1].top + h * (0.25 + 0.5 * (k + 1)));
    const steps = projects.map((_, k) => grid.stopAt(k));
    rests = [0, 1, ...steps, 2, 3, 4, 5];
    keys.push([0, 0], [homes[1] - h * 0.15, 0.985], [homes[1], 1], [homes[1] + h * 0.12, 1.008]);
    steps.forEach((p, k) => {
      const slow = (steps[1] - steps[0]) * 0.07;
      keys.push([halts[k] - h * 0.12, p - slow], [halts[k] + h * 0.12, p + slow]);
    });
    const pass = (i) => keys.push([homes[i] - h * 0.22, i - 0.05], [homes[i], i], [homes[i] + h * 0.22, i + 0.05]);
    pass(2);
    // Devant la tour, la caméra reste presque immobile tant que le texte est là.
    keys.push([box[3].top - h * 0.1, 2.93], [homes[3], 3], [box[3].end, 3.012]);
    pass(4);
    keys.push([Math.max(homes[5], homes[4] + h), 5]);
    route = track(keys);
  }
  const scrollTarget = () => route(scrollY);

  // Un clic dans le menu : un seul vol, direct, même vers la dernière section.
  function flyTo(section) {
    const index = sections.indexOf(section);
    const top = homes[index];
    if (calm.matches) return scrollTo(0, top);
    const gap = Math.abs(index - progress);
    if (gap < 0.01) return;
    flight = { from: progress, to: index, y0: scrollY, y1: top, t: 0, length: 0.95 + 0.12 * Math.max(0, gap - 1) };
  }

  const land = () => (flight = null);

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

  // Mode Clu : tout passe à l'orange, en une onde qui part du bouton.
  const clu = document.querySelector('#clu');
  const wave = post.final.uWave;
  clu.addEventListener('click', () => {
    const on = clu.getAttribute('aria-pressed') !== 'true';
    const r = clu.getBoundingClientRect();
    clu.setAttribute('aria-pressed', on);
    post.final.uCamp.value.set(on ? 0 : 1, on ? 1 : 0);
    post.final.uFrom.value.set((r.left + 13) / innerWidth, 1 - (r.top + r.height / 2) / tall(), innerWidth / tall());
    wave.value = calm.matches ? 9 : 0;
    turn();
  });
  // Les textes et les photos changent quand l'onde a couvert la moitié de l'écran.
  let turned = false;
  function turn() {
    const on = clu.getAttribute('aria-pressed') === 'true';
    if (on === turned || wave.value < innerWidth / tall() / 2) return;
    turned = on;
    root.classList.toggle('clu', on);
    grid.setClu(on ? 1 : 0);
  }

  // Le mini-jeu caché. Le texte se brise, un éclair, et l'arène remplace la Grille ;
  // on en revient de la même façon, là où on en était.
  const arena = document.querySelector('#duel');
  let duel = null;
  let gate = null; // passage en cours : { to, t }
  let flash = 0;
  let back = 0; // défilement à retrouver au retour
  function pass(to, y = scrollY) {
    if (intro || gate || (duel?.open ?? false) === to) return;
    if (flight) land();
    gate = { to, t: calm.matches ? 1 : 0 };
    if (!to) return;
    back = y;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    if (shown && !calm.matches) derez.leave(shown, 1, topNow);
    shown = null;
  }
  function cross(dt) {
    gate.t += dt / (gate.to ? 0.75 : 0.3);
    flash = clamp01((gate.t - 0.6) / 0.4) ** 2;
    if (gate.t < 1) return;
    const { to } = gate;
    gate = null;
    flash = calm.matches ? 0 : 1;
    root.dataset.phase = to ? 'duel' : 'site';
    post.over.enabled = !to;
    arena.hidden = !to;
    derez.clear();
    sections.forEach((s) => derez.show(s, false));
    if (!to) {
      duel.close();
      scrollTo({ top: back, behavior: 'instant' });
      return;
    }
    if (!duel) {
      duel = createDuel(arena, calm, () => pass(false));
      duel.resize(innerWidth, tall());
      arena.querySelector('.quit').addEventListener('click', () => pass(false));
      arena.querySelector('.again').addEventListener('click', duel.begin);
      arena.addEventListener('pointerdown', duel.touch);
      post.use(duel.scene, duel.camera);
      duel.enter();
      duel.update(0, time);
      duel.warm();
      post.composer.render(0);
    } else duel.enter();
    document.activeElement?.blur();
  }

  // Quatre lettres au clavier, ou cinq touches sur le nom.
  let typed = '';
  let taps = [];
  addEventListener('keydown', (e) => {
    if (duel?.open) return duel.key(e);
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'tron') pass(true);
  });
  document.querySelector('#mark').addEventListener('click', () => {
    taps = [...taps, { at: performance.now(), y: scrollY }].slice(-5);
    if (taps.length < 5 || taps[4].at - taps[0].at > 2500) return;
    pass(true, taps[0].y); // le premier toucher a lancé un vol vers l'accueil
    taps = [];
  });

  function frame(dt) {
    if (wave.value < 9) {
      wave.value += dt * (0.6 + wave.value * 2.6);
      turn();
    }
    time += dt;
    const k = 1 - Math.exp(-dt * 4);
    pointer.x += (pointer.tx - pointer.x) * k;
    pointer.y += (pointer.ty - pointer.y) * k;
    post.final.uTime.value = time;

    if (gate) cross(dt);
    else flash *= Math.exp(-dt * 5);
    if (intro) {
      introTime += dt;
      if (introTime >= INTRO_END) endIntro();
    }
    if (intro) {
      intro.update(introTime, time, pointer);
      post.use(intro.scene, intro.camera);
      post.final.uFlash.value = intro.flash(introTime);
      post.final.uWarp.value = intro.flash(introTime) + clamp01((introTime - 12.6) / 2);
    } else if (duel?.open) {
      duel.update(dt, time);
      post.use(duel.scene, duel.camera);
      post.final.uFlash.value = flash;
      post.final.uWarp.value = flash;
    } else {
      arrive = Math.min(1, arrive + dt / 2.6);
      if (calm.matches) progress = rests.reduce((a, b) => (Math.abs(b - scrollTarget()) < Math.abs(a - scrollTarget()) ? b : a));
      else travel(dt);
      grid.update(progress, speed, calm.matches ? 8 : time, dt, calm.matches ? { x: 0, y: 0 } : pointer, arrive);
      drawRide();
      if (gate) derez.update(dt, null, topNow, false);
      else showText(dt);
      tour();
      build(dt);
      drawWires();
      cycle(dt);
      post.use(grid.scene, grid.camera);
      post.final.uFlash.value = Math.max(flash, Math.pow(1 - clamp01(arrive * 2.4), 2));
      post.final.uWarp.value = Math.max(flash, 1 - arrive);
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
    post.over.enabled = true;
    derez.enter(sections[1], 1, () => 0);
    derez.warm();
    for (const p of [0, 0.7, 1, 1.8, 3, 4, 5]) {
      grid.update(p, 0, 0, 0, pointer, 1);
      post.composer.render(0);
    }
    derez.clear();
  }

  root.dataset.live = '';
  resize();
  warmUp();
  const measure = () => `${innerWidth} ${tall()}`;
  let size = measure();
  addEventListener('resize', () => {
    const now = measure();
    if (now === size) return;
    size = now;
    resize();
    if (!spotted || intro) return;
    const y = spotted[0].offsetTop + spotted[1] * spotted[0].offsetHeight;
    if (duel?.open) back = y;
    else scrollTo({ top: y, behavior: 'instant' });
    if (!flight) [progress, speed] = [route(y), 0];
  });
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
    pointer.ty = (e.clientY / tall()) * 2 - 1;
  });
  skip.addEventListener('click', endIntro);
  addEventListener('keydown', (e) => {
    if (flight && /^(Arrow|Page|Home|End)/.test(e.key)) land();
    if (e.key === 'Escape' && intro) endIntro();
  });
  replay.addEventListener('click', () => playIntro());
  document.querySelector('[data-replay]').addEventListener('click', (e) => {
    e.target.closest('dialog').close();
    playIntro();
  });

  projects.forEach((li, i) => {
    li.addEventListener('pointerenter', () => grid.setFocus(i));
    li.addEventListener('pointerleave', () => grid.setFocus(Math.max(0, step)));
    li.addEventListener('focusin', () => grid.setFocus(i));
  });
  floors.forEach((row, i) => {
    row.addEventListener('pointerenter', () => hold(i));
    row.addEventListener('pointerleave', () => hold(-1));
  });
  function hold(i) {
    grid.setFloor(i);
    wires.forEach((w, k) => w.classList.toggle('lit', k === i));
  }

  passions.forEach((li, i) => {
    li.addEventListener('pointerenter', () => showScreen(i, true));
    li.addEventListener('focusin', () => showScreen(i, true));
  });
  document.querySelectorAll('[data-screen]').forEach((a) => a.addEventListener('click', () => showScreen(+a.dataset.screen, true)));
  // Les écrans et les aperçus de projets se cliquent aussi directement dans la scène.
  function under(e) {
    if (intro || flight || !e.target.closest?.('main') || e.target.closest('a, button, h2')) return null;
    const kind = here?.id === 'passions' ? 'screen' : here?.id === 'projets' ? 'project' : null;
    const i = kind ? grid.pick(kind, (e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / tall()) * 2) : -1;
    return i < 0 ? null : { kind, i };
  }
  addEventListener('pointermove', (e) => {
    const hit = under(e);
    root.classList.toggle('over', !!hit);
    if (hit?.kind === 'screen') showScreen(hit.i, true);
  });
  addEventListener('click', (e) => {
    const hit = under(e);
    if (hit) (hit.kind === 'screen' ? passions : projects)[hit.i].querySelector('button').click();
  });

  const direct = location.hash.length > 1;
  if (calm.matches || direct) root.dataset.phase = 'site';
  else playIntro();
  if (calm.matches) noReplay();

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
        scrollTo({ top: homes[p], behavior: 'instant' });
        progress = p;
        speed = 0;
        arrive = a;
        time = 6;
        for (let i = 0; i < 12; i++) build(1);
        showText(9, true);
        frame(0.0001);
      },
      // Avance de `n` images depuis la position de défilement `y`.
      tick(n = 1, dt = 0.05, y) {
        if (y !== undefined) scrollTo({ top: y, behavior: 'instant' });
        for (let i = 0; i < n; i++) frame(dt);
      },
      // Le mini-jeu : `duel()` l'ouvre, puis tick() le fait avancer.
      duel: () => pass(true),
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
  const clu = document.querySelector('#clu');
  clu.onclick = () => clu.setAttribute('aria-pressed', root.classList.toggle('clu'));
  noReplay();
}

// Fiches des projets et des passions : le panneau se déplie, puis chaque élément
// apparaît à son tour, y compris ceux qu'on découvre en descendant.
document.querySelectorAll('dialog').forEach((sheet) => {
  const pieces = sheet.querySelectorAll('article > :is(h2, h3, p), .facts > div, .star, .shots img');
  pieces.forEach((p) => p.classList.add('piece'));
  let opened = 0;
  const watch = new IntersectionObserver(
    (entries) => {
      const wait = Math.max(0, 300 - (performance.now() - opened)); // le temps que le panneau arrive
      entries
        .filter((e) => e.isIntersecting)
        .forEach((e, i) => {
          e.target.style.setProperty('--d', `${Math.round(wait + i * 55)}ms`);
          e.target.classList.add('seen');
          watch.unobserve(e.target);
        });
    },
    { root: sheet, rootMargin: '0px 0px -5% 0px' },
  );
  sheet.addEventListener('show', () => {
    sheet.showModal();
    sheet.scrollTop = 0;
    opened = performance.now();
    pieces.forEach((p) => watch.observe(p));
  });
  sheet.addEventListener('close', () => {
    watch.disconnect();
    sheet.classList.remove('closing');
    pieces.forEach((p) => p.classList.remove('seen'));
  });
  const fold = () => {
    if (calm.matches) return sheet.close();
    sheet.classList.add('closing');
  };
  sheet.addEventListener('animationend', (e) => e.animationName === 'fold' && sheet.close());
  sheet.addEventListener('cancel', (e) => {
    e.preventDefault();
    fold();
  });
  sheet.addEventListener('click', (e) => (e.target === sheet || e.target.closest('.close')) && fold());
});
document.querySelectorAll('[data-open]').forEach((b) =>
  b.addEventListener('click', () => document.querySelector(`#fiche-${b.dataset.open}`).dispatchEvent(new Event('show'))),
);

// Sans 3D, la section au milieu de l'écran est repérée par le navigateur.
if ('flat' in root.dataset) {
  const spy = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        e.target.classList.toggle('on', e.isIntersecting);
        if (e.isIntersecting) markMenu(e.target);
      }
    },
    { rootMargin: '-45% 0px -45% 0px' },
  );
  sections.forEach((s) => spy.observe(s));
}
