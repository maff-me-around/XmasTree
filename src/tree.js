import { CONFIG, bounds, STEP } from './config.js';
import { Ornament } from './ornament.js';

// ─────────────────────────────────────────────────────────────
//  Albero = spina dorsale di particelle (Verlet) + immagine unica
//  mappata lungo la spina con una rimappatura UV continua.
//
//  Ogni particella ha una coordinata "v" (0 = punta, 1 = fondo tronco).
//  - mentre disegni, v viene ricalcolata a ogni nuovo punto
//  - al rilascio v viene congelata (la texture resta "attaccata" alla gomma)
// ─────────────────────────────────────────────────────────────

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Peso dello stretch lungo la chioma: ~0 vicino alla punta e alla base, 1 al centro.
function stretchWeight(x) {
  const p = CONFIG.stretchProfile;
  return smoothstep(p.tipEnd, p.rampIn, x) * (1 - smoothstep(p.rampOut, p.baseStart, x));
}

const LUT_N = 96;
let weightIntegral = null;

// LUT cumulativa: lut[j] = frazione di lunghezza sullo schermo occupata
// dalla porzione di immagine [0, j/N]. Continua e senza scalini → nessuna cucitura.
function buildLUT(ratio) {
  if (weightIntegral === null) {
    let s = 0;
    for (let j = 0; j < 1000; j++) s += stretchWeight((j + 0.5) / 1000);
    weightIntegral = s / 1000;
  }
  let a = (ratio - 1) / weightIntegral;
  a = Math.max(a, CONFIG.minCompression - 1);
  const lut = new Float32Array(LUT_N + 1);
  for (let j = 1; j <= LUT_N; j++) lut[j] = lut[j - 1] + 1 + a * stretchWeight((j - 0.5) / LUT_N);
  const tot = lut[LUT_N];
  for (let j = 1; j <= LUT_N; j++) lut[j] /= tot;
  return lut;
}

function turnAngle(a, b, c) {
  const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
}

function rotateAround(p, cx, cy, ang) {
  const s = Math.sin(ang), c = Math.cos(ang);
  const dx = p.x - cx, dy = p.y - cy;
  p.x = cx + dx * c - dy * s;
  p.y = cy + dx * s + dy * c;
}

// rigidità a flessione: riporta l'angolo del giunto b verso quello di riposo.
// La correzione conserva il baricentro dei tre punti (niente energia "inventata").
function bendAngle(a, b, c, rest, k) {
  let diff = turnAngle(a, b, c) - rest;
  if (diff > Math.PI) diff -= 2 * Math.PI;
  else if (diff < -Math.PI) diff += 2 * Math.PI;
  let d = diff * k;
  if (d > 0.08) d = 0.08; else if (d < -0.08) d = -0.08;
  const ax = a.x, ay = a.y, cx = c.x, cy = c.y;
  rotateAround(a, b.x, b.y, d * 0.5);
  rotateAround(c, b.x, b.y, -d * 0.5);
  let dax = a.x - ax, day = a.y - ay, dcx = c.x - cx, dcy = c.y - cy;
  if (a.pinned) { a.x = ax; a.y = ay; dax = day = 0; }
  if (c.pinned) { c.x = cx; c.y = cy; dcx = dcy = 0; }
  if (!b.pinned) { b.x -= dax + dcx; b.y -= day + dcy; }
}

function satisfy(a, b, rest, k) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const wa = a.pinned ? 0 : 1, wb = b.pinned ? 0 : 1;
  const sum = wa + wb;
  if (!sum) return;
  const diff = ((d - rest) / d) * k;
  const ox = dx * diff, oy = dy * diff;
  a.x += (ox * wa) / sum; a.y += (oy * wa) / sum;
  b.x -= (ox * wb) / sum; b.y -= (oy * wb) / sum;
}

const tmp = { x: 0, y: 0 };

