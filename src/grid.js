import * as THREE from 'three';
import { createNeonName } from './neon.js';
import { createBike } from './bike.js';
import { createBlocks, seeded } from './blocks.js';
import { smooth, track } from './curves.js';

const CYAN = [0.22, 0.72, 0.9];
const ORANGE = [1.0, 0.3, 0.05];

// Trajet de la caméra, en fonction de la progression (0 = accueil, 1 = projets...).
// Des courbes continues : la caméra ralentit devant une section sans jamais s'arrêter net.
const FLOORS = 7;
const TOWER_X = -36; // la tour est à côté du chemin, la caméra la longe
const PATH = {
  y: track([[0, 9], [1, 15], [1.3, 16.5], [2, 13], [3, 24], [4, 7]]),
  z: track([[0, 0], [1, -300], [2, -560], [3, -800], [4, -1060]]),
  lookX: track([[0, 0], [2.2, 0], [3, TOWER_X], [3.8, 0], [4, 0]]),
  lookY: track([[0, 6], [1, 17], [2, 19], [3, 25], [4, 34]]),
  lookZ: track([[0, -90], [1, -372], [2, -640], [3, -890], [4, -1190]]),
  // Décalage du cadre pour laisser la place au texte : à gauche sur grand écran, en bas sur mobile.
  shift: track([[0, 0], [1, 1], [4, 1]]),
  lift: track([[0, 0.04], [1, 1], [4, 1]]),
};

const additive = {
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
};

function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vD;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vD);
        float h = max(d.y, 0.0);
        vec2 p = d.xz / (h + 0.16) * 1.1 + vec2(uTime * 0.012, uTime * 0.006);
        float n = noise(p) * 0.5 + noise(p * 2.1 + 4.0) * 0.28 + noise(p * 4.3) * 0.15 + noise(p * 8.7) * 0.07;
        float cloud = smoothstep(0.42, 0.85, n);
        float cell = floor(uTime * 0.35);
        float bolt = step(0.72, hash(vec2(cell, 3.0))) * exp(-fract(uTime * 0.35) * 9.0);
        vec2 at = (vec2(hash(vec2(cell, 1.0)), hash(vec2(cell, 2.0))) - 0.5) * 4.0;
        float strike = bolt * exp(-dot(p - at, p - at) * 0.7);
        vec3 col = vec3(0.0015, 0.004, 0.0075);
        col += vec3(0.007, 0.027, 0.042) * cloud * smoothstep(0.0, 0.25, h) * 0.9;
        col += vec3(0.12, 0.4, 0.5) * cloud * strike * 0.5;
        col += vec3(0.012, 0.052, 0.088) * exp(-h * 13.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return { mesh, material };
}

function createFloor() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      float grid(vec2 p, float cell, float w) {
        vec2 q = abs(fract(p / cell + 0.5) - 0.5) * cell;
        vec2 a = fwidth(p) + 1e-4;
        vec2 ww = max(vec2(w), a * 0.7);
        vec2 l = (1.0 - smoothstep(ww - a * 0.7, ww + a * 0.7, q)) * min(vec2(1.0), w / ww);
        return max(l.x, l.y);
      }
      void main() {
        float d = length(vW.xz - cameraPosition.xz);
        float fade = exp(-d * 0.0055);
        float g = grid(vW.xz, 12.0, 0.05) * 0.34 + grid(vW.xz + 30.0, 60.0, 0.11) * 0.95;
        float path = exp(-pow(abs(abs(vW.x) - 30.0) * 1.4, 2.0));
        vec3 col = vec3(0.10, 0.44, 0.56) * g * fade + vec3(0.3, 0.85, 1.0) * path * 0.5 * exp(-d * 0.004);
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(v.y, 0.0), 5.0);
        col += vec3(0.001, 0.003, 0.006) + vec3(0.003, 0.012, 0.023) * fres;
        gl_FragColor = vec4(col, mix(0.88, 0.62, fres));
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}

