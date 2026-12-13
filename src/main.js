import { CONFIG, bounds, STEP } from './config.js';
import { Renderer, Batch } from './renderer.js';
import { createClayTree, createClayStar, analyzeTreeImage, createOrnamentAtlas, normalFromAlpha } from './textures.js';
import { Tree } from './tree.js';

const canvas = document.getElementById('stage');
const toast = document.getElementById('toast');
const renderer = new Renderer(canvas);
const batch = new Batch();
const glowBatch = new Batch();
const starBatch = new Batch();

function resize() {
  bounds.w = window.innerWidth;
  bounds.h = window.innerHeight;
  renderer.resize(bounds.w, bounds.h, Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatioMax));
}
window.addEventListener('resize', resize);
resize();

// ── Varianti degli alberi ────────────────────────────────────
function makeVariant(source, normal, trunkStart, lit) {
  return {
    lit,
    tex: renderer.texture(source),
    ntex: renderer.texture(normal, false),
    width: source.width,
    height: source.height,
    aspect: source.width / source.height,
    trunkStart,
    ...analyzeTreeImage(source),
  };
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Impossibile caricare ' + src));
    img.src = src;
  });
}

const variants = [];
if (CONFIG.treeImages.length) {
  for (const item of CONFIG.treeImages) {
    const img = await loadImage(item.src);
    // foto/render già illuminati: niente riluce, a meno che non ci sia una normal map
    const lit = item.lit ?? !!item.normal;
    const nrm = item.normal ? await loadImage(item.normal) : lit ? normalFromAlpha(img) : flatNormal();
    variants.push(makeVariant(img, nrm, item.trunkStart ?? 0.86, lit));
  }
} else {
  for (let i = 0; i < CONFIG.proceduralVariants; i++) {
    const t = createClayTree(i + 1);
    variants.push(makeVariant(t.albedo, t.normal, t.trunkStart, true));
  }
}

function flatNormal() {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d');
  x.fillStyle = 'rgb(128,128,255)';
  x.fillRect(0, 0, 1, 1);
  return c;
}

let lastVariant = -1;
function pickVariant() {
  let i = Math.floor(Math.random() * variants.length);
  if (variants.length > 1 && i === lastVariant) i = (i + 1) % variants.length;
  lastVariant = i;
  return variants[i];
}

// colori delle lucine: accetta "#rrggbb" o [r, g, b]
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
CONFIG.lightsColors = CONFIG.lightsColors.map((c) => (typeof c === 'string' ? hexRgb(c) : c));

// stelle in plastilina: per ogni colore (gialla, bianca) tre forme leggermente diverse
const starShapes = [
  { inner: 0.48, round: 0.05, puff: 0.16 },
  { inner: 0.43, round: 0.04, puff: 0.14 },
  { inner: 0.53, round: 0.06, puff: 0.18 },
];
const stars = CONFIG.starColors.map((cols) => starShapes.map((sh) => {
  const st = createClayStar(cols, sh);
  return { tex: renderer.texture(st.albedo), nrm: renderer.texture(st.normal, false) };
}));

const atlas = createOrnamentAtlas(CONFIG.ornamentColors);
const atlasTex = renderer.texture(atlas.albedo);
const atlasNrm = renderer.texture(atlas.normal, false);

// ── Stato e input ────────────────────────────────────────────
let trees = [];
let current = null;
let debug = false;
const mouse = { x: 0, y: 0 };
const brush = { x: 0, y: 0 };
let history = [];

const pos = (e) => {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

canvas.addEventListener('pointerdown', (e) => {
  if (current) return;
  canvas.setPointerCapture(e.pointerId);
  Object.assign(mouse, pos(e));
  Object.assign(brush, mouse);
  history = [{ x: mouse.x, y: mouse.y, t: performance.now() }];
  current = new Tree(pickVariant(), mouse.x, mouse.y);
  trees.push(current);
});

canvas.addEventListener('pointermove', (e) => {
  Object.assign(mouse, pos(e));
  if (!current) return;
  const now = performance.now();
  history.push({ x: mouse.x, y: mouse.y, t: now });
  while (history.length > 2 && now - history[0].t > 90) history.shift();
});

function endStroke() {
  if (!current) return;
  current.extendTo(mouse.x, mouse.y);
  let vx = 0, vy = 0;
  const now = performance.now();
  const first = history[0], last = history[history.length - 1];
  const dt = (last.t - first.t) / 1000;
  if (history.length > 1 && dt > 0.005 && now - last.t < 80) {
    vx = (last.x - first.x) / dt;
    vy = (last.y - first.y) / dt;
    const sp = Math.hypot(vx, vy), max = 3000;
    if (sp > max) { vx *= max / sp; vy *= max / sp; }
  }
  current.release(vx, vy);
  current = null;

  const alive = trees.filter((t) => !t.dying);
  for (let i = 0; i < alive.length - CONFIG.maxTrees; i++) alive[i].dying = true;
}
canvas.addEventListener('pointerup', endStroke);
canvas.addEventListener('pointercancel', endStroke);

let toastTimer = 0;
function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'c') { trees = []; current = null; showToast('Pulito'); }
  if (k === 'd') { debug = !debug; showToast(debug ? 'Debug ON' : 'Debug OFF'); }
  if (k === 'g') { CONFIG.hangFromTip = !CONFIG.hangFromTip; showToast(CONFIG.hangFromTip ? 'Appesi alla punta' : 'Caduta libera'); }
  if (k === 'f') { CONFIG.floor = !CONFIG.floor; showToast(CONFIG.floor ? 'Pavimento ON' : 'Pavimento OFF'); }
});

