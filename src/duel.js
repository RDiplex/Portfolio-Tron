import * as THREE from 'three';
import { createModel } from './bike.js';
import { createBlocks, seeded } from './blocks.js';
import { createFloor, createSky } from './grid.js';
import { createNeonName } from './neon.js';
import { clamp01, lerp, smooth } from './curves.js';
import { SIZE, createRound, spot } from './match.js';

// Le mini-jeu caché : un duel de motos contre l'ordinateur. Les règles sont dans match.js.
const CELL = 12; // une case, soit un carreau du sol
const HALF = (SIZE * CELL) / 2; // du centre de l'arène à ses murs
const GOAL = 3; // manches à gagner
const COUNT = 0.55; // secondes par chiffre du décompte
const TURNS = 400; // virages mémorisés par moto
const toWorld = (c) => (c - (SIZE - 1) / 2) * CELL;

const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const TINTS = [new THREE.Vector3(0.3, 0.9, 1.15), new THREE.Vector3(1.15, 0.4, 0.09)];

// Le mur de lumière d'une moto : un panneau par ligne droite.
function createWall(tint) {
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(TURNS * 12), 3).setUsage(THREE.DynamicDrawUsage);
  const info = new THREE.BufferAttribute(new Float32Array(TURNS * 8), 2).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setAttribute('info', info);
  geo.setIndex(Array.from({ length: TURNS }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => i * 4 + k)).flat());
  const uniforms = { uHead: { value: 0 }, uTime: { value: 0 }, uFall: { value: 0 }, uTint: { value: tint } };
  const material = new THREE.ShaderMaterial({
    ...glow,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec2 info;
      uniform float uFall;
      varying vec2 vI;
      varying float vDist;
      void main() {
        vI = info;
        vec4 mv = modelViewMatrix * vec4(position.x, 0.05 + position.y * (1.0 - uFall), position.z, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHead, uTime, uFall;
      uniform vec3 uTint;
      varying vec2 vI;
      varying float vDist;
      void main() {
        float a = uHead - vI.x;
        if (a < 0.0) discard;
        float y = clamp(vI.y, 0.0, 1.0);
        float w = max(fwidth(vI.y), 0.02);
        float edge = smoothstep(1.0 - w * 2.4, 1.0 - w * 0.8, y) + 0.7 * (1.0 - smoothstep(w * 0.6, w * 2.0, y));
        float flow = 0.8 + 0.2 * sin(vI.x * 0.5 + uTime * 5.0) * sin(vI.x * 0.13 - uTime * 2.0);
        vec3 col = uTint * (0.16 + 0.22 * y) * flow + (uTint * 0.75 + 0.2) * edge;
        col += (uTint * 0.6 + 0.3) * (exp(-a * 0.22) * 0.8 + uFall * 1.2);
        gl_FragColor = vec4(col * smoothstep(4.0, 20.0, vDist) * exp(-vDist * 0.0012) * (1.0 - uFall), 1.0);
      }`,
  });
  return {
    geo,
    material,
    uniforms,
    // Seule la dernière ligne droite s'allonge ; les autres ne bougent plus.
    trace(corners, tip) {
      const points = [...corners.slice(-TURNS), tip];
      let s = 0;
      points.forEach((b, i) => {
        if (!i) return;
        const a = points[i - 1];
        const long = (Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])) * CELL;
        const [x0, z0, x1, z1] = [toWorld(a[0]), toWorld(a[1]), toWorld(b[0]), toWorld(b[1])];
        pos.array.set([x0, 0, z0, x0, 4.6, z0, x1, 0, z1, x1, 4.6, z1], (i - 1) * 12);
        info.array.set([s, 0, s, 1, s + long, 0, s + long, 1], (i - 1) * 8);
        s += long;
      });
      pos.needsUpdate = info.needsUpdate = true;
      geo.setDrawRange(0, (points.length - 1) * 6);
      uniforms.uHead.value = s - 5.2;
    },
  };
}

// L'enceinte : quatre murs qui s'éclairent quand le joueur s'en approche.
function createFence() {
  const geo = new THREE.PlaneGeometry(HALF * 2, 11);
  geo.translate(0, 5.5, -HALF);
  const uniforms = { uMe: { value: new THREE.Vector3() } };
  const material = new THREE.ShaderMaterial({
    ...glow,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      varying vec2 vF;
      void main() {
        vF = position.xy;
        vW = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uMe;
      varying vec3 vW;
      varying vec2 vF;
      float line(float d, float w) { float a = fwidth(d) + 1e-4; float k = max(w, a); return (1.0 - smoothstep(k * 0.5, k * 1.4, abs(d))) * min(1.0, w / k + 0.3); }
      void main() {
        float near = exp(-length(vW.xz - uMe.xz) * 0.022);
        float bars = line((fract(vF.x / 12.0) - 0.5) * 12.0, 0.1);
        float rails = line(vF.y - 0.3, 0.35) + line(vF.y - 10.7, 0.2);
        float y = vF.y / 11.0;
        vec3 col = vec3(0.3, 0.9, 1.15) * (rails * 0.75 + bars * (0.12 + near * 0.6) * (1.0 - y * 0.6) + (1.0 - y) * (0.02 + near * 0.2));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const group = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const wall = new THREE.Mesh(geo, material);
    wall.rotation.y = (i * Math.PI) / 2;
    wall.renderOrder = 3;
    group.add(wall);
  }
  return { group, uniforms };
}

// La moto détruite éclate en cubes qui rebondissent sur le sol.
function createBurst(tint, count = 520) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.attributes.position);
  geo.setAttribute('normal', box.attributes.normal);
  const rnd = seeded(7);
  geo.setAttribute('iLuck', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rnd), 4));
  geo.setAttribute('iPlace', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 3 }, rnd), 3));
  geo.instanceCount = count;
  const uniforms = { uT: { value: 0 }, uTint: { value: tint } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 iLuck;
      attribute vec3 iPlace;
      uniform float uT;
      varying vec3 vN;
      varying float vHeat;
      void main() {
        float size = (0.22 + iLuck.w * iLuck.w * 0.75) * (1.0 - smoothstep(0.9, 1.9, uT + iLuck.x * 0.5));
        vec3 from = vec3((iPlace.x - 0.5) * 10.0, 0.6 + iPlace.y * 5.4, (iPlace.z - 0.5) * 1.8);
        // Élan de la moto vers l'avant, puis dispersion.
        vec3 v = vec3(6.0 + 34.0 * (iLuck.x - 0.55), 9.0 + 34.0 * iLuck.y, (iLuck.z - 0.5) * 52.0);
        float drag = (1.0 - exp(-uT * 1.6)) / 1.6;
        vec3 p = from + vec3(v.x * drag, v.y * uT - 32.0 * uT * uT, v.z * drag);
        p.y = abs(p.y) * (p.y < 0.0 ? 0.28 : 1.0) + size * 0.5;
        float a = uT * (iLuck.x - 0.5) * 14.0, b = uT * (iLuck.y - 0.5) * 14.0;
        mat3 r = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a)) * mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
        vN = r * normal;
        vHeat = exp(-uT * 2.6) + step(0.8, iLuck.w) * 0.35;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p + r * position * size, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      varying vec3 vN;
      varying float vHeat;
      void main() {
        float face = 0.35 + 0.65 * max(vN.y, 0.0) + 0.25 * abs(vN.x);
        gl_FragColor = vec4((uTint * (0.35 + vHeat) + vHeat * 0.35) * face, 1.0);
      }`,
  });
  return { geo, material, uniforms };
}

// `hud` : l'élément #duel ; `leave` : ce qu'il faut faire quand le joueur s'en va.
export function createDuel(hud, calm, leave) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 2600);
  const sky = createSky();
  const walls = TINTS.map(createWall);
  const bursts = TINTS.map((t) => createBurst(t));
  const fence = createFence();

  const rnd = seeded(1982);
  const boxes = [];
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const d = HALF * 1.42 + rnd() * 260 + 40;
    boxes.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, w: 22 + rnd() * 34, d: 22 + rnd() * 34, h: 14 + rnd() * rnd() * 150, seed: rnd(), lit: 0.55, tint: [0.12, 0.42, 0.54] });
  }
  const city = createBlocks(boxes, { fog: 0.0028, side: THREE.DoubleSide });
  const name = createNeonName(['MARTIN HOUZIAUX'], { size: 26 });
  name.mesh.position.set(0, 62, -HALF * 1.5);

  // Comme sur la Grille, tout est doublé par un reflet sous le sol.
  const build = () => {
    const world = new THREE.Group();
    const bikes = TINTS.map((_, i) => {
      const bike = createModel(i === 1);
      bike.scale.setScalar(1.3);
      bike.rotation.order = 'YXZ';
      const wall = new THREE.Mesh(walls[i].geo, walls[i].material);
      const burst = new THREE.Mesh(bursts[i].geo, bursts[i].material);
      wall.frustumCulled = burst.frustumCulled = false;
      wall.renderOrder = 4;
      world.add(bike, wall, burst);
      return { bike, burst };
    });
    const block = new THREE.Mesh(city.mesh.geometry, city.material);
    block.frustumCulled = false;
    world.add(block);
    return { world, bikes };
  };
  const views = [build(), build()];
  views[1].world.scale.y = -1;
  scene.add(sky.mesh, createFloor(false), fence.group, name.mesh, ...views.map((v) => v.world));

  const $ = (q) => hud.querySelector(q);
  const map = $('canvas').getContext('2d');
  const say = (text) => {
    if ($('.say').textContent === text) return;
    $('.say').textContent = text;
    $('.say').getAnimations().forEach((a) => (a.cancel(), a.play()));
  };

  let round = null;
  let score = [0, 0];
  let state = 'off'; // off, ready, ride, crash, end
  let clock = 0;
  let wait = 0;
  let foe = 'Clu';
  let colors = ['', ''];
  const yaw = [0, 0];
  let view = 0; // cap de la caméra
  let shake = 0;

  function drawScore() {
    hud.querySelectorAll('.pips').forEach((p, i) => (p.innerHTML = Array.from({ length: GOAL }, (_, k) => `<i class="${k < score[i] ? 'won' : ''}"></i>`).join('')));
    $('.score').setAttribute('aria-label', `Toi ${score[0]}, ${foe} ${score[1]}`);
  }

  function deal(first) {
    round = createRound(score[0]);
    round.riders.forEach((r, i) => {
      yaw[i] = (r.turns * Math.PI) / 2;
      walls[i].uniforms.uFall.value = 0;
      bursts[i].uniforms.uT.value = 0;
    });
    view = 0;
    shake = 0;
    clock = 0;
    wait = calm.matches ? 0 : first ? 1.5 : 0.35; // le temps que la caméra descende
    state = 'ready';
    hud.dataset.state = state;
    say('');
    drawScore();
  }

  function begin() {
    score = [0, 0];
    deal(true);
  }

  function finish() {
    clock = 0;
    state = Math.max(...score) >= GOAL ? 'end' : 'ready';
    if (state === 'ready') return deal(false);
    hud.dataset.state = state;
    say(score[0] > score[1] ? 'Victoire' : `${foe} l’emporte`);
    $('.again').focus({ preventScroll: true });
  }

  const steer = (side) => (state === 'ride' || state === 'ready') && round.turn(side);

  function drawMap() {
    const s = map.canvas.width / SIZE;
    map.clearRect(0, 0, map.canvas.width, map.canvas.height);
    map.lineWidth = s * 0.85;
    map.lineCap = 'square';
    round.riders.forEach((r, i) => {
      const [x, y] = spot(round, r);
      map.strokeStyle = map.fillStyle = colors[i];
      map.globalAlpha = r.dead ? 0.3 : 1;
      map.beginPath();
      [...r.corners, [x, y]].forEach(([a, b], k) => map[k ? 'lineTo' : 'moveTo']((a + 0.5) * s, (b + 0.5) * s));
      map.stroke();
      if (r.dead) return;
      map.beginPath();
      map.arc((x + 0.5) * s, (y + 0.5) * s, s * 1.5, 0, 7);
      map.fill();
    });
  }

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  function film(dt, time) {
    const [me] = round.riders;
    const [cx, cy] = spot(round, me);
    const [x, z] = [toWorld(cx), toWorld(cy)];
    view += ((me.turns * Math.PI) / 2 - view) * (1 - Math.exp(-dt * 6.5));
    const [dx, dz] = [Math.sin(view), -Math.cos(view)];
    const tall = camera.aspect < 0.9;
    const back = tall ? 36 : 30;
    const drop = state === 'ready' ? smooth(0, 1, (clock + 0.35) / (wait + 0.35 + COUNT)) : 1;
    const turn = view + (1 - drop) * 1.3;
    const far = lerp(210, back, drop);
    eye.set(x - Math.sin(turn) * far, lerp(170, tall ? 20 : 15, drop), z + Math.cos(turn) * far);
    look.set(x + dx * 34 * drop, 3, z + dz * 34 * drop);
    if (!calm.matches && shake > 0.01) {
      eye.x += Math.sin(time * 71) * shake;
      eye.y += Math.sin(time * 93) * shake;
    }
    shake *= Math.exp(-dt * 5);
    camera.position.copy(eye);
    camera.lookAt(look);
    fence.uniforms.uMe.value.set(x, 0, z);
  }

  return {
    scene,
    camera,
    begin,
    get open() {
      return state !== 'off';
    },
    close() {
      state = 'off';
    },
    enter() {
      const clu = document.documentElement.classList.contains('clu');
      foe = clu ? 'Flynn' : 'Clu';
      $('.foe').textContent = foe;
      const css = getComputedStyle(document.documentElement);
      colors = [css.getPropertyValue('--neon'), css.getPropertyValue('--enemy')];
      begin();
    },
    resize(w, h) {
      camera.aspect = w / h;
      camera.fov = w < h ? 74 : 60;
      camera.updateProjectionMatrix();
    },
    key(e) {
      const side = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code];
      if (e.code === 'Escape') return leave();
      if (/^Arrow|^Space$/.test(e.code) && state !== 'end') e.preventDefault();
      if (side && !e.repeat) steer(side);
    },
    touch(e) {
      if (e.target.closest('button')) return;
      e.preventDefault();
      steer(e.clientX < innerWidth / 2 ? -1 : 1);
    },
    update(dt, time) {
      clock += dt;
      if (state === 'ready') {
        const n = 3 - Math.floor((clock - wait) / COUNT);
        if (clock > wait) say(n > 0 ? String(n) : '');
        if (n <= 0) {
          state = hud.dataset.state = 'ride';
          clock = 0;
        }
      } else if (state !== 'off') {
        // Après le choc, le vainqueur poursuit au ralenti.
        round.update(state === 'ride' ? dt : dt * 0.3);
        if (state === 'ride' && round.over) {
          state = hud.dataset.state = 'crash';
          clock = 0;
          if (round.winner >= 0) score[round.winner]++;
          shake = round.riders[0].dead ? 1.6 : 0.5;
          drawScore();
          say(round.winner < 0 ? 'Égalité' : round.winner ? 'Dérésolu' : 'Un point pour toi');
        }
        if (state === 'crash' && clock > 2) finish();
      }

      round.riders.forEach((r, i) => {
        const [cx, cy] = spot(round, r);
        const gap = (r.turns * Math.PI) / 2 - yaw[i];
        yaw[i] += gap * (1 - Math.exp(-dt * 22));
        for (const { bikes } of views) {
          const { bike, burst } = bikes[i];
          bike.position.set(toWorld(cx), 0, toWorld(cy));
          bike.rotation.y = Math.PI / 2 - yaw[i];
          bike.rotation.x = Math.max(-0.6, Math.min(0.6, gap * 0.7));
          bike.visible = !r.dead;
          burst.visible = r.dead && bursts[i].uniforms.uT.value < 2;
          burst.position.copy(bike.position);
          burst.rotation.y = bike.rotation.y;
        }
        walls[i].trace(r.corners, [cx, cy]);
        walls[i].uniforms.uTime.value = time;
        if (r.dead) {
          bursts[i].uniforms.uT.value += dt;
          walls[i].uniforms.uFall.value = clamp01((bursts[i].uniforms.uT.value - 0.25) / 0.9);
        }
      });
      sky.material.uniforms.uTime.value = calm.matches ? 8 : time;
      drawMap();
      film(dt, time);
    },
    // Rend tout visible une fois, pour tout préparer avant la première manche.
    warm: () => views.forEach((v) => v.bikes.forEach((b) => (b.burst.visible = true))),
  };
}