// Disque lumineux : une face gravée, une tranche néon.
function createDisc(radius, tint) {
  const uniforms = { uTime: { value: 0 }, uGlow: { value: 0.6 }, uFade: { value: 1 }, uTint: { value: new THREE.Vector3(...tint) } };
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGlow, uFade;
      uniform vec3 uTint;
      varying vec2 vP;
      float ring(float r, float c, float w) {
        float a = fwidth(r);
        return 1.0 - smoothstep(max(w, a) - a, max(w, a) + a, abs(r - c));
      }
      float hash(float n) { return fract(sin(n * 91.3) * 43758.5); }
      void main() {
        float r = length(vP) / ${radius.toFixed(1)};
        float a = atan(vP.y, vP.x) / 6.28318 + 0.5;
        float neon = ring(r, 0.93, 0.022) + ring(r, 0.5, 0.012);
        float halo = exp(-abs(r - 0.93) * 20.0) * 0.35 + exp(-abs(r - 0.5) * 26.0) * 0.18;
        float track = 0.0;
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          float seg = fract(a * (3.0 + fi * 2.0) + uTime * 0.02 * (mod(fi, 2.0) * 2.0 - 1.0));
          track += ring(r, 0.58 + fi * 0.062, 0.005) * step(0.3 + 0.4 * hash(fi), seg);
        }
        vec3 col = uTint * (halo * uGlow + track * 0.28 * uGlow) + mix(uTint, vec3(1.0), 0.45) * neon * uGlow * 1.5;
        col += vec3(0.004, 0.009, 0.013);
        gl_FragColor = vec4(col * uFade, 1.0);
      }`,
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.RingGeometry(radius * 0.48, radius, 96), material));
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, radius * 0.07, 96, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x05090c, side: THREE.DoubleSide }),
  );
  rim.rotation.x = Math.PI / 2;
  group.add(rim);
  return { group, uniforms };
}

// Portique : deux jambes, un linteau, une tête. La caméra passe dessous.
function gate(z, s, tint) {
  const b = [];
  const add = (x, y, w, h, d, dz = 0) => b.push({ x: x * s, y: y * s, z: z + dz * s, w: w * s, h: h * s, d: d * s, tint, seed: 0.1, lit: 0 });
  for (const k of [-1, 1]) {
    add(k * 13, 5, 7, 11, 8);
    add(k * 13, 17, 6, 12, 7);
    add(k * 11.5, 30, 9, 4, 8);
    add(k * 17.6, 6, 1.6, 22, 5);
  }
  add(0, 35, 32, 4, 9);
  add(0, 40, 12, 5, 7);
  add(0, 31, 9, 3, 6);
  return b;
}

function createSpiral(count, z) {
  const rnd = seeded(77);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(data, 4));
  const material = new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uTime: { value: 0 }, uScale: { value: 400 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime, uScale;
      varying float vA;
      varying float vHot;
      void main() {
        float t = fract(seed.x + uTime * (0.012 + 0.02 * seed.y));
        float y = t * 46.0;
        // Une silhouette en sablier, tissée de brins qui montent.
        float strand = floor(seed.z * 9.0) / 9.0;
        float waist = 5.5 + 9.0 * pow(abs(t - 0.52) * 2.0, 1.7);
        float a = strand * 6.2832 + t * 5.0 + uTime * 0.12;
        float r = waist + (seed.w - 0.5) * (seed.y > 0.8 ? 7.0 : 0.7);
        vec3 p = vec3(cos(a) * r, y, sin(a) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * (0.10 + 0.26 * pow(seed.w, 5.0)) / -mv.z, 1.0, 9.0);
        vA = smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t) * (0.35 + 0.65 * seed.y);
        vHot = step(0.93, seed.w);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vA;
      varying float vHot;
      void main() {
        vec2 q = abs(gl_PointCoord - 0.5);
        if (max(q.x, q.y) > 0.42) discard;
        gl_FragColor = vec4(mix(vec3(0.12, 0.55, 0.75), vec3(0.9, 1.0, 1.0), vHot) * vA * uFade, 1.0);
      }`,
  });
  const mesh = new THREE.Points(geo, material);
  mesh.position.z = z;
  mesh.frustumCulled = false;
  return { mesh, material };
}