// Lucine: fili che attraversano la chioma in diagonale (in coordinate texture,
// quindi si curvano e si stirano con l'albero) con lampadine a intervalli.
// Nascono uno alla volta mentre disegni, come le palline.
function makeStrand(V, vc, tilt, time) {
  const L = CONFIG.lights;
  const se = V.starEnd || 0, ts = V.trunkStart;
  const sag = L.sag * (0.7 + Math.random() * 0.6);
  const vAt = (u) => vc + tilt * (u - 0.5) + sag * Math.sin(Math.PI * u);
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, v = vAt(u);
    pts.push({ u, v, on: v > se && v < ts && V.alphaAt(u, v) > 160 });
  }
  const bulbs = [];
  let last = -1;
  for (let u = Math.random() * L.spacing; u < 1; u += L.spacing * (0.8 + Math.random() * 0.4)) {
    const v = vAt(u);
    if (v > se && v < ts && V.alphaAt(u, v) > 190) {
      let c = Math.floor(Math.random() * L.colors.length);
      if (c === last) c = (c + 1) % L.colors.length; // vicine sempre di colore diverso
      last = c;
      bulbs.push({ u, v, color: L.colors[c], phase: Math.random() * Math.PI * 2, speed: L.twinkleSpeed * (0.6 + Math.random() * 0.8) });
    }
  }
  return { vc, pts, bulbs, born: time };
}

// sacchetto di colori: palline vicine sempre diverse, tutta la palette prima di ripetere
function colorBag(n) {
  let bag = [], last = -1;
  return () => {
    if (!bag.length) {
      bag = [...Array(n).keys()].sort(() => Math.random() - 0.5);
      if (bag[0] === last && n > 1) bag.push(bag.shift());
    }
    return (last = bag.shift());
  };
}

export class Tree {
  constructor(variant, x, y) {
    this.variant = variant;
    this.pts = [this._particle(x, y)];
    this.nx = new Float32Array(16);
    this.ny = new Float32Array(16);
    this.drawing = true;
    this.halfW = CONFIG.minWidth / 2;
    this.length = 0;
    this.segments = [];
    this.bends = [];
    this.longBends = [];
    this.ornaments = [];
    this.alpha = 1;
    this.dying = false;
    this.dead = false;
    this.trunkT = 1;
    this.retracting = false;
    this.ornScale = 1;
    this.starArc = 0;
    this.starSprite = 0;
    this.lights = [];
    this.lightTilt = (Math.random() < 0.5 ? -1 : 1) * CONFIG.lights.tilt;
    this.time = 0;
    this.nextColor = colorBag(CONFIG.ornamentColors.length);
    // ogni albero ha la sua stella: forma/colore, grandezza e inclinazione un po' diversi
    this.starVariant = Math.floor(Math.random() * 1e6);
    this.starJitter = 1 + (Math.random() * 2 - 1) * CONFIG.starSizeJitter;
    this.starRot = (Math.random() * 2 - 1) * CONFIG.starTilt;
  }

  _particle(x, y) {
    return { x, y, px: x, py: y, v: 0, pinned: true };
  }

  // ── Disegno ────────────────────────────────────────────────
  // ricampiona la traccia a distanza fissa
  extendTo(x, y) {
    if (!this.drawing) return;
    const S = CONFIG.spacing;
    let last = this.pts[this.pts.length - 1];
    let dx = x - last.x, dy = y - last.y, d = Math.hypot(dx, dy);
    let added = false;
    while (d >= S && this.pts.length < CONFIG.maxPoints) {
      const nx = last.x + (dx / d) * S, ny = last.y + (dy / d) * S;
      last = this._particle(nx, ny);
      this.pts.push(last);
      dx = x - nx; dy = y - ny; d = Math.hypot(dx, dy);
      added = true;
    }
    if (added) this.layout();
  }

  // calcola larghezza e coordinate v (rimappatura continua) della chioma
  layout() {
    const P = this.pts, n = P.length, V = this.variant, C = CONFIG;
    if (n < 2) return;
    const s = this._arc();
    const L = s[n - 1];
    this.length = L;
    // larghezza che manterrebbe le proporzioni originali, entro min/max
    const W = clamp((L * V.aspect) / V.trunkStart, C.minWidth, C.maxWidth);
    this.halfW = W / 2;
    this._mapSpine(s, 0, L, W, false, null);
    this.computeFrame(); // il disegno può avvenire prima del prossimo passo fisico
  }

