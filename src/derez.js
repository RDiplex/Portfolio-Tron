import * as THREE from 'three';

// La dérésolution : le texte d'une section se brise en cubes lumineux quand on la
// quitte, et d'autres cubes composent le texte de la suivante.
export const BREAK = 0.8; // secondes
export const FORM = 0.62;
const READY = 0.7; // part de FORM après laquelle le vrai texte prend le relais
const FAR = 1000; // distance de l'œil au plan de l'écran, en pixels

// Relève la forme du texte visible d'un bloc : un point par petit carré d'encre,
// repéré depuis le coin haut gauche du bloc.
const sheets = [6, 3].map((step) => ({ step, ctx: document.createElement('canvas').getContext('2d', { willReadFrequently: true }) }));
function trace(pane, limit) {
  const box = pane.getBoundingClientRect();
  for (const { step, ctx } of sheets) {
    ctx.canvas.width = Math.ceil(innerWidth / step);
    ctx.canvas.height = Math.ceil(box.height / step);
    ctx.scale(1 / step, 1 / step);
    ctx.translate(-box.left, -box.top);
    ctx.fillStyle = ctx.strokeStyle = '#fff';
  }
  const styles = new Map();
  const range = document.createRange();
  const walk = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const host = node.parentElement;
    if (!node.data.trim() || host.closest('h1, .floors > div:not(.up), .solo .floors > div:not(.open) dd')) continue;
    let look = styles.get(host);
    if (!look) {
      const s = getComputedStyle(host);
      look = { font: `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`, size: parseFloat(s.fontSize) };
      styles.set(host, look);
    }
    const { ctx } = sheets[look.size > 30 ? 0 : 1];
    ctx.font = look.font;
    for (const word of node.data.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const r = range.getClientRects()[0];
      if (!r) continue;
      const m = ctx.measureText(word[0]);
      const up = m.fontBoundingBoxAscent;
      const base = r.top + (r.height - up - m.fontBoundingBoxDescent) / 2 + up;
      ctx.save();
      ctx.translate(r.left, base);
      ctx.scale(r.width / m.width, 1); // la largeur variable de la police
      ctx.fillText(word[0], 0, 0);
      ctx.restore();
    }
  }
  const fine = sheets[1].ctx;
  fine.lineWidth = 3;
  pane.querySelectorAll('.go').forEach((b) => {
    const r = b.getBoundingClientRect();
    if (r.width) fine.strokeRect(r.left + 1, r.top + 1, r.width - 2, r.height - 2);
  });

  const points = [];
  for (const { step, ctx } of sheets) {
    const { width, height } = ctx.canvas;
    const { data } = ctx.getImageData(0, 0, width, height);
    for (let i = 3, n = 0; i < data.length; i += 4, n++) {
      const ink = data[i] / 255;
      if (ink > 0.22) points.push([((n % width) + 0.5) * step, (Math.floor(n / width) + 0.5) * step, step * Math.min(1, 0.45 + ink * 0.65), ink]);
    }
  }
  // Trop de points pour l'appareil : on en garde une partie, régulièrement répartie.
  if (points.length <= limit) return points;
  return Array.from({ length: limit }, (_, i) => points[Math.floor((i * points.length) / limit)]);
}