// ── Rendering ────────────────────────────────────────────────
const anchorTmp = { x: 0, y: 0 };

// Anti-ripiegamento: sul lato interno di una curva il bordo della mesh
// non può allontanarsi dalla spina più del raggio di curvatura,
// altrimenti i triangoli si capovolgono e la texture si "spalma".
let limBuf = { limL: new Float32Array(64), limR: new Float32Array(64) };
function foldLimits(t) {
  const P = t.pts, n = P.length;
  if (limBuf.limL.length < n) limBuf = { limL: new Float32Array(n * 2), limR: new Float32Array(n * 2) };
  const { limL, limR } = limBuf;
  limL.fill(1e9, 0, n); limR.fill(1e9, 0, n);
  const safety = CONFIG.foldSafety;
  for (let i = 0; i < n - 1; i++) {
    let tx = t.sx[i + 1] - t.sx[i], ty = t.sy[i + 1] - t.sy[i];
    const ds = Math.hypot(tx, ty) || 1e-6;
    tx /= ds; ty /= ds;
    const c = (t.nx[i + 1] - t.nx[i]) * tx + (t.ny[i + 1] - t.ny[i]) * ty;
    if (Math.abs(c) < 1e-6) continue;
    const lim = (safety * ds) / Math.abs(c);
    if (c > 0) { limL[i] = Math.min(limL[i], lim); limL[i + 1] = Math.min(limL[i + 1], lim); } // lato -n interno
    else { limR[i] = Math.min(limR[i], lim); limR[i + 1] = Math.min(limR[i + 1], lim); }     // lato +n interno
  }
  // ammorbidisce il limite lungo la spina (niente scalini sul bordo)
  const slope = CONFIG.spacing * 0.8;
  for (const L of [limL, limR]) {
    for (let i = 1; i < n; i++) L[i] = Math.min(L[i], L[i - 1] + slope);
    for (let i = n - 2; i >= 0; i--) L[i] = Math.min(L[i], L[i + 1] + slope);
  }
  return limBuf;
}

