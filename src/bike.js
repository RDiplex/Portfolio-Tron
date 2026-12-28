import * as THREE from 'three';
import { track } from './curves.js';

// Itinéraire de la moto sur la Grille : lignes droites et virages à angle droit.
const ROUTE = [
  [24, 150], [24, -144], [0, -144], [0, -270], [12, -270], [12, -432], [-12, -432], [-12, -522],
  [12, -522], [12, -708], [-12, -708], [-12, -936], [12, -936], [12, -1206],
  [-12, -1206], [-12, -1290], [12, -1290], [12, -1430],
];
// Où la moto s'arrête pour chaque section (z), et l'avance qu'elle prend entre deux.
const STOPS = [-56, -360, -622, -876, -1128, -1404];
const RADIUS = 6;
const TAIL = 260;

function buildRoute() {
  const pts = [];
  const push = (x, z) => {
    const l = pts[pts.length - 1];
    if (l && Math.hypot(x - l.x, z - l.z) < 1e-3) return;
    pts.push({ x, z, s: l ? l.s + Math.hypot(x - l.x, z - l.z) : 0 });
  };
  ROUTE.forEach((c, i) => {
    const a = ROUTE[i - 1];
    const b = ROUTE[i + 1];
    if (!a || !b) return push(...c);
    const u = [Math.sign(a[0] - c[0]), Math.sign(a[1] - c[1])];
    const v = [Math.sign(b[0] - c[0]), Math.sign(b[1] - c[1])];
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * Math.PI * 0.5;
      const cu = RADIUS * (1 - Math.sin(t));
      const cv = RADIUS * (1 - Math.cos(t));
      push(c[0] + u[0] * cu + v[0] * cv, c[1] + u[1] * cu + v[1] * cv);
    }
  });
  return pts;
}

const pts = buildRoute();
const length = pts[pts.length - 1].s;

function at(s) {
  const q = Math.min(length, Math.max(0, s));
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (pts[m].s <= q) lo = m;
    else hi = m;
  }
  const a = pts[lo];
  const b = pts[hi];
  const t = (q - a.s) / (b.s - a.s);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

const sAtZ = (z) => {
  const i = pts.findIndex((p, k) => k && p.z <= z);
  const a = pts[i - 1];
  const b = pts[i];
  return a.s + ((z - a.z) / (b.z - a.z)) * (b.s - a.s);
};
const stops = STOPS.map(sAtZ);
const keys = [];
stops.forEach((s, i) => {
  keys.push([i, s]);
  if (i < stops.length - 1) keys.push([i + 0.42, s + (stops[i + 1] - s) * 0.52]);
});
const distance = track(keys);

export const bikeAt = (progress) => at(distance(progress));

const neon = (k, warm) =>
  new THREE.MeshBasicMaterial({ color: warm ? new THREE.Color(1.6 * k, 0.55 * k, 0.12 * k) : new THREE.Color(0.42 * k, 1.25 * k, 1.6 * k) });

