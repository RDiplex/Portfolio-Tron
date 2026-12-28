// Les règles du duel, sans rien dessiner : deux motos avancent case par case et
// laissent un mur derrière elles. Une moto qui touche un mur a perdu la manche.
export const SIZE = 41;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // tourner à droite : +1
const HIT = 0.5; // part de la case parcourue quand la moto touche le mur
const GRACE = 0.4; // et jusqu'où un virage tardif la sauve encore

// L'adversaire regarde plus loin et se trompe moins à chaque point qu'on lui prend.
const LEVELS = [
  { sight: 7, blink: 0.6, noise: 16 },
  { sight: 11, blink: 0.45, noise: 9 },
  { sight: 26, blink: 0.1, noise: 2 },
];

export function createRound(level = 0, rnd = Math.random) {
  const taken = new Uint8Array(SIZE * SIZE);
  const free = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && !taken[y * SIZE + x];
  const mid = (SIZE - 1) / 2;
  const rider = (x, y, turns) => {
    taken[y * SIZE + x] = 1;
    // `turns` compte les quarts de tour sans revenir à zéro, pour tourner la caméra du bon côté.
    return { x, y, turns, queue: [], corners: [[x, y]], length: 0, doomed: false, stuck: false, dead: false };
  };
  const riders = [rider(mid - 4, SIZE - 5, 0), rider(mid + 4, 4, 2)];
  const round = { riders, part: 0, time: 0, speed: 9, over: false, winner: -1, turn, update };

  const ahead = (r, side = 0) => {
    const [dx, dy] = DIRS[(((r.turns + side) % 4) + 4) % 4];
    return [r.x + dx, r.y + dy];
  };
  const enter = (r) => {
    r.next = ahead(r);
    taken[r.next[1] * SIZE + r.next[0]] = 1;
  };

  function turn(side) {
    const r = riders[0];
    if (round.over) return;
    if (r.doomed && round.part < GRACE && free(...ahead(r, side))) {
      r.corners.push([r.x, r.y]);
      r.turns += side;
      r.doomed = false;
      enter(r);
    } else if (!r.doomed && r.queue.length < 2) r.queue.push(side);
  }

  // Compte les cases que la moto `i` atteindrait avant l'autre, en partant de `from`.
  const reach = new Int16Array(SIZE * SIZE);
  function territory(from, other, sight) {
    reach.fill(0);
    let edge = [[from, 1], [other, -1]];
    reach[from[1] * SIZE + from[0]] = 1;
    let score = 0;
    for (let d = 0; d < sight && edge.length; d++) {
      const grown = [];
      for (const [[x, y], who] of edge)
        for (const [dx, dy] of DIRS) {
          const p = [x + dx, y + dy];
          if (!free(...p) || reach[p[1] * SIZE + p[0]]) continue;
          reach[p[1] * SIZE + p[0]] = who;
          score += who > 0 ? 1 : -0.6;
          grown.push([p, who]);
        }
      edge = grown;
    }
    return score;
  }

  function think(r, other) {
    const { sight, blink, noise } = LEVELS[Math.min(level, LEVELS.length - 1)];
    const open = free(...ahead(r));
    if (open && rnd() < blink) return 0;
    let best = 0;
    let top = -Infinity;
    for (const side of [0, -1, 1]) {
      const p = ahead(r, side);
      if (!free(...p)) continue;
      const score = territory(p, [other.x, other.y], sight) + rnd() * noise + (side ? 0 : noise * 0.5);
      if (score > top) [best, top] = [side, score];
    }
    return best;
  }

  // Les deux motos sont au centre d'une case : chacune choisit la suivante.
  function choose() {
    const moving = riders.filter((r) => !r.doomed);
    for (const r of moving) {
      const own = r === riders[0] && !round.over;
      const side = own ? (r.queue.shift() ?? 0) : think(r, riders[r === riders[0] ? 1 : 0]);
      if (side) {
        r.corners.push([r.x, r.y]);
        r.turns += side;
      }
    }
    const goals = moving.map((r) => ahead(r));
    const clash = goals.length === 2 && goals[0][0] === goals[1][0] && goals[0][1] === goals[1][1];
    moving.forEach((r, i) => (r.doomed = clash || !free(...goals[i])));
    moving.forEach((r) => !r.doomed && enter(r));
  }

  function update(dt) {
    round.time += dt;
    if (!round.over) round.speed = Math.min(14, 9 + round.time * 0.16);
    round.part += dt * round.speed;
    if (round.part >= HIT) {
      const lost = riders.filter((r) => r.doomed && !r.stuck);
      lost.forEach((r) => (r.stuck = true));
      if (lost.length && !round.over) {
        round.over = true;
        round.winner = lost.length === 2 ? -1 : riders.findIndex((r) => !r.doomed);
        lost.forEach((r) => (r.dead = true));
      }
    }
    while (round.part >= 1) {
      round.part -= 1;
      for (const r of riders) {
        if (r.doomed) continue;
        [r.x, r.y] = r.next;
        r.length += 1;
      }
      choose();
    }
  }

  choose();
  return round;
}

// Position exacte d'une moto, en cases, entre deux centres.
export function spot(round, r) {
  const [dx, dy] = DIRS[((r.turns % 4) + 4) % 4];
  const f = r.stuck ? HIT : round.part;
  return [r.x + dx * f, r.y + dy * f, r.length + f];
}