  _arc() {
    const P = this.pts, n = P.length;
    const s = this._s && this._s.length >= n ? this._s : (this._s = new Float32Array(n * 2));
    s[0] = 0;
    for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    return s;
  }

  // Distribuisce l'immagine lungo il tratto di spina [s0, s1]:
  //   stella (rigida, mai stirata) → chioma (rimappatura morbida) → tronco (proporzioni naturali)
  // starFixed = lunghezza della stella da mantenere (durante il riavvolgimento), altrimenti naturale.
  _mapSpine(s, s0, s1, W, withTrunk, starFixed) {
    const P = this.pts, n = P.length, V = this.variant;
    const ts = V.trunkStart, se = V.starEnd || 0;
    const k = W / V.width;
    const R = Math.max(0, s1 - s0);

    let starArc = 0, starSprite = 0;
    if (se > 0) {
      if (starFixed != null) { starSprite = starFixed; starArc = Math.min(starFixed, R); }
      else { starSprite = Math.min(se * V.height * k, R * 0.45); starArc = starSprite; }
    }
    let trunkLen = withTrunk ? (1 - ts) * V.height * k : 0;
    const rem = Math.max(0, R - starArc);
    if (trunkLen > rem * 0.5) trunkLen = rem * 0.5;
    const folLen = rem - trunkLen;
    const folNat = Math.max(1e-3, (ts - se) * V.height * k);
    const lut = buildLUT(Math.max(1e-3, folLen) / folNat);
    this.starArc = starArc;
    this.starSprite = starSprite;

    let j = 0;
    for (let i = 0; i < n; i++) {
      const si = s[i] - s0;
      let v;
      if (si < 0) v = -1 + si * 1e-4;                       // già riavvolto: nascosto
      else if (si > R) v = 1 + (si - R) * 1e-4;             // oltre il tronco: nascosto
      else if (si < starArc) v = se * (si / starArc);
      else if (si <= starArc + folLen || !withTrunk) {
        const f = folLen > 0 ? clamp((si - starArc) / folLen, 0, 1) : 1;
        while (j < LUT_N - 1 && lut[j + 1] < f) j++;
        const t = clamp((f - lut[j]) / (lut[j + 1] - lut[j] || 1), 0, 1);
        v = se + ((j + t) / LUT_N) * (ts - se);
      } else v = ts + (1 - ts) * Math.min(1, (si - starArc - folLen) / (trunkLen || 1));
      P[i].v = v;
    }
  }

