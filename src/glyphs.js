// Lettrage original du nom, dessiné sur une grille de hauteur 1.
// Chaque lettre est une liste de pièces séparées par un jour, façon enseigne néon.

const T = 0.2; // épaisseur des fûts
const GAP = 0.2;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / l, a[1] / l];
};

// Arrondit les angles droits d'une ligne brisée.
function roundCorners(pts, r) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const c = pts[i];
    const u = norm(sub(pts[i - 1], c));
    const v = norm(sub(pts[i + 1], c));
    for (let k = 0; k <= 10; k++) {
      const a = (k / 10) * Math.PI * 0.5;
      const cu = r * (1 - Math.sin(a));
      const cv = r * (1 - Math.cos(a));
      out.push([c[0] + u[0] * cu + v[0] * cv, c[1] + u[1] * cu + v[1] * cv]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// Épaissit une ligne centrale en contour fermé.
function stroke(pts, r = 0.3) {
  const p = pts.length > 2 ? roundCorners(pts, r) : pts;
  const left = [];
  const right = [];
  for (let i = 0; i < p.length; i++) {
    const d = norm(sub(p[Math.min(i + 1, p.length - 1)], p[Math.max(i - 1, 0)]));
    const n = [(-d[1] * T) / 2, (d[0] * T) / 2];
    left.push([p[i][0] + n[0], p[i][1] + n[1]]);
    right.push([p[i][0] - n[0], p[i][1] - n[1]]);
  }
  return { contours: [[...left, ...right.reverse()]] };
}

const poly = (...pts) => ({ contours: [pts] });

function ring(cx, cy, r) {
  const circle = (rad) =>
    Array.from({ length: 56 }, (_, i) => {
      const a = (i / 56) * Math.PI * 2;
      return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
    });
  return { contours: [circle(r + T / 2), circle(r - T / 2)] };
}

const GLYPHS = {
  M: { w: 1.2, parts: [stroke([[0.1, 0], [0.1, 0.9], [1.1, 0.9], [1.1, 0]]), stroke([[0.6, 0], [0.6, 0.72]])] },
  A: { w: 1, parts: [stroke([[0.1, 0], [0.1, 0.9], [0.9, 0.9], [0.9, 0]], 0.36), stroke([[0.28, 0.36], [0.72, 0.36]])] },
  R: {
    w: 0.96,
    parts: [
      stroke([[0.1, 0], [0.1, 0.9], [0.86, 0.9], [0.86, 0.46], [0.3, 0.46]], 0.21),
      poly([0.4, 0.29], [0.66, 0.29], [0.96, 0], [0.69, 0]),
    ],
  },
  T: { w: 1, parts: [stroke([[0, 0.9], [1, 0.9]]), stroke([[0.5, 0], [0.5, 0.73]])] },
  I: { w: 0.2, parts: [stroke([[0.1, 0], [0.1, 1]])] },
  N: {
    w: 1.1,
    parts: [stroke([[0.1, 0], [0.1, 1]]), stroke([[1, 0], [1, 1]]), poly([0.28, 1], [0.5, 1], [0.82, 0], [0.6, 0])],
  },
  H: { w: 0.9, parts: [stroke([[0.1, 0], [0.1, 1]]), stroke([[0.8, 0], [0.8, 1]]), stroke([[0.27, 0.5], [0.63, 0.5]])] },
  O: { w: 1, parts: [ring(0.5, 0.5, 0.4)] },
  U: { w: 1, parts: [stroke([[0.1, 1], [0.1, 0.1], [0.9, 0.1], [0.9, 1]], 0.36)] },
  Z: {
    w: 0.9,
    parts: [stroke([[0, 0.9], [0.9, 0.9]]), stroke([[0, 0.1], [0.9, 0.1]]), poly([0.62, 0.74], [0.88, 0.74], [0.28, 0.26], [0.02, 0.26])],
  },
  X: {
    w: 0.95,
    parts: [
      poly([0, 1], [0.26, 1], [0.95, 0], [0.69, 0]),
      poly([0.69, 1], [0.95, 1], [0.645, 0.558], [0.515, 0.746]),
      poly([0.26, 0], [0, 0], [0.305, 0.442], [0.435, 0.254]),
    ],
  },
};

// Compose une ou plusieurs lignes, centrées sur l'origine.
export function layout(lines, leading = 1.45) {
  const measure = (s) =>
    [...s].reduce((w, c) => w + (c === ' ' ? 0.55 : GLYPHS[c].w + GAP), 0) - GAP;
  const width = Math.max(...lines.map(measure));
  const height = 1 + (lines.length - 1) * leading;
  const letters = [];
  lines.forEach((line, li) => {
    let x = -measure(line) / 2;
    const y = height / 2 - 1 - li * leading;
    for (const c of line) {
      if (c === ' ') {
        x += 0.55;
        continue;
      }
      const g = GLYPHS[c];
      letters.push({
        char: c,
        cx: x + g.w / 2,
        cy: y + 0.5,
        contours: g.parts.flatMap((p) => p.contours.map((ct) => ct.map(([a, b]) => [a + x, b + y]))),
      });
      x += g.w + GAP;
    }
  });
  return { letters, width, height };
}

// Version SVG du nom, pour l'en-tête et le mode sans 3D.
export function toSVG(lines) {
  const { letters, width, height } = layout(lines);
  const p = 0.08;
  const d = letters
    .flatMap((l) => l.contours)
    .map((c) => 'M' + c.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join('L') + 'Z')
    .join('');
  return `<svg viewBox="${-width / 2 - p} ${-height / 2 - p} ${width + 2 * p} ${height + 2 * p}" aria-hidden="true"><path fill-rule="evenodd" d="${d}"/></svg>`;
}
