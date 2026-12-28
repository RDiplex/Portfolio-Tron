import * as THREE from 'three';
import { layout } from './glyphs.js';

// Transforme le lettrage en néon 3D : un tube lumineux sur chaque contour
// et des parois qui s'éteignent en profondeur.
export function createNeonName(lines, { size = 10, depth = 0.55, tube = 0.085 } = {}) {
  const text = layout(lines);
  const pos = [];
  const info = []; // x : profil du tube (-1..1) ou profondeur (0..1), y : 0 tube / 1 paroi, z : lettre
  const idx = [];

  text.letters.forEach((letter, li) => {
    for (const c of letter.contours) {
      const n = c.length;
      const base = pos.length / 3;
      for (let i = 0; i < n; i++) {
        const a = c[(i + n - 1) % n];
        const b = c[i];
        const d = c[(i + 1) % n];
        const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const l2 = Math.hypot(d[0] - b[0], d[1] - b[1]) || 1;
        const n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1];
        const n2 = [-(d[1] - b[1]) / l2, (d[0] - b[0]) / l2];
        let m = [n1[0] + n2[0], n1[1] + n2[1]];
        const ml = Math.hypot(m[0], m[1]) || 1;
        m = [m[0] / ml, m[1] / ml];
        const k = Math.min(1 / Math.max(m[0] * n1[0] + m[1] * n1[1], 0.3), 1.9) * tube;
        pos.push(b[0] + m[0] * k, b[1] + m[1] * k, 0.002, b[0] - m[0] * k, b[1] - m[1] * k, 0.002);
        pos.push(b[0], b[1], 0, b[0], b[1], -depth);
        info.push(-1, 0, li, 1, 0, li, 0, 1, li, 1, 1, li);
      }
      for (let i = 0; i < n; i++) {
        const p = base + i * 4;
        const q = base + ((i + 1) % n) * 4;
        idx.push(p, p + 1, q, p + 1, q + 1, q, p + 2, p + 3, q + 2, p + 3, q + 3, q + 2);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('info', new THREE.Float32BufferAttribute(info, 3));
  geometry.setIndex(idx);
  geometry.scale(size, size, size);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPower: { value: 1 }, // 0 éteint, 1 allumé ; les lettres s'allument l'une après l'autre
      uCount: { value: text.letters.length },
      uGain: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 info;
      varying vec3 vInfo;
      void main() {
        vInfo = info;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uPower, uCount, uGain, uTime;
      varying vec3 vInfo;
      void main() {
        float on = clamp(uPower * (uCount + 4.0) - vInfo.z, 0.0, 4.0) / 4.0;
        float flick = on >= 1.0 ? 1.0 : on * step(0.45, fract(sin(floor(on * 14.0) + vInfo.z * 7.3) * 91.7));
        vec3 col;
        if (vInfo.y < 0.5) {
          float d = min(abs(vInfo.x), 1.0);
          float core = smoothstep(0.52, 0.3, d);
          float halo = pow(1.0 - d, 2.0);
          col = vec3(0.75, 0.95, 1.0) * core * 1.25 + vec3(0.12, 0.5, 0.85) * halo * 0.55;
        } else {
          float f = clamp(1.0 - vInfo.x, 0.0, 1.0);
          col = vec3(0.10, 0.42, 0.68) * (f * f * 0.8 + 0.05);
        }
        gl_FragColor = vec4(col * flick * uGain, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, material, width: text.width * size, height: text.height * size, letters: text.letters, size };
}

// Texture du nom, utilisée pour ses reflets sur les façades et sur la route.
export function createNameTexture(lines, pad = 0.6) {
  const { letters, width, height } = layout(lines);
  const w = width + pad * 2;
  const h = height + pad * 2;
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = Math.round((2048 * h) / w);
  const g = c.getContext('2d');
  const s = c.width / w;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, c.width / 2, c.height / 2);
  g.lineJoin = 'round';
  g.strokeStyle = '#fff';
  for (const [lw, blur, alpha] of [[0.09, 40, 0.5], [0.055, 8, 1]]) {
    g.lineWidth = lw;
    g.shadowColor = '#fff';
    g.shadowBlur = blur;
    g.globalAlpha = alpha;
    for (const l of letters)
      for (const ct of l.contours) {
        g.beginPath();
        ct.forEach(([x, y], i) => (i ? g.lineTo(x, -y) : g.moveTo(x, -y)));
        g.closePath();
        g.stroke();
      }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return { texture, w, h };
}