  // ── Rilascio: tronco + fisica ──────────────────────────────
  release(tvx, tvy) {
    if (!this.drawing) return;
    const C = CONFIG, S = C.spacing, V = this.variant;

    // un semplice click crea comunque un alberello
    while (this.pts.length < 6) {
      const l = this.pts[this.pts.length - 1];
      this.pts.push(this._particle(l.x, l.y + S));
    }
    this.layout();
    this.drawing = false;

    const P = this.pts;
    const n = P.length;

    // tronco: stessa immagine, porzione [trunkStart, 1], alle proporzioni naturali
    const k = (this.halfW * 2) / V.width;
    const trunkLen = (1 - V.trunkStart) * V.height * k;
    const m = Math.max(2, Math.round(trunkLen / S));
    const a = P[Math.max(0, n - 5)], b = P[n - 1];
    let dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    for (let j = 1; j <= m; j++) {
      const p = this._particle(b.x + dx * j * 0.5, b.y + dy * j * 0.5);
      p.v = V.trunkStart + ((1 - V.trunkStart) * j) / m;
      P.push(p);
    }

    // vincoli
    const segRest = trunkLen / m;
    for (let i = 0; i < P.length - 1; i++) {
      const trunk = i >= n - 1;
      const rest = trunk ? segRest : Math.hypot(P[i + 1].x - P[i].x, P[i + 1].y - P[i].y);
      this.segments.push({ a: P[i], b: P[i + 1], rest: trunk ? 0.01 : rest, target: rest, trunk });
    }
    // vincoli lunghi: impediscono che la chioma si accartocci a terra
    for (let i = 0; i + 4 <= n - 1; i += 2) {
      const rest = Math.hypot(P[i + 4].x - P[i].x, P[i + 4].y - P[i].y);
      this.longBends.push({ a: P[i], b: P[i + 4], rest });
    }
    for (let i = 0; i < P.length - 2; i++) {
      const body = i + 2 <= n - 1;
      if (body) {
        const rest = Math.hypot(P[i + 2].x - P[i].x, P[i + 2].y - P[i].y);
        this.bends.push({ a: P[i], b: P[i + 2], rest, base: rest, grow: 0 });
      } else {
        // a cavallo del tronco: parte fissa + parte che cresce
        const base = i + 1 <= n - 1 ? this.segments[i].target : 0;
        const grow = (i + 1 <= n - 1 ? 1 : 2) * segRest;
        this.bends.push({ a: P[i], b: P[i + 2], rest: base, base, grow });
      }
    }

    // angoli di riposo di ogni giunto: la "memoria" della forma disegnata.
    // Il tronco nasce dritto, in continuità con la fine della chioma.
    this.restTurn = new Float32Array(P.length);
    for (let i = 1; i < P.length - 1; i++) {
      if (i >= n - 1) { this.restTurn[i] = 0; continue; }
      this.restTurn[i] = turnAngle(P[i - 1], P[i], P[i + 1]);
    }

    // forma di riposo per lo shape matching (tronco già alla lunghezza finale)
    this.rest = new Float32Array(P.length * 2);
    for (let i = 0; i < P.length; i++) {
      if (i < n) { this.rest[i * 2] = P[i].x; this.rest[i * 2 + 1] = P[i].y; }
      else {
        const j = i - (n - 1);
        this.rest[i * 2] = b.x + dx * segRest * j;
        this.rest[i * 2 + 1] = b.y + dy * segRest * j;
      }
    }
    this.clusters = [];
    const cs = Math.max(4, C.shapeCluster), stride = Math.max(2, Math.floor(cs / 2));
    for (let s0 = 0; s0 < P.length - 1; s0 += stride) {
      const s1 = Math.min(P.length, s0 + cs);
      if (s1 - s0 >= 3) this.clusters.push([s0, s1, C.shapeStiffness]);
      if (s1 === P.length) break;
    }
    this.clusters.push([0, P.length, C.shapeGlobal]);
    this.shapeCount = new Float32Array(P.length);
    for (const [s0, s1] of this.clusters) for (let i = s0; i < s1; i++) this.shapeCount[i]++;

    // lancio: la velocità del mouse pesa di più verso la fine della linea
    const N = P.length;
    for (let i = 0; i < N; i++) {
      const p = P[i];
      p.pinned = false;
      const w = Math.pow(i / (N - 1), 1.5) * C.throwFactor;
      p.px = p.x - tvx * w * STEP;
      p.py = p.y - tvy * w * STEP;
    }
    if (C.hangFromTip) { P[0].pinned = true; P[0].px = P[0].x; P[0].py = P[0].y; }
    this.trunkT = 0;

    // per il riavvolgimento
    this.life = 0;
    this.W0 = this.halfW * 2;
    this.star0 = this.starSprite;
    this.starSize0 = this.W0 * CONFIG.starSize;
  }

  // ── Riavvolgimento: dal tronco verso la punta, lungo il tracciato ──
  _startRetract() {
    const C = CONFIG, V = this.variant;
    const s = this._arc();
    const L = s[this.pts.length - 1];
    this.retracting = true;
    this.retractT = 0;
    this.retractDur = clamp(L / C.retractSpeed, C.retractMin, C.retractMax);
    // sotto questa lunghezza l'albero torna alle sue proporzioni e si rimpicciolisce
    this.Rfit = Math.min(L, this.W0 / V.aspect);
    this.popT = 0;
  }