function drawTree(t) {
  const P = t.pts, n = P.length;
  if (n < 2) return;
  const V = t.variant, H = t.halfW, a = t.alpha;

  // mesh: un nastro di triangoli che segue la spina, stretto sulla silhouette.
  // Per ogni punto passiamo anche gli assi locali (u → normale, v → tangente / stretch)
  batch.reset();
  const k = (2 * H) / V.width;
  const { limL, limR } = foldLimits(t);
  // campioni visibili della spina: durante il riavvolgimento i punti oltre il tronco
  // (v > 1) sono nascosti, e la mesh chiude esattamente a v = 1
  const stretchAt = (i) => {
    const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1);
    const ds = Math.hypot(t.sx[ib] - t.sx[ia], t.sy[ib] - t.sy[ia]);
    const dv = (Math.min(1, P[ib].v) - Math.min(1, P[ia].v)) * V.height * k;
    return dv > 1e-4 ? Math.min(6, Math.max(0.25, ds / dv)) : 1;
  };
  const samples = [];
  for (let i = 0; i < n; i++) {
    if (P[i].v > 1) {
      if (i > 0) {
        const a0 = i - 1, f = (1 - P[a0].v) / (P[i].v - P[a0].v || 1);
        const L = (x, y) => x + (y - x) * f;
        samples.push({ x: L(t.sx[a0], t.sx[i]), y: L(t.sy[a0], t.sy[i]), nx: t.nx[a0], ny: t.ny[a0], v: 1, limL: limL[a0], limR: limR[a0], st: stretchAt(a0) });
      }
      break;
    }
    samples.push({ x: t.sx[i], y: t.sy[i], nx: t.nx[i], ny: t.ny[i], v: P[i].v, limL: limL[i], limR: limR[i], st: stretchAt(i) });
  }

  let pl = null;
  for (const q of samples) {
    const w = V.profAt(q.v);
    const off = w * 2 * H;
    const oL = Math.min(off, q.limL), oR = Math.min(off, q.limR);
    const nx = q.nx, ny = q.ny;
    const ax = [nx, ny, ny / q.st, -nx / q.st];
    const cur = [q.x - nx * oL, q.y - ny * oL, 0.5 - w, q.x + nx * oR, q.y + ny * oR, 0.5 + w, q.v, ax];
    if (pl) {
      const A = pl[7], B = cur[7];
      batch.vert(pl[0], pl[1], pl[2], pl[6], 1, 1, 1, a, A[0], A[1], A[2], A[3]);
      batch.vert(pl[3], pl[4], pl[5], pl[6], 1, 1, 1, a, A[0], A[1], A[2], A[3]);
      batch.vert(cur[0], cur[1], cur[2], cur[6], 1, 1, 1, a, B[0], B[1], B[2], B[3]);
      batch.vert(pl[3], pl[4], pl[5], pl[6], 1, 1, 1, a, A[0], A[1], A[2], A[3]);
      batch.vert(cur[3], cur[4], cur[5], cur[6], 1, 1, 1, a, B[0], B[1], B[2], B[3]);
      batch.vert(cur[0], cur[1], cur[2], cur[6], 1, 1, 1, a, B[0], B[1], B[2], B[3]);
    }
    pl = cur;
  }
  // la stella va sotto il resto del suo albero: se ci ripassi sopra disegnando, la copri
  if (CONFIG.starSize > 0 && samples.length) drawStar(t, samples);
  renderer.draw(V.tex, V.ntex, batch, { lit: V.lit });

  batch.reset();
  glowBatch.reset();
  drawLights(t, a);

  // palline appese a un filo, con cappuccio
  const [sr, sg, sb] = CONFIG.stringColor;
  for (const o of t.ornaments) {
    const anc = t.sample(o.u, o.v, anchorTmp);
    const r = o.r * o.scale * t.ornScale;
    if (r < 0.3) continue;
    let dx = anc.x - o.x, dy = anc.y - o.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const capH = r * CONFIG.capSize;
    const c0x = o.x + dx * r * 0.82, c0y = o.y + dy * r * 0.82;
    const topX = c0x + dx * capH, topY = c0y + dy * capH;
    batch.line(anc.x, anc.y, topX, topY, CONFIG.stringWidth, atlas.tube, sr, sg, sb, a);
    const q = (r * 32) / 28;
    batch.quad(o.x - q, o.y - q, o.x + q, o.y - q, o.x - q, o.y + q, o.x + q, o.y + q, atlas.balls[o.color], 1, 1, 1, a);
    if (capH > 0) {
      const [cr, cg, cb] = CONFIG.capColor;
      batch.line(c0x, c0y, topX, topY, r * 0.55, atlas.tube, cr, cg, cb, a);
    }
  }
  if (debug) drawDebug(t);
  renderer.draw(atlasTex, atlasNrm, batch, { lit: true, spec: CONFIG.ornamentSpec });
  renderer.draw(atlasTex, atlasNrm, glowBatch, { lit: false });
}

// lucine: filo scuro (illuminato) + lampadine con alone additivo,
// distribuite a passo fisso lungo il filo
function drawLights(t, a) {
  const C = CONFIG;
  const [wr, wg, wb] = C.lightsWireColor;
  const time = performance.now() / 1000;
  const cols = C.lightsColors;
  const sc = t.ornScale; // si rimpiccioliscono con l'albero durante il riavvolgimento
  if (sc < 0.02) return;
  for (const s of t.lights) {
    const P = s.p, n = P.length, al = a * s.grow;
    for (let i = 1; i < n; i++) batch.line(P[i - 1].x, P[i - 1].y, P[i].x, P[i].y, C.lightsWireWidth, atlas.tube, wr, wg, wb, al);
    // lampadine a distanza fissa lungo il filo
    let next = C.lightsSpacing * 0.5, acc = 0, j = 0;
    for (let i = 1; i < n; i++) {
      const ax = P[i - 1].x, ay = P[i - 1].y;
      const seg = Math.hypot(P[i].x - ax, P[i].y - ay);
      while (seg > 0 && next <= acc + seg) {
        const f = (next - acc) / seg;
        const x = ax + (P[i].x - ax) * f, y = ay + (P[i].y - ay) * f;
        // colore che cambia: passa rapidamente da un colore della lista al successivo
        const k = j % 64;
        const ct = time * C.lightsColorRate * s.rate[k] + s.color[k];
        const ci = Math.floor(ct), cf = ct - ci;
        const ca = cols[ci % cols.length], cb = cols[(ci + 1) % cols.length];
        const m = Math.min(1, Math.max(0, (cf - 0.75) / 0.25)); // tiene il colore, poi sfuma veloce
        const r = ca[0] + (cb[0] - ca[0]) * m, g = ca[1] + (cb[1] - ca[1]) * m, b = ca[2] + (cb[2] - ca[2]) * m;
        // lampo morbido: per lo più acceso, a tratti si abbassa (ognuna col suo ritmo)
        const wave = 0.5 + 0.5 * Math.sin(time * s.speed[j % 64] + s.phase[j % 64]);
        const tw = 1 - C.lightsTwinkle * (1 - wave * wave);
        glowBatch.glow(x, y, C.lightsGlow * sc, atlas.glow, r, g, b, al * C.lightsGlowStrength * tw, true);
        glowBatch.glow(x, y, C.lightsBulb * 2 * sc, atlas.glow, r, g, b, al * tw, true);
        glowBatch.glow(x, y, C.lightsBulb * sc, atlas.glow, r * (0.45 + 0.55 * tw), g * (0.45 + 0.55 * tw), b * (0.45 + 0.55 * tw), al);
        glowBatch.glow(x, y, C.lightsBulb * 0.7 * sc, atlas.glow, 1, 1, 1, al * tw * tw, true);
        next += C.lightsSpacing * Math.max(0.3, sc);
        j++;
      }
      acc += seg;
    }
  }
}

