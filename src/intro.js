import * as THREE from 'three';
import { createNeonName, createNameTexture } from './neon.js';
import { createBlocks, seeded } from './blocks.js';
import { track, smooth } from './curves.js';

export const INTRO_END = 14.6;

const NAME_Y = 26;
const SIZE = 15;

// Rubans lumineux au sol, révélés par un front qui avance (aS < uDraw).
function createTraces(paths) {
  const pos = [];
  const info = [];
  const idx = [];
  const W = 2.6;
  for (const { pts, start, gain = 1 } of paths) {
    let s = start;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const l = Math.hypot(bx - ax, bz - az);
      const nx = (-(bz - az) / l) * W;
      const nz = ((bx - ax) / l) * W;
      const b = pos.length / 3;
      pos.push(ax + nx, 0.15, az + nz, ax - nx, 0.15, az - nz, bx + nx, 0.15, bz + nz, bx - nx, 0.15, bz - nz);
      info.push(-1, s, gain, 1, s, gain, -1, s + l, gain, 1, s + l, gain);
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      s += l;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uDraw: { value: 0 }, uReal: { value: -1e5 } },
    vertexShader: /* glsl */ `
      attribute vec3 info;
      varying vec3 vI;
      varying float vX;
      void main() { vI = info; vX = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uDraw, uReal;
      varying vec3 vI;
      varying float vX;
      void main() {
        float a = uDraw - vI.y;
        if (a < 0.0) discard;
        float d = min(abs(vI.x), 1.0);
        float w = max(0.07, fwidth(vI.x) * 0.8);
        float core = 1.0 - smoothstep(w * 0.6, w * 1.5, d);
        float halo = pow(1.0 - d, 3.0) * 0.16;
        float head = exp(-a * 0.09);
        float dim = mix(1.0, 0.12, smoothstep(0.0, 90.0, uReal - vX));
        vec3 c = mix(vec3(0.18, 0.62, 0.78), vec3(0.9, 1.0, 1.0), head);
        gl_FragColor = vec4(c * (core + halo) * (0.8 + head * 2.2) * vI.z * dim, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, material: mat };
}

function createCity(half, nameHalf, name) {
  const rnd = seeded(1982);
  const boxes = [];
  const traces = [];
  const blocks = [[-nameHalf - 8, nameHalf + 8]];
  for (let x = blocks[0][0] - 24; x > -540; x -= 114) blocks.push([x - 90, x]);
  for (let x = blocks[0][1] + 24; x < 420; x += 114) blocks.push([x, x + 90]);

  // Les deux premiers traits rejoignent chacun un coin du premier îlot et en deviennent le contour.
  const corner = Math.min(...blocks.map(([x0]) => x0)) - 2;
  const first = { pts: [[-1010, -5], [-715, -5], [-715, 6], [-640, 6], [-640, -3], [corner, -3], [corner, 2 - half]], start: -1010, gain: 1.15 };
  const second = { pts: [[-715, 6], [-715, half - 9], [corner, half - 9], [corner, half - 2]], start: -704, gain: 0.8 };
  traces.push(first, second);
  const arrival = ({ pts, start }) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : s), start);

  for (const [x0, x1] of blocks)
    for (const side of [-1, 1]) {
      const z = (v) => side * v;
      const late = x0 - 2 === corner ? arrival(side < 0 ? first : second) - corner : 0;
      const far = half + 250;
      // Contour des îlots, dessiné depuis l'avenue comme une piste de circuit imprimé.
      for (const o of [0, 1.7, 3.6]) {
        const a = x0 - 2 - o;
        const b = x1 + 2 + o;
        const zz = half - 2 - o;
        const g = o ? 0.65 : 1;
        traces.push({ pts: [[a, z(zz)], [b, z(zz)], [b, z(far)]], start: a + late, gain: g });
        traces.push({ pts: [[a, z(zz)], [a, z(far)]], start: a + 8 + late, gain: g });
      }
      // Pistes internes, à angle droit.
      for (let k = 0; k < 5; k++) {
        const a = x0 + rnd() * (x1 - x0) * 0.6;
        const l1 = 8 + rnd() * 26;
        const l2 = 10 + rnd() * 34;
        const l3 = 8 + rnd() * 20;
        const zz = half + 8 + rnd() * 120;
        traces.push({ pts: [[a, z(zz)], [a + l1, z(zz)], [a + l1, z(zz + l2)], [a + l1 + l3, z(zz + l2)]], start: a + 10 * rnd(), gain: 0.55 });
      }
      let depth = half;
      for (let row = 0; row < 5; row++) {
        const d = 30 + rnd() * 14;
        for (let x = x0; x < x1 - 6; ) {
          let w = 20 + rnd() * 28;
          if (x1 - x - w < 16) w = x1 - x;
          const h = (row === 0 ? 62 : 40) + rnd() * (row === 0 ? 52 : 80);
          const seed = rnd();
          const lit = 0.7 + rnd() * 0.5;
          const cz = z(depth + d / 2);
          boxes.push({ x: x + w / 2, z: cz, w: w - 0.8, h, d, seed, lit });
          if (rnd() > 0.35) boxes.push({ x: x + w / 2, y: h, z: cz, w: w * 0.62, h: 8 + rnd() * 26, d: d * 0.6, seed, lit });
          if (rnd() > 0.5) boxes.push({ x: x + w * 0.3, y: h, z: z(depth + d * 0.3), w: w * 0.2, h: 4 + rnd() * 5, d: d * 0.2, seed, lit: 0 });
          x += w;
        }
        depth += d + (row % 2 ? 20 : 2);
      }
    }

  const city = createBlocks(boxes, { name });
  const lines = createTraces(traces);
  return { city, lines };
}

function createRoad(half, name) {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uReal: { value: -1e5 }, uTime: { value: 0 }, uHalf: { value: half }, uPower: { value: 0 },
      uName: { value: name.texture }, uNameRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uReal, uTime, uHalf, uPower;
      uniform sampler2D uName;
      uniform vec4 uNameRect;
      varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float real = smoothstep(0.0, 90.0, uReal - vW.x);
        vec3 col = vec3(0.0);
        float z = vW.z / uHalf;
        if (abs(z) < 1.0 && real > 0.0) {
          float lanes = 6.0;
          float l = (z * 0.5 + 0.5) * lanes;
          float id = floor(l);
          float f = fract(l) - 0.5;
          float aa = fwidth(l);
          float mark = smoothstep(0.5 - 0.03 - aa, 0.5 - 0.03, abs(f)) * step(0.45, fract(vW.x / 9.0));
          col += vec3(0.32, 0.27, 0.16) * mark * 0.55;
          col += vec3(0.075, 0.058, 0.024) * (1.0 - z * z * 0.6) * (0.55 + 0.45 * sin(vW.x * 0.09));
          // Circulation : phares et feux en traînées.
          float dir = id < lanes * 0.5 ? 1.0 : -1.0;
          float speed = 26.0 + 16.0 * hash(vec2(id, 1.0));
          float q = (vW.x * dir - uTime * speed) / 58.0 + hash(vec2(id, 5.0));
          float car = hash(vec2(floor(q), id));
          float tail = pow(fract(q), 9.0) * step(0.35, car) * exp(-f * f * 70.0);
          col += (dir > 0.0 ? vec3(1.0, 0.85, 0.6) : vec3(1.0, 0.22, 0.08)) * tail * 1.5;
        }
        vec2 uv = (vW.xz - uNameRect.xy) / uNameRect.zw * vec2(1.0, -1.0) + 0.5;
        float edge = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
        vec2 q = abs(uv - 0.5);
        float pool = smoothstep(0.62, 0.3, q.x) * smoothstep(1.1, 0.1, q.y);
        col *= 1.0 - pool * uPower * 0.7;
        col += vec3(0.02, 0.09, 0.14) * pool * uPower;
        col += vec3(0.08, 0.32, 0.5) * textureLod(uName, uv, 3.5).r * edge * uPower * 0.35;
        gl_FragColor = vec4(col * real, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 900), mat);
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, material: mat };
}

export function createIntro(aspect) {
  const portrait = aspect < 0.9;
  const lines = portrait ? ['MARTIN', 'HOUZIAUX'] : ['MARTIN HOUZIAUX'];
  const neon = createNeonName(lines, { size: SIZE, depth: 0.6 });
  const tex = createNameTexture(lines);
  const half = portrait ? 29 : 17;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000105);
  const camera = new THREE.PerspectiveCamera(portrait ? 64 : 50, aspect, 1, 3000);

  const { city, lines: traces } = createCity(half, neon.width / 2, tex);
  const road = createRoad(half, tex);
  neon.mesh.rotation.x = -Math.PI / 2;
  neon.mesh.position.y = NAME_Y;
  neon.mesh.renderOrder = 5;
  scene.add(road.mesh, city.mesh, traces.mesh, neon.mesh);

  const rect = new THREE.Vector4(0, 0, tex.w * SIZE, tex.h * SIZE);
  for (const m of [city.material, road.material]) m.uniforms.uNameRect.value.copy(rect);
  city.material.uniforms.uNameY.value = NAME_Y;

  // La caméra plonge dans le O de HOUZIAUX.
  const o = neon.letters.find((l) => l.char === 'O');
  const target = { x: o.cx * SIZE, z: -o.cy * SIZE };

  let path;
  function resize(a) {
    camera.aspect = a;
    camera.updateProjectionMatrix();
    const fit = neon.width / 0.84 / (2 * Math.tan((camera.fov * Math.PI) / 360) * a);
    const top = NAME_Y + fit;
    path = {
      x: track([[0, -800], [2, -712], [5, -500], [8, -250], [10.4, -40], [11.6, 0], [12.8, target.x * 0.35], [14, target.x], [14.6, target.x]]),
      z: track([[0, 0], [12, 0], [14, target.z], [14.6, target.z]]),
      y: track([[0, 52], [2, 78], [5, 165], [8, Math.max(230, top * 0.95)], [10.6, top * 1.04], [12.4, top * 0.93], [13.4, NAME_Y + fit * 0.42], [14.6, 14]]),
      roll: track([[0, 0], [11.4, 0], [13, 0.16], [14.6, 0.75]]),
    };
  }
  resize(aspect);

  const draw = track([[0, -800], [2, -690], [5, -370], [8, -40], [10, 420], [11, 1300]]);
  const grow = track([[0, -1500], [3.6, -900], [5, -560], [8, -150], [10, 420], [10.6, 900]]);
  const real = track([[0, -1500], [6.8, -1000], [8, -420], [9.6, 60], [10.6, 700]]);

  return {
    scene,
    camera,
    portrait,
    resize,
    update(t, time, pointer) {
      const d = draw(t);
      const r = real(t);
      city.material.uniforms.uDraw.value = d - 30;
      city.material.uniforms.uGrow.value = grow(t);
      city.material.uniforms.uReal.value = r;
      traces.material.uniforms.uDraw.value = d;
      traces.material.uniforms.uReal.value = r;
      road.material.uniforms.uReal.value = r;
      road.material.uniforms.uTime.value = time;
      const power = smooth(9.7, 11, t);
      neon.material.uniforms.uPower.value = power;
      neon.mesh.visible = power > 0;
      city.material.uniforms.uPower.value = power;
      road.material.uniforms.uPower.value = power;

      const roll = path.roll(t);
      const x = path.x(t);
      const z = path.z(t);
      const calm = 1 - smooth(12, 13.5, t);
      camera.position.set(x + pointer.x * 7 * calm, path.y(t), z + pointer.y * 4 * calm);
      camera.up.set(Math.sin(roll), 0, -Math.cos(roll));
      camera.lookAt(x, camera.position.y - 100, z);
    },
    flash: (t) => smooth(13.95, INTRO_END, t),
    dispose() {
      scene.traverse((n) => {
        n.geometry?.dispose();
        n.material?.dispose();
      });
      tex.texture.dispose();
    },
  };
}