  _retractStep() {
    const C = CONFIG, n = this.pts.length;
    const s = this._arc();
    const L = s[n - 1];
    this.retractT += STEP;
    const x = Math.min(1, this.retractT / this.retractDur);
    const f = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; // ease in-out
    const R = (1 - f) * L;
    const W = this.W0 * Math.min(1, R / Math.max(1, this.Rfit));
    this.halfW = Math.max(0.25, W / 2);
    this.ornScale = this.W0 > 0 ? W / this.W0 : 1;
    // l'albero si richiude dal tronco verso la punta (dove ha iniziato il disegno)
    this._mapSpine(s, 0, R, W, true, this.star0);
    if (x >= 1) {
      this.popT += STEP;
      if (this.popT >= C.starPopTime) this.dead = true;
    }
  }

  // stella disegnata dal codice (quando l'immagine non ne ha una): lato del quadrato in px
  get starBase() {
    return (this.drawing ? this.halfW * 2 * CONFIG.starSize : this.starSize0) * this.starJitter;
  }

  // scala della stella: "pop" finale
  get starScale() {
    if (!this.retracting || !this.popT) return 1;
    const p = Math.min(1, this.popT / CONFIG.starPopTime);
    return (1 + 0.6 * Math.sin(p * Math.PI * 0.75)) * (1 - p * p);
  }

  // ── Passo di simulazione ───────────────────────────────────
  step() {
    if (this.dying) {
      this.alpha -= STEP / CONFIG.fadeTime;
      if (this.alpha <= 0) this.dead = true;
    }
    if (!this.drawing) {
      this._simulate();
      if (!this.retracting && CONFIG.lifeTime > 0 && (this.life += STEP) > CONFIG.lifeTime) this._startRetract();
      if (this.retracting) this._retractStep();
    }
    this.computeFrame();

    this.time += STEP;
    if (this.drawing) {
      const target = Math.min(CONFIG.ornamentMax, Math.floor(this.length / CONFIG.ornamentEvery));
      let guard = 3;
      while (this.ornaments.length < target && guard-- > 0) if (!this._spawnOrnament()) break;
      if (CONFIG.lights.enabled) {
        const lt = Math.floor(this.length / CONFIG.lights.strandEvery);
        let g2 = 2;
        while (this.lights.length < lt && g2-- > 0) if (!this._spawnStrand()) break;
      }
    }
    for (const o of this.ornaments) o.step(this);

    if (!CONFIG.floor && !this.drawing) {
      if (this.pts.every((p) => p.y > bounds.h + 600)) this.dead = true;
    }
  }

  // ingombro della chioma verso il pavimento e verso le pareti:
  // è la proiezione della larghezza visibile sulla verticale/orizzontale
  // (un albero sdraiato appoggia sui rami, uno in piedi sul tronco).
  _margins(i) {
    const w = this.variant.profAt(this.pts[i].v) * 2 * this.halfW * CONFIG.collisionPadding;
    return [Math.max(3, w * Math.abs(this.ny[i] || 0)), Math.max(3, w * Math.abs(this.nx[i] || 0))];
  }

