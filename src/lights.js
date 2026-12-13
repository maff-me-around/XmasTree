import { CONFIG, bounds, STEP } from './config.js';

// Fili di lucine: catene di particelle (Verlet) agganciate a due punti della chioma,
// uno su un bordo e uno sul bordo opposto, più in basso. Gli estremi seguono l'albero
// (coordinate texture u, v); il resto pende per gravità e dondola quando l'albero si muove.
// Mentre disegni i fili vengono aggiunti e ridistribuiti scivolando lungo la chioma.
const N = 22; // particelle per filo

export class LightString {
  constructor(tree, target) {
    this.target = target;
    this.cur = target.slice();
    this.age = 0;
    this.rest = 1;
    const a = tree.sample(target[0], target[1], { x: 0, y: 0 });
    const b = tree.sample(target[2], target[3], { x: 0, y: 0 });
    this.p = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      this.p.push({ x, y, px: x, py: y });
    }
    // ogni lampadina ha colore, ritmo e fase propri → brillano in momenti diversi
    this.phase = Array.from({ length: 64 }, () => Math.random() * Math.PI * 2);
    const [s0, s1] = CONFIG.lightsTwinkleSpeed;
    this.speed = Array.from({ length: 64 }, () => s0 + Math.random() * (s1 - s0));
    this.rate = Array.from({ length: 64 }, () => 0.7 + Math.random() * 0.6);
    this.color = Array.from({ length: 64 }, () => Math.floor(Math.random() * CONFIG.lightsColors.length));
  }

  step(tree) {
    this.age += STEP;
    const C = CONFIG, P = this.p;
    // gli ancoraggi scivolano verso la posizione assegnata
    const f = 1 - Math.exp(-STEP * C.lightsSlide);
    for (let k = 0; k < 4; k++) this.cur[k] += (this.target[k] - this.cur[k]) * f;
    const A = tree.sample(this.cur[0], this.cur[1], tmpA);
    const B = tree.sample(this.cur[2], this.cur[3], tmpB);
    // mentre disegni il filo si allunga insieme all'albero; dopo il rilascio resta fisso
    // mentre disegni (e mentre si riavvolge) il filo segue la lunghezza dell'albero
    if (tree.drawing || tree.retracting) this.rest = (Math.hypot(B.x - A.x, B.y - A.y) * C.lightsSlack) / (N - 1);

    const g = C.gravity * C.lightsGravity * STEP * STEP;
    for (let i = 1; i < N - 1; i++) {
      const p = P[i];
      let vx = (p.x - p.px) * C.lightsDamping, vy = (p.y - p.py) * C.lightsDamping;
      const sp = Math.hypot(vx, vy);
      if (sp > 40) { vx *= 40 / sp; vy *= 40 / sp; }
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + g;
    }
    const L = P[N - 1];
    P[0].px = P[0].x = A.x; P[0].py = P[0].y = A.y;
    L.px = L.x = B.x; L.py = L.y = B.y;

    // aderenza: ogni particella è attirata verso il punto corrispondente della chioma,
    // così il filo segue la struttura dell'albero anche quando è piegato o sdraiato
    if (C.lightsCling > 0) {
      for (let i = 1; i < N - 1; i++) {
        const t = i / (N - 1);
        const q = tree.sample(this.cur[0] + (this.cur[2] - this.cur[0]) * t, this.cur[1] + (this.cur[3] - this.cur[1]) * t, tmpQ);
        P[i].x += (q.x - P[i].x) * C.lightsCling;
        P[i].y += (q.y - P[i].y) * C.lightsCling;
      }
    }

    for (let it = 0; it < C.lightsIterations; it++) {
      for (let i = 0; i < N - 1; i++) {
        const a = P[i], b = P[i + 1];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d <= this.rest) continue; // filo: si tende, non si comprime
        const diff = (d - this.rest) / d;
        const wa = i === 0 ? 0 : 1, wb = i + 1 === N - 1 ? 0 : 1;
        const sum = wa + wb;
        if (!sum) continue;
        a.x += (dx * diff * wa) / sum; a.y += (dy * diff * wa) / sum;
        b.x -= (dx * diff * wb) / sum; b.y -= (dy * diff * wb) / sum;
      }
      for (let i = 1; i < N - 1; i++) {
        const p = P[i];
        if (C.floor && p.y > bounds.h - 2) p.y = bounds.h - 2;
        if (C.walls) p.x = Math.min(bounds.w - 1, Math.max(1, p.x));
      }
    }
  }

  get grow() { return Math.min(1, this.age / 0.3); }
}

const tmpA = { x: 0, y: 0 };
const tmpB = { x: 0, y: 0 };
const tmpQ = { x: 0, y: 0 };

// ancoraggi [ua, va, ub, vb] del filo i su count: tutti tra lightsVRange,
// quindi lontani dalla punta (stella) e sopra il tronco
function slot(tree, i, count) {
  const C = CONFIG, V = tree.variant, ts = V.trunkStart;
  const [r0, r1] = C.lightsVRange;
  const dropV = Math.min((r1 - r0) * ts * 0.8, ((tree.halfW * C.lightsDrop) / Math.max(1, tree.length)) * ts);
  const lo = r0 * ts + dropV / 2, hi = r1 * ts - dropV / 2;
  const vc = lo + ((i + 0.5) / count) * (hi - lo);
  const va = vc - dropV / 2, vb = vc + dropV / 2;
  let ua = 0.5 - V.profAt(va) * C.lightsEdge, ub = 0.5 + V.profAt(vb) * C.lightsEdge;
  if ((i % 2 === 0) !== tree.lightsFlip) { ua = 1 - ua; ub = 1 - ub; }
  return [ua, va, ub, vb];
}

// chiamata a ogni passo mentre si disegna: aggiunge fili e aggiorna gli ancoraggi
export function updateLights(tree) {
  const C = CONFIG, list = tree.lights;
  const count = Math.min(C.lightsMax, Math.floor(tree.length / C.lightsEvery));
  while (list.length > count) list.pop();
  for (let i = 0; i < count; i++) {
    const t = slot(tree, i, count);
    if (i < list.length) list[i].target = t;
    else list.push(new LightString(tree, t));
  }
}