// Stella in plastilina sulla punta: rigida, orientata lungo l'inizio della linea.
// Il centro resta fisso: il "pop" finale la scala attorno al suo centro.
function drawStar(t, samples) {
  const base = t.starBase;
  const size = base * t.starScale;
  if (size < 0.5) return;
  const A = samples[0];
  const B = samples[Math.min(samples.length - 1, 3)];
  let tx = B.x - A.x, ty = B.y - A.y;
  let l = Math.hypot(tx, ty);
  if (l < 1) { tx = A.ny; ty = -A.nx; l = 1; }
  tx /= l; ty /= l;                       // direzione verso l'interno dell'albero
  const off = base * (0.5 - CONFIG.starOverlap);
  const cx = A.x - tx * off, cy = A.y - ty * off;
  const c = Math.cos(t.starRot), sn = Math.sin(t.starRot);
  const vx = tx * c - ty * sn, vy = tx * sn + ty * c;   // asse "giù" della stella
  const ux = -vy, uy = vx;                              // asse "destra"
  const h = size / 2;
  const topx = cx - vx * h, topy = cy - vy * h, botx = cx + vx * h, boty = cy + vy * h;
  starBatch.reset();
  starBatch.quad(
    topx - ux * h, topy - uy * h, topx + ux * h, topy + uy * h,
    botx - ux * h, boty - uy * h, botx + ux * h, boty + uy * h,
    [0, 0, 1, 1], 1, 1, 1, t.alpha, [ux, uy, vx, vy],
  );
  const set = stars[t.starColor % stars.length];
  const st = set[t.starShape % set.length];
  renderer.draw(st.tex, st.nrm, starBatch, { lit: true, spec: [30, 0.35] });
}

function drawDebug(t) {
  const P = t.pts, w = atlas.white;
  for (let i = 0; i < P.length - 1; i++) {
    const trunk = P[i].v >= t.variant.trunkStart;
    batch.line(P[i].x, P[i].y, P[i + 1].x, P[i + 1].y, 1.5, w, trunk ? 1 : 0.2, trunk ? 0.5 : 0.9, 1, 0.9);
  }
  for (let i = 0; i < P.length; i += 2) {
    const off = t.variant.profAt(P[i].v) * 2 * t.halfW;
    batch.line(P[i].x - t.nx[i] * off, P[i].y - t.ny[i] * off, P[i].x + t.nx[i] * off, P[i].y + t.ny[i] * off, 1, w, 1, 1, 0.3, 0.35);
  }
}

// ── Loop ─────────────────────────────────────────────────────
let lastTime = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (current) {
    const f = 1 - Math.pow(CONFIG.smoothing, dt * 60);
    brush.x += (mouse.x - brush.x) * f;
    brush.y += (mouse.y - brush.y) * f;
    current.extendTo(brush.x, brush.y);
  }

  acc += dt;
  let steps = 0;
  while (acc >= STEP && steps < 8) {
    for (const t of trees) t.step();
    acc -= STEP;
    steps++;
  }
  if (steps === 8) acc = 0;
  trees = trees.filter((t) => !t.dead);

  renderer.clear();
  for (const t of trees) drawTree(t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// accesso da console per sperimentare: window.app.CONFIG.stiffness = 0.3
window.app = { CONFIG, variants, get trees() { return trees; } };