  _simulate() {
    const C = CONFIG, P = this.pts, V = this.variant;
    const g = C.gravity * STEP * STEP;

    if (this.trunkT < 1) {
      this.trunkT = Math.min(1, this.trunkT + STEP / C.trunkGrowTime);
      const e = Math.max(0.01, 1 - Math.pow(1 - this.trunkT, 3));
      for (const s of this.segments) if (s.trunk) s.rest = s.target * e;
      for (const b of this.bends) if (b.grow) b.rest = b.base + b.grow * e;
    }

    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.pinned) continue;
      const damp = C.damping * (1 - C.dragByWidth * V.profAt(p.v) * 2);
      const vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + g;
      const [m, mw] = this._margins(i);
      if (C.floor && p.y > bounds.h - m) {
        p.y = bounds.h - m;
        p.py = p.y + vy * C.floorBounce;
        p.px = p.x - vx * C.floorFriction;
      }
      if (C.walls) {
        if (p.x < mw) { p.x = mw; p.px = p.x + vx * C.floorBounce; }
        else if (p.x > bounds.w - mw) { p.x = bounds.w - mw; p.px = p.x + vx * C.floorBounce; }
      }
    }

    for (let it = 0; it < C.iterations; it++) {
      if (it < C.shapeIterations) this._shapeMatch();
      // gomma: si allunga in modo elastico ma non si lascia comprimere
      for (const s of this.segments) {
        const d = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
        satisfy(s.a, s.b, s.rest, d < s.rest ? 1 : C.stiffness);
      }
      for (let i = 1; i < P.length - 1; i++) bendAngle(P[i - 1], P[i], P[i + 1], this.restTurn[i], C.angleStiffness);
      for (const b of this.bends) satisfy(b.a, b.b, b.rest, C.bendStiffness);
      for (const b of this.longBends) satisfy(b.a, b.b, b.rest, C.longBendStiffness);
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (p.pinned) continue;
        const [m, mw] = this._margins(i);
        if (C.floor && p.y > bounds.h - m) p.y = bounds.h - m;
        if (C.walls) p.x = clamp(p.x, mw, bounds.w - mw);
      }
    }
  }

  // Shape matching: ogni gruppo di punti viene attirato verso la propria forma
  // di riposo, ruotata e traslata nel modo che meglio si adatta alla posizione attuale.
  _shapeMatch() {
    const P = this.pts, R = this.rest;
    const gx = this._gx || (this._gx = new Float32Array(P.length));
    const gy = this._gy || (this._gy = new Float32Array(P.length));
    gx.fill(0); gy.fill(0);
    for (const [s0, s1, k] of this.clusters) {
      if (k <= 0) continue;
      const m = s1 - s0;
      let cx = 0, cy = 0, rx = 0, ry = 0;
      for (let i = s0; i < s1; i++) { cx += P[i].x; cy += P[i].y; rx += R[i * 2]; ry += R[i * 2 + 1]; }
      cx /= m; cy /= m; rx /= m; ry /= m;
      let a00 = 0, a01 = 0, a10 = 0, a11 = 0;
      for (let i = s0; i < s1; i++) {
        const px = P[i].x - cx, py = P[i].y - cy, qx = R[i * 2] - rx, qy = R[i * 2 + 1] - ry;
        a00 += px * qx; a01 += px * qy; a10 += py * qx; a11 += py * qy;
      }
      const th = Math.atan2(a10 - a01, a00 + a11);
      const cs = Math.cos(th), sn = Math.sin(th);
      for (let i = s0; i < s1; i++) {
        const qx = R[i * 2] - rx, qy = R[i * 2 + 1] - ry;
        gx[i] += (cx + cs * qx - sn * qy - P[i].x) * k;
        gy[i] += (cy + sn * qx + cs * qy - P[i].y) * k;
      }
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.pinned || !this.shapeCount[i]) continue;
      p.x += gx[i] / this.shapeCount[i];
      p.y += gy[i] / this.shapeCount[i];
    }
  }

  // normali smussate lungo la spina + posizioni smussate per il disegno
  // (filtra le micro-oscillazioni a zig-zag della catena fisica)
  computeFrame() {
    const P = this.pts, n = P.length;
    if (this.nx.length < n) {
      this.nx = new Float32Array(n * 2); this.ny = new Float32Array(n * 2);
      this.sx = new Float32Array(n * 2); this.sy = new Float32Array(n * 2);
    }
    if (!this.sx) { this.sx = new Float32Array(this.nx.length); this.sy = new Float32Array(this.nx.length); }
    const m = this.drawing ? 0 : 2;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, wsum = 0;
      for (let j = -m; j <= m; j++) {
        const q = P[Math.min(n - 1, Math.max(0, i + j))];
        const w = m + 1 - Math.abs(j);
        x += q.x * w; y += q.y * w; wsum += w;
      }
      // gli estremi restano dove sono
      const keep = Math.min(i, n - 1 - i) < m ? 1 : 0;
      this.sx[i] = keep ? P[i].x : x / wsum;
      this.sy[i] = keep ? P[i].y : y / wsum;
    }
    if (n < 2) return;
    const k = clamp(Math.round((this.halfW * CONFIG.normalSmoothing) / CONFIG.spacing), 1, 10);
    for (let i = 0; i < n; i++) {
      const ia = Math.max(0, i - k), ib = Math.min(n - 1, i + k);
      let tx = this.sx[ib] - this.sx[ia], ty = this.sy[ib] - this.sy[ia];
      const d = Math.hypot(tx, ty) || 1;
      tx /= d; ty /= d;
      this.nx[i] = -ty; this.ny[i] = tx;
    }
  }

  // posizione sullo schermo di un punto (u, v) della texture
  sample(u, v, out) {
    const P = this.pts, n = P.length;
    if (n < 2 || !this.sx) { out.x = P[0].x; out.y = P[0].y; return out; }
    let lo = 0, hi = n - 1, t;
    if (v <= P[0].v) { hi = 1; t = 0; }
    else if (v >= P[n - 1].v) { lo = n - 2; hi = n - 1; t = 1; }
    else {
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (P[mid].v <= v) lo = mid; else hi = mid; }
      t = (v - P[lo].v) / (P[hi].v - P[lo].v || 1);
    }
    const x = this.sx[lo] + (this.sx[hi] - this.sx[lo]) * t, y = this.sy[lo] + (this.sy[hi] - this.sy[lo]) * t;
    const nx = this.nx[lo] + (this.nx[hi] - this.nx[lo]) * t;
    const ny = this.ny[lo] + (this.ny[hi] - this.ny[lo]) * t;
    const off = (u - 0.5) * 2 * this.halfW;
    out.x = x + nx * off;
    out.y = y + ny * off;
    return out;
  }

  _spawnStrand() {
    const V = this.variant, se = V.starEnd || 0, ts = V.trunkStart;
    const minSep = CONFIG.lights.strandEvery * 0.8; // distanza minima tra i fili, in px sullo schermo
    const q = { x: 0, y: 0 }, r = { x: 0, y: 0 };
    for (let a = 0; a < 24; a++) {
      const vc = se + (ts - se) * (0.06 + Math.random() * 0.9);
      this.sample(0.5, vc, q);
      let ok = true;
      for (const l of this.lights) {
        this.sample(0.5, l.vc, r);
        if (Math.hypot(r.x - q.x, r.y - q.y) < minSep) { ok = false; break; }
      }
      if (ok) {
        this.lights.push(makeStrand(V, vc, this.lightTilt * (0.7 + Math.random() * 0.6), this.time));
        return true;
      }
    }
    return false;
  }

  _spawnOrnament() {
    const V = this.variant, C = CONFIG;
    const [v0, v1] = C.ornamentVRange;
    const sizeScale = clamp((this.halfW * 2) / 180, 0.75, 1.3);
    for (let attempt = 0; attempt < 25; attempt++) {
      const se = V.starEnd || 0;
      const v = se + (v0 + Math.random() * (v1 - v0)) * (V.trunkStart - se);
      const u = Math.random();
      if (V.alphaAt(u, v) < 200) continue;
      // leggermente verso l'interno deve esserci ancora chioma (evita i punti volanti)
      if (V.alphaAt(0.5 + (u - 0.5) * 0.85, v) < 200) continue;
      const r = (C.ornamentRadius[0] + Math.random() * (C.ornamentRadius[1] - C.ornamentRadius[0])) * sizeScale;
      const p = this.sample(u, v, { x: 0, y: 0 });
      let ok = true;
      for (const o of this.ornaments) {
        this.sample(o.u, o.v, tmp);
        if (Math.hypot(tmp.x - p.x, tmp.y - p.y) < (r + o.r) * 1.7) { ok = false; break; }
      }
      if (!ok) continue;
      const len = C.stringLength[0] + Math.random() * (C.stringLength[1] - C.stringLength[0]);
      const color = this.nextColor();
      this.ornaments.push(new Ornament(u, v, r, len, color, p.x, p.y));
      return true;
    }
    return false;
  }
}