const createHull = (warm) => new THREE.ShaderMaterial({
  defines: warm ? { WARM: 1 } : {},
  side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    varying vec3 vN, vV;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vN, vV;
    void main() {
      vec3 n = normalize(vN);
      float rim = pow(1.0 - min(abs(dot(n, normalize(vV))), 1.0), 3.0);
      float top = smoothstep(0.2, 1.0, abs(n.y));
      vec3 col = vec3(0.004, 0.010, 0.015) + vec3(0.02, 0.09, 0.13) * top * 0.5 + vec3(0.10, 0.42, 0.56) * rim * 0.55;
      #ifdef WARM
      col = vec3(col.b, col.g * 0.42, col.r * 0.5);
      #endif
      gl_FragColor = vec4(col, 1.0);
    }`,
});

// La moto, dessinée de profil vers +x puis mise en volume. `warm` : celle de l'adversaire.
export function createModel(warm = false) {
  const hull = createHull(warm);
  const bike = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    bike.add(m);
    return m;
  };
  const extrude = (shape, width, bevel) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 18 });
    g.translate(0, 0, -width / 2);
    return g;
  };
  const bright = neon(1, warm);
  const soft = neon(0.55, warm);

  for (const x of [-2.6, 2.6]) {
    add(new THREE.TorusGeometry(1.22, 0.42, 14, 48), hull, x, 1.66).scale.z = 1.25;
    for (const z of [-0.52, 0.52]) add(new THREE.TorusGeometry(1.24, 0.07, 8, 56), bright, x, 1.66, z);
    for (const z of [-0.24, 0.24]) add(new THREE.TorusGeometry(1.63, 0.045, 6, 56), soft, x, 1.66, z);
  }

  const body = new THREE.Shape();
  body.moveTo(-3.9, 2.1);
  body.bezierCurveTo(-3.5, 3.5, -1.9, 3.5, -0.7, 2.9);
  body.bezierCurveTo(0.5, 2.4, 1.6, 3.4, 2.8, 3.4);
  body.bezierCurveTo(3.9, 3.35, 4.4, 2.6, 4.35, 2.0);
  body.bezierCurveTo(3.8, 3.0, 1.5, 3.2, 1.0, 1.1);
  body.lineTo(-1.0, 0.8);
  body.bezierCurveTo(-1.5, 3.1, -3.2, 3.1, -3.9, 2.1);
  add(extrude(body, 0.8, 0.16), hull);

  // Filets lumineux le long de la carrosserie.
  const line = (p, r, z) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, z))), 40, r, 6), bright);
  for (const z of [-0.6, 0.6]) {
    line([[-3.7, 2.55], [-2.6, 3.2], [-0.7, 2.75], [1.2, 2.75], [2.8, 3.22], [4.1, 2.6]], 0.055, z);
    line([[-0.9, 1.0], [-0.4, 1.5], [0.5, 1.6], [0.95, 1.25]], 0.05, z);
  }
  // Feu arrière, bien visible quand on suit la moto.
  add(new THREE.BoxGeometry(0.08, 0.14, 0.95), bright, -3.98, 2.35);

  // Pilote couché sur la machine, disque dans le dos.
  const rider = new THREE.Shape();
  rider.moveTo(-2.0, 3.1);
  rider.bezierCurveTo(-1.6, 4.5, 0.2, 4.95, 1.2, 4.3);
  rider.lineTo(2.1, 3.3);
  rider.lineTo(1.5, 3.1);
  rider.lineTo(0.7, 3.6);
  rider.lineTo(-0.6, 2.8);
  rider.closePath();
  add(extrude(rider, 0.55, 0.22), hull);
  add(new THREE.SphereGeometry(0.56, 20, 14), hull, 1.65, 4.6).scale.set(1.25, 0.95, 0.9);
  const visor = add(new THREE.TorusGeometry(0.5, 0.045, 6, 32), bright, 1.75, 4.6);
  visor.rotation.x = Math.PI / 2;
  const disc = add(new THREE.TorusGeometry(0.44, 0.07, 8, 36), bright, -0.95, 4.45);
  disc.rotation.set(0, Math.PI / 2, 0);
  disc.rotation.order = 'ZYX';
  disc.rotation.z = -0.85;
  return bike;
}

function createTrail() {
  const pos = [];
  const info = [];
  const idx = [];
  const H = 3.6;
  // Points réguliers, pour un dégradé propre dans les longues lignes droites.
  const n = Math.ceil(length / 1.5);
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * length;
    const p = at(s);
    pos.push(p.x, 0.05, p.z, p.x, H, p.z);
    info.push(s, 0, s, 1);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  geo.setIndex(idx);
  const material = new THREE.ShaderMaterial({
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uHead: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec2 info;
      varying vec2 vI;
      varying float vDist;
      void main() {
        vI = info;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHead, uTime;
      varying vec2 vI;
      varying float vDist;
      void main() {
        float a = uHead - vI.x;
        if (a < 0.0) discard;
        float fade = 1.0 - smoothstep(0.0, ${TAIL.toFixed(1)}, a);
        fade *= fade * smoothstep(3.0, 22.0, vDist);
        float y = clamp(vI.y, 0.0, 1.0);
        float w = max(fwidth(vI.y), 0.02);
        float edge = smoothstep(1.0 - w * 2.4, 1.0 - w * 0.8, y) + 0.6 * (1.0 - smoothstep(w * 0.6, w * 2.0, y));
        float flow = 0.8 + 0.2 * sin(vI.x * 0.9 + uTime * 5.0) * sin(vI.x * 0.23 - uTime * 2.0);
        vec3 col = vec3(0.05, 0.24, 0.33) * (0.35 + 0.65 * y) * flow + vec3(0.4, 1.0, 1.2) * edge;
        col += vec3(0.5, 0.9, 1.0) * exp(-a * 0.35) * 0.7;
        gl_FragColor = vec4(col * fade, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, material };
}

export function createBike() {
  const group = new THREE.Group();
  const model = createModel();
  model.scale.setScalar(1.3);
  model.rotation.order = 'YXZ';
  const trail = createTrail();
  group.add(model, trail.mesh);
  let facing = 1; // 1 : vers le fond, -1 : retour
  return {
    group,
    // `spread` resserre l'itinéraire sur les écrans étroits.
    update(progress, speed, time, dt, arrive, spread = 1) {
      const s = distance(progress) - Math.pow(1 - arrive, 2) * 190;
      const [p, a, b] = [s, s - 2.5, s + 2.5].map(at);
      for (const q of [p, a, b]) q.x *= spread;
      trail.mesh.scale.x = spread;
      const want = speed < -0.04 ? -1 : speed > 0.04 ? 1 : facing > 0 ? 1 : -1;
      facing += Math.sign(want - facing) * Math.min(Math.abs(want - facing), dt * 7);
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
      // La moto se couche dans les virages.
      const c = (a.x - p.x) * (b.z - p.z) - (a.z - p.z) * (b.x - p.x);
      model.position.set(p.x, 0, p.z);
      model.rotation.y = yaw + (1 - facing) * Math.PI * 0.5;
      model.rotation.x = Math.max(-0.6, Math.min(0.6, c * 0.28)) * facing;
      model.position.y = Math.sin(time * 9) * 0.015;
      trail.material.uniforms.uHead.value = s - 3.6;
      trail.material.uniforms.uTime.value = time;
    },
  };
}
