import * as THREE from 'three';

// Volumes noirs aux arêtes lumineuses. Le même matériau sert aux immeubles de
// l'intro et à l'architecture de la Grille.
// Une boîte : { x, y, z, w, h, d, tint: [r, g, b], seed, lit }
export function createBlocks(boxes, opts = {}) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.attributes.position);
  geo.setAttribute('normal', box.attributes.normal);
  const attr = (f, n) => new THREE.InstancedBufferAttribute(new Float32Array(boxes.flatMap(f)), n);
  geo.setAttribute('iPos', attr((b) => [b.x, b.y ?? 0, b.z, b.seed ?? 0.5], 4));
  geo.setAttribute('iSize', attr((b) => [b.w, b.h, b.d, b.lit ?? 1], 4));
  geo.setAttribute('iTint', attr((b) => b.tint ?? [0.22, 0.72, 0.9], 3));
  geo.instanceCount = boxes.length;

  const material = new THREE.ShaderMaterial({
    side: opts.side ?? THREE.FrontSide,
    uniforms: {
      uDraw: { value: 1e5 }, // front du tracé au sol
      uGrow: { value: 1e5 }, // front de l'extrusion
      uReal: { value: 1e5 }, // front du passage à la ville réelle
      uEdge: { value: opts.edge ?? 1 },
      uFog: { value: opts.fog ?? 0 },
      uPower: { value: 0 },
      uName: { value: opts.name?.texture ?? null },
      uNameRect: { value: new THREE.Vector4(0, 0, 1, 1) }, // x, z, largeur, hauteur
      uNameY: { value: 0 },
    },
    defines: opts.name ? { REFLECT_NAME: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec4 iPos, iSize;
      attribute vec3 iTint;
      uniform float uDraw, uGrow, uReal;
      varying vec3 vWorld, vN, vTint;
      varying vec2 vFace, vFaceSize;
      varying vec4 vState; // tracé, extrusion, réel, graine
      varying float vLit, vDist;
      void main() {
        float lag = iPos.w * 50.0;
        float grow = clamp((uGrow - iPos.x - lag) / 150.0, 0.0, 1.0);
        grow = 1.0 - pow(1.0 - grow, 3.0);
        vec3 p = position * iSize.xyz;
        vec3 w = vec3(iPos.x + p.x, (iPos.y + p.y) * grow + 0.05, iPos.z + p.z);
        vN = normal;
        vWorld = w;
        vTint = iTint;
        vLit = iSize.w;
        vec3 c = position + vec3(0.5, 0.0, 0.5);
        if (abs(normal.x) > 0.5) { vFace = vec2(c.z, c.y); vFaceSize = vec2(iSize.z, iSize.y * grow); }
        else if (abs(normal.z) > 0.5) { vFace = vec2(c.x, c.y); vFaceSize = vec2(iSize.x, iSize.y * grow); }
        else { vFace = vec2(c.x, c.z); vFaceSize = iSize.xz; }
        vFace *= vFaceSize;
        vState = vec4(uDraw - w.x - lag * 0.6, grow, uReal - w.x, iPos.w);
        vec4 mv = viewMatrix * modelMatrix * vec4(w, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uEdge, uFog, uPower, uNameY;
      uniform sampler2D uName;
      uniform vec4 uNameRect;
      varying vec3 vWorld, vN, vTint;
      varying vec2 vFace, vFaceSize;
      varying vec4 vState;
      varying float vLit, vDist;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float line(float d, float w) {
        float a = max(fwidth(d), 1e-4);
        float ww = max(w, a * 0.9);
        return (1.0 - smoothstep(ww - a, ww + a, d)) * min(1.0, w / ww + 0.35);
      }
      void main() {
        if (vState.x < 0.0) discard;
        vec2 m = min(vFace, vFaceSize - vFace);
        float e = max(min(m.x, m.y), 0.0); // l'anticrénelage peut lire juste hors de la face
        float real = smoothstep(0.0, 90.0, vState.z);
        float wire = line(e, 0.28) * 1.15 + exp(-e * 0.9) * 0.16;
        bool side = abs(vN.y) < 0.5;
        if (side && vState.w > 0.45) {
          float fl = abs(fract(vFace.y / 9.0 + 0.5) - 0.5) * 9.0;
          wire += line(fl, 0.12) * 0.28;
        }
        float head = exp(-vState.x * 0.05) * 1.5;
        vec3 col = vTint * wire * (0.75 + head) * mix(1.0, 0.2, real) * uEdge;
        col += vec3(0.55, 0.95, 1.0) * wire * exp(-pow(vState.z / 16.0, 2.0)) * 1.4;

        if (side) {
          vec2 cell = vec2(2.3, 3.4);
          vec2 g = vFace / cell;
          vec2 id = floor(g) + vState.w * 97.0;
          vec2 f = fract(g);
          float fw = max(fwidth(g.x), fwidth(g.y));
          float pane = step(0.16, f.x) * step(f.x, 0.84) * step(0.28, f.y) * step(f.y, 0.8);
          float r = hash(id);
          float floorOn = step(0.86, hash(vec2(id.y, vState.w)));
          float on = max(step(0.93, r), floorOn * step(0.35, r));
          float lum = mix(on * pane, 0.05, smoothstep(0.35, 1.1, fw));
          vec3 tone = mix(vec3(1.0, 0.72, 0.36), vec3(0.62, 0.9, 1.0), step(0.55, hash(id.yx + 3.0)));
          col += tone * lum * real * vLit * (0.35 + 0.65 * hash(id + 9.0));
          col += vec3(0.002, 0.006, 0.009) * real * (0.5 + 0.5 * pane);
          #ifdef REFLECT_NAME
          if (abs(vN.z) > 0.5 && vWorld.y > uNameY) {
            vec3 R = reflect(normalize(vWorld - cameraPosition), vN);
            float t = (uNameY - vWorld.y) / R.y;
            vec2 hit = vWorld.xz + R.xz * t;
            vec2 uv = (hit - uNameRect.xy) / uNameRect.zw * vec2(1.0, -1.0) + 0.5;
            if (R.y < 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
              float n = texture2D(uName, uv).r;
              float slat = 0.35 + 0.65 * smoothstep(0.2, 0.3, f.x) * smoothstep(0.9, 0.8, f.x);
              col += vec3(0.10, 0.52, 0.62) * n * slat * uPower * real * 0.85;
            }
          }
          #endif
        } else {
          col += vec3(0.001, 0.003, 0.005) * real;
        }
        float fog = exp(-vDist * uFog);
        gl_FragColor = vec4(col * fog, 1.0);
      }`,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, material };
}

// Générateur pseudo-aléatoire : la même ville à chaque visite.
export function seeded(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