function createSwarm(limit) {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = box.index;
  geo.setAttribute('position', box.attributes.position);
  geo.setAttribute('normal', box.attributes.normal);
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(limit * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const luck = new THREE.InstancedBufferAttribute(Float32Array.from({ length: limit * 4 }, Math.random), 4);
  geo.setAttribute('iSpot', spot);
  geo.setAttribute('iLuck', luck);
  geo.instanceCount = 1;
  const uniforms = {
    uT: { value: 0 }, // 0 : texte composé, 1 : dispersé
    uWay: { value: 1 }, // 1 : on avance, -1 : on recule
    uShift: { value: 0 },
    uSize: { value: 1 },
    uView: { value: new THREE.Vector2(1, 1) },
    uReach: { value: 600 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 iSpot, iLuck;
      uniform float uT, uWay, uShift, uSize, uReach;
      uniform vec2 uView;
      varying vec3 vN;
      varying float vT, vInk;
      mat3 turn(vec3 a, float t) {
        float s = sin(t), c = cos(t), k = 1.0 - c;
        return mat3(
          c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s,
          a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s,
          a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k);
      }
      void main() {
        // Le texte se défait de la droite vers la gauche, avec un peu de désordre.
        float wait = (1.0 - min(iSpot.x / uReach, 1.0)) * 0.34 + iLuck.x * 0.16;
        float t = clamp((uT - wait) / 0.5, 0.0, 1.0);
        float e = t * t;
        float chunk = step(0.93, iLuck.w);
        float size = iSpot.z * uSize * (1.0 + smoothstep(0.0, 0.35, t) * (0.5 + chunk * 3.0)) * (1.0 - smoothstep(0.72, 1.0, t));
        mat3 r = turn(normalize(iLuck.xyz - 0.5 + 1e-3), t * (2.0 + 5.0 * iLuck.y));
        vec3 p = vec3(iSpot.x - uView.x * 0.5, uView.y * 0.5 - iSpot.y - uShift, 0.0);
        p.x += e * (90.0 + 420.0 * iLuck.z) + sin(t * 5.0 + iLuck.y * 6.3) * 14.0 * t;
        p.y += t * 70.0 * (iLuck.y - 0.35) - e * 230.0 * iLuck.x;
        p.z += uWay > 0.0 ? e * (150.0 + 620.0 * iLuck.y) : -e * (300.0 + 1500.0 * iLuck.y);
        vN = r * normal;
        vT = t;
        vInk = iSpot.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p + r * (position * size), 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN;
      varying float vT, vInk;
      void main() {
        vec3 n = normalize(vN);
        float face = 0.4 + 0.6 * max(n.z, 0.0) + 0.25 * max(n.y, 0.0);
        vec3 col = mix(vec3(0.62, 0.8, 0.9) * (0.45 + 0.55 * vInk), vec3(0.16, 0.62, 0.82), smoothstep(0.0, 0.25, vT));
        col += vec3(0.4, 0.6, 0.7) * smoothstep(0.0, 0.06, vT) * smoothstep(0.3, 0.08, vT); // éclair au moment où le cube se détache
        gl_FragColor = vec4(col * face, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  return { mesh, geo, spot, uniforms, busy: null };
}

// Le voile sombre sous le texte, dans la scène pour que les cubes passent devant.
function createVeil() {
  const uniforms = { uGain: { value: 0 }, uTall: { value: 0 }, uFrom: { value: 0.3 }, uTo: { value: 0.6 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uGain, uTall, uFrom, uTo;
      varying vec2 vUv;
      void main() {
        float x = mix(vUv.x, 1.0 - vUv.y, uTall);
        float k = clamp((x - uFrom) / (uTo - uFrom), 0.0, 1.0);
        gl_FragColor = vec4(0.0, 0.0002, 0.001, mix(1.0 - k, k, uTall) * uGain);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function createDerez(small) {
  const limit = small ? 3200 : 6500;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 10, 6000);
  camera.position.z = FAR;
  const veil = createVeil();
  const swarms = [createSwarm(limit), createSwarm(limit)]; // l'une se brise, l'autre se compose
  scene.add(veil.mesh, ...swarms.map((s) => s.mesh));

  // `top(section)` : position verticale du bloc de texte, maintenant ou à l'arrivée du vol.
  function launch(swarm, section, way, top) {
    const points = trace(section.firstElementChild, limit);
    let reach = 1;
    points.forEach((p, i) => {
      swarm.spot.array.set(p, i * 4);
      reach = Math.max(reach, p[0]);
    });
    swarm.spot.clearUpdateRanges();
    swarm.spot.addUpdateRange(0, points.length * 4);
    swarm.spot.needsUpdate = true;
    swarm.geo.instanceCount = points.length;
    swarm.uniforms.uReach.value = reach;
    swarm.uniforms.uWay.value = way;
    swarm.uniforms.uShift.value = top(section);
    swarm.busy = { section, t: 0 };
  }
  const drop = (swarm) => {
    swarm.busy = null;
    swarm.mesh.visible = false;
  };

  const [broken, formed] = swarms;
  let gain = 0;
  return {
    scene,
    camera,
    resize(w, h) {
      camera.aspect = w / h;
      camera.fov = (Math.atan(h / 2 / FAR) * 360) / Math.PI;
      camera.updateProjectionMatrix();
      swarms.forEach((s) => s.uniforms.uView.value.set(w, h));
    },
    // Quitte une section : son texte se brise.
    leave(section, way, top) {
      const forming = formed.busy?.section === section;
      if (forming) drop(formed);
      if (forming || section.classList.contains('on')) launch(broken, section, way, top);
      section.classList.remove('on');
    },
    // Entre dans une section : des cubes composent son texte, puis il s'affiche.
    enter(section, way, top) {
      if (formed.busy) formed.busy.section.classList.add('on');
      launch(formed, section, way, top);
    },
    clear: () => swarms.forEach(drop),
    // Affiche tout de suite, sans effet.
    show(section, on) {
      section.classList.toggle('on', on);
    },
    update(dt, section, top, tall) {
      if (broken.busy) {
        broken.busy.t += dt / BREAK;
        broken.uniforms.uT.value = broken.busy.t;
        broken.mesh.visible = true;
        if (broken.busy.t >= 1) drop(broken);
      }
      if (formed.busy) {
        const b = formed.busy;
        b.t += dt / FORM;
        const k = 1 - Math.min(1, b.t);
        formed.uniforms.uT.value = k;
        formed.uniforms.uShift.value = top(b.section);
        formed.uniforms.uSize.value = 1 - Math.min(1, Math.max(0, (b.t - 1) / 0.25));
        formed.mesh.visible = true;
        if (b.t >= READY) b.section.classList.add('on');
        if (b.t >= 1.25) drop(formed);
      }
      const want = section && section.id !== 'accueil' ? 0.88 : 0;
      gain += (want - gain) * (1 - Math.exp(-dt * 7));
      veil.uniforms.uGain.value = gain;
      veil.mesh.visible = gain > 0.004;
      veil.uniforms.uTall.value = tall ? 1 : 0;
      if (section && want) {
        const long = section.id === 'competences';
        const w = section.firstElementChild.offsetWidth / innerWidth + 0.14;
        veil.uniforms.uFrom.value = tall ? (long ? 0.08 : 0.36) : w * 0.45;
        veil.uniforms.uTo.value = tall ? (long ? 0.42 : 0.58) : w;
      }
    },
    // Montre les deux nuées, pour tout préparer avant le départ.
    warm: () => swarms.forEach((s) => (s.mesh.visible = true)),
  };
}
