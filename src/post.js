import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function createPost(renderer, { samples = 2 } = {}) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, target);
  const render = new RenderPass(new THREE.Scene(), new THREE.Camera());
  // Les cubes de la dérésolution, dessinés par-dessus la scène et sous le halo.
  const over = new RenderPass(new THREE.Scene(), new THREE.Camera());
  over.clear = false;
  over.clearDepth = true;
  over.enabled = false;
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.19, 0.18, 0.32);
  // Le halo est flou par nature : le calculer deux fois plus petit ne se voit pas.
  const sizeBloom = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => sizeBloom(w / 2, h / 2);
  const final = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uFlash: { value: 0 }, uTime: { value: 0 }, uWarp: { value: 0 }, uCamp: { value: new THREE.Vector2() }, uWave: { value: 9 }, uFrom: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uFlash, uTime, uWarp, uWave;
      uniform vec2 uCamp; // camp quitté, camp rejoint (0 : cyan, 1 : orange)
      uniform vec3 uFrom; // origine de l'onde, et proportions de l'écran
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 c = vUv - 0.5;
        float r2 = dot(c, c);
        vec2 o = c * r2 * (0.006 + uWarp * 0.06);
        vec3 col = vec3(texture2D(tDiffuse, vUv - o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + o).b);
        // Changement de camp : une onde part du bouton et échange cyan et orange.
        float front = uWave - length((vUv - uFrom.xy) * vec2(uFrom.z, 1.0));
        float clu = mix(uCamp.x, uCamp.y, smoothstep(0.0, 0.03, front));
        float cold = clamp((col.b - col.r) / max(col.b, 0.001), 0.0, 1.0);
        vec3 warm = mix(vec3(1.0), vec3(1.12, 0.86, 0.55), cold); // un orange plus franc sur les néons
        col = mix(col, vec3(col.b, col.g * 0.38 + col.r * 0.62, col.r) * warm, clu);
        col += mix(vec3(0.5, 0.9, 1.1), vec3(1.1, 0.5, 0.15), uCamp.y) * exp(-abs(front) * 26.0) * step(uWave, 3.0) * 0.8;
        col *= 1.0 - r2 * 0.75;
        col = max(col - 0.006, 0.0);
        col = 1.0 - exp(-col * 1.3);
        col = mix(col, vec3(0.78, 0.96, 1.0), uFlash);
        col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
        col += (hash(vUv * 917.0 + fract(uTime)) - 0.5) * 0.018;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  composer.addPass(render);
  composer.addPass(over);
  composer.addPass(bloom);
  composer.addPass(final);
  return {
    composer,
    bloom,
    over,
    final: final.uniforms,
    use(scene, camera) {
      render.scene = scene;
      render.camera = camera;
    },
  };
}