function createBeam(z) {
  const uniforms = { uTime: { value: 0 }, uGain: { value: 0 } };
  const beam = new THREE.ShaderMaterial({
    ...additive,
    uniforms,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGain;
      varying vec2 vUv;
      void main() {
        float d = abs(vUv.x - 0.5) * 2.0;
        float core = exp(-d * d * 90.0) * 1.3;
        float body = exp(-d * d * 14.0) * 0.32;
        float streak = 0.75 + 0.25 * sin(vUv.x * 160.0 + sin(vUv.y * 9.0 - uTime * 2.0));
        gl_FragColor = vec4((vec3(0.75, 0.97, 1.0) * core + vec3(0.12, 0.55, 0.75) * body * streak) * (1.0 - vUv.y * 0.55) * uGain, 1.0);
      }`,
  });
  const group = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(44, 420), beam);
  plane.position.y = 210;
  group.add(plane);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.1, 1.35), ...additive });
  const rings = [20, 27, 36].map((r, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.16, 6, 90), ringMat);
    m.rotation.x = Math.PI / 2;
    m.position.y = 10 + i * 13;
    group.add(m);
    return m;
  });
  group.position.z = z;
  return { group, uniforms, rings };
}

export function createGrid(aspect) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, aspect, 0.5, 2600);
  const sky = createSky();
  const floor = createFloor();
  scene.add(sky.mesh, floor);

  // Tout ce qui est dans `world` est doublé par un reflet sous le sol.
  const build = () => {
    const world = new THREE.Group();
    const boxes = [];
    const rnd = seeded(2010);
    for (let z = 60; z > -1500; z -= 44)
      for (const side of [-1, 1])
        for (let k = 0; k < 3; k++) {
          if (rnd() < 0.25) continue;
          const w = 18 + rnd() * 30;
          const h = 10 + Math.pow(rnd(), 2) * (50 + k * 55);
          boxes.push({ x: side * (118 + k * 62 + rnd() * 30), z: z + rnd() * 20, w, h, d: 18 + rnd() * 26, seed: rnd(), lit: 0.55, tint: [0.12, 0.42, 0.54] });
        }
    boxes.push(...gate(-205, 1.25, ORANGE));
    // Marches du portail.
    for (let i = 0; i < 4; i++) boxes.push({ x: 0, y: i * 1.6, z: -1190, w: 64 - i * 11, h: 1.6, d: 44 - i * 9, seed: 0.1, lit: 0, tint: CYAN });
    const blocks = createBlocks(boxes, { fog: 0.0042, side: THREE.DoubleSide });
    world.add(blocks.mesh);

    // La tour de données : un étage par domaine de compétences, le premier en haut.
    const floors = Array.from({ length: FLOORS }, (_, i) => {
      const w = 15 + i * 2.7;
      const y = (FLOORS - 1 - i) * 6.9 + 1;
      const slab = (dy, h, k, tint) => ({ x: TOWER_X, y: y + dy, z: -890, w: w * k, h, d: w * k, seed: 0.1, lit: 0, tint });
      const f = createBlocks([slab(0, 2.2, 1, [0.42, 1.25, 1.6]), slab(2.9, 2.2, 0.94, [0.42, 1.25, 1.6]), slab(5.6, 0.8, 0.6, [0.6, 1.1, 1.2])], { fog: 0.0042, side: THREE.DoubleSide });
      world.add(f.mesh);
      return f;
    });

    const discs = [
      [-1, 17, -372, 13],
      [-23, 12, -402, 8.5],
      [22, 13, -406, 8.5],
      [-17, 33, -424, 7],
      [17, 34, -428, 7],
      [0, 43, -440, 7],
    ].map(([x, dy, z, r], i) => {
      const d = createDisc(r, i === 0 ? CYAN : [0.16, 0.6, 0.82]);
      d.group.position.set(x, dy, z);
      world.add(d.group);
      return { ...d, y: dy };
    });
    const spiral = createSpiral(5200, -640);
    const beam = createBeam(-1190);
    const bike = createBike();
    world.add(spiral.mesh, beam.group, bike.group);
    return { world, floors, discs, spiral, beam, bike };
  };

  const real = build();
  const mirror = build();
  mirror.world.scale.y = -1;
  mirror.world.renderOrder = 1;
  scene.add(mirror.world, real.world);

  // Le nom, debout à l'horizon.
  let names = [];
  function placeName(portrait) {
    names.forEach((n) => {
      scene.remove(n.mesh);
      n.mesh.geometry.dispose();
      n.material.dispose();
    });
    const lines = portrait ? ['MARTIN', 'HOUZIAUX'] : ['MARTIN HOUZIAUX'];
    names = [1, -1].map((s) => {
      const n = createNeonName(lines, { size: 10, depth: 0.35 });
      n.mesh.renderOrder = s > 0 ? 5 : 1;
      n.material.uniforms.uGain.value = s > 0 ? 1 : 0.8;
      scene.add(n.mesh);
      return n;
    });
  }

  let portrait = null;
  let fov = 50;
  let width = 1;
  let height = 1;
  function resize(w, h) {
    width = w;
    height = h;
    camera.aspect = w / h;
    const p = camera.aspect < 0.9;
    fov = p ? 62 : 50;
    if (p !== portrait) {
      portrait = p;
      placeName(p);
    }
    // Le nom occupe toujours la même part de la largeur de l'écran.
    const dist = 90;
    const k = (2 * dist * Math.tan((fov * Math.PI) / 360) * camera.aspect * (p ? 0.84 : 0.76)) / names[0].width;
    const base = 6 + (names[0].height * k) / 2;
    names[0].mesh.scale.setScalar(k);
    names[1].mesh.scale.set(k, -k, k);
    names[0].mesh.position.set(0, base, -dist);
    names[1].mesh.position.set(0, -base, -dist);
    for (const s of [real, mirror]) s.spiral.material.uniforms.uScale.value = h * 1.1;
  }

  const cur = { focus: 0, floor: 0 };
  const look = new THREE.Vector3();
  const glow = [1, 0.5, 0.5, 0.5, 0.5, 0.5];
  const level = Array(FLOORS).fill(0.5);

  return {
    scene,
    camera,
    resize,
    setFocus: (i) => (cur.focus = i),
    setFloor: (i) => (cur.floor = i),
    // `progress` : position dans le trajet, `speed` : sections par seconde,
    // `arrive` : 0 au sortir de l'intro, 1 posé.
    update(progress, speed, time, dt, pointer, arrive) {
      const p = progress;
      const drop = Math.pow(1 - arrive, 3);
      const sway = Math.sin(p * Math.PI) ** 2;
      camera.position.set(pointer.x * 2.2, PATH.y(p) - pointer.y * 1.2 + drop * 150, PATH.z(p) + drop * 90);
      look.set(PATH.lookX(p), PATH.lookY(p), PATH.lookZ(p));
      camera.up.set(sway * 0.035 - drop * 0.5, 1, 0);
      camera.lookAt(look);
      camera.fov = fov + 9 * (1 - Math.exp(-Math.abs(speed) * 0.45)); // sensation de vitesse
      const dx = portrait ? 0 : -PATH.shift(p) * 0.2 * width;
      const dy = portrait ? PATH.lift(p) * 0.21 * height : 0;
      camera.setViewOffset(width, height, dx, dy, width, height);
      floor.position.set(0, 0, Math.round(camera.position.z / 60) * 60);

      sky.material.uniforms.uTime.value = time;
      names.forEach((n) => {
        n.mesh.visible = camera.position.z > -88;
      });
      glow.forEach((g, k) => (glow[k] = g + ((k === cur.focus ? 1.25 : 0.45) - g) * Math.min(1, dt * 6)));
      level.forEach((v, k) => (level[k] = v + ((k === cur.floor ? 1.9 : 0.42) - v) * Math.min(1, dt * 6)));
      for (const s of [real, mirror]) {
        s.floors.forEach((f, k) => (f.material.uniforms.uEdge.value = level[k]));
        const c = camera.position.z;
        s.bike.update(p, speed, time, dt, arrive, portrait ? 0.42 : 1);
        s.discs.forEach((d, k) => {
          d.uniforms.uFade.value = smooth(-50, -170, c);
          d.group.visible = c > -460 && c < -50;
          d.uniforms.uTime.value = time;
          d.uniforms.uGlow.value = glow[k];
          d.group.rotation.y = Math.sin(time * 0.35 + k * 1.9) * 0.42;
          d.group.rotation.x = Math.sin(time * 0.27 + k) * 0.1;
          d.group.position.y = d.y + Math.sin(time * 0.6 + k * 2.1) * 0.8;
          d.group.scale.setScalar(0.9 + glow[k] * 0.12);
        });
        s.spiral.material.uniforms.uTime.value = time;
        s.spiral.material.uniforms.uFade.value = smooth(-180, -400, c);
        s.spiral.mesh.visible = c > -665 && c < -180;
        const near = smooth(-620, -960, c);
        s.beam.uniforms.uTime.value = time;
        s.beam.uniforms.uGain.value = near;
        s.beam.group.visible = near > 0;
        s.beam.rings.forEach((r, k) => (r.position.y = 10 + k * 13 + Math.sin(time * 0.7 + k) * 2));
      }
    },
  };
}
