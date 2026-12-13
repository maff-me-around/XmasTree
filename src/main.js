import { CONFIG, bounds, STEP } from './config.js';
import { Renderer, Batch } from './renderer.js';
import { createClayTree, createClayStar, analyzeTreeImage, createOrnamentAtlas, normalFromAlpha } from './textures.js';
import { Tree } from './tree.js';

const canvas = document.getElementById('stage');
const hint = document.getElementById('hint');
const toast = document.getElementById('toast');
const renderer = new Renderer(canvas);
const batch = new Batch();
const glowBatch = new Batch();
const starBatch = new Batch();
let now = 0; // secondi, per lo scintillio delle lucine

function resize() {
  bounds.w = window.innerWidth;
  bounds.h = window.innerHeight;
  renderer.resize(bounds.w, bounds.h, Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatioMax));
}
window.addEventListener('resize', resize);
resize();

// ── Varianti degli alberi ────────────────────────────────────
function makeVariant(source, normal, trunkStart, lit, starEnd, name) {
  const info = analyzeTreeImage(source);
  // starEnd: 'auto' (default) = rilevata dall'immagine, un numero = forzata, 0 = nessuna stella rigida
  const se = typeof starEnd === 'number' ? starEnd : info.starEnd;
  console.info(`[alberi] ${name}: trunkStart ${trunkStart}, starEnd ${se.toFixed(3)}${typeof starEnd === 'number' ? '' : ' (auto)'}`);
  return {
    lit,
    tex: renderer.texture(source),
    ntex: renderer.texture(normal, false),
    width: source.width,
    height: source.height,
    aspect: source.width / source.height,
    trunkStart,
    ...info,
    starEnd: Math.min(se, trunkStart * 0.5),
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
    variants.push(makeVariant(img, nrm, item.trunkStart ?? 0.86, lit, item.starEnd, item.src));
  }
} else {
  for (let i = 0; i < CONFIG.proceduralVariants; i++) {
    const t = createClayTree(i + 1);
    variants.push(makeVariant(t.albedo, t.normal, t.trunkStart, true, 0, 'procedurale ' + (i + 1)));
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

const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
CONFIG.ornamentColors = CONFIG.ornamentColors || CONFIG.palette;
CONFIG.lights.colors = (CONFIG.lights.colors || CONFIG.palette).map((c) => (typeof c === 'string' ? hexRgb(c) : c));
const atlas = createOrnamentAtlas(CONFIG.ornamentColors);
const atlasTex = renderer.texture(atlas.albedo);
const atlasNrm = renderer.texture(atlas.normal, false);
// stelle in plastilina: varianti di colore e forma (punte, spessore, rotondità)
const starColors = CONFIG.starColors || CONFIG.palette;
const starShapes = [
  { points: 5, inner: 0.48, round: 0.05, puff: 0.16 },
  { points: 5, inner: 0.42, round: 0.04, puff: 0.14 },
  { points: 6, inner: 0.55, round: 0.05, puff: 0.17 },
  { points: 5, inner: 0.55, round: 0.07, puff: 0.19 },
  { points: 4, inner: 0.45, round: 0.05, puff: 0.15 },
  { points: 5, inner: 0.38, round: 0.035, puff: 0.13 },
  { points: 6, inner: 0.46, round: 0.04, puff: 0.15 },
  { points: 5, inner: 0.52, round: 0.06, puff: 0.18 },
];
const stars = [];
for (let i = 0; i < CONFIG.starVariants; i++) {
  const st = createClayStar(starColors[i % starColors.length], starShapes[(i * 3) % starShapes.length]);
  stars.push({ tex: renderer.texture(st.albedo), nrm: renderer.texture(st.normal, false) });
}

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
  hint.classList.add('hidden');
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
  const se = V.starEnd || 0;

  // campioni della spina visibile: si parte esattamente da v = starEnd
  // (la stella è disegnata a parte, rigida) o da v = 0 (punto di riavvolgimento)
  const vStart = se;
  let j0 = 0;
  while (j0 < n && P[j0].v < vStart) j0++;
  if (j0 >= n) j0 = n - 1; // resta solo la stella (fine del riavvolgimento)
  const samples = [];
  const stretchAt = (i) => {
    const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1);
    const ds = Math.hypot(t.sx[ib] - t.sx[ia], t.sy[ib] - t.sy[ia]);
    const dv = (P[ib].v - P[ia].v) * V.height * k;
    return dv > 1e-4 ? Math.min(6, Math.max(0.25, ds / dv)) : 1;
  };
  if (j0 > 0 && P[j0].v > vStart) {
    const a0 = j0 - 1, f = (vStart - P[a0].v) / (P[j0].v - P[a0].v || 1);
    const L = (x, y) => x + (y - x) * f;
    let nx = L(t.nx[a0], t.nx[j0]), ny = L(t.ny[a0], t.ny[j0]);
    const nl = Math.hypot(nx, ny) || 1;
    samples.push({ x: L(t.sx[a0], t.sx[j0]), y: L(t.sy[a0], t.sy[j0]), nx: nx / nl, ny: ny / nl, v: vStart,
      limL: L(limL[a0], limL[j0]), limR: L(limR[a0], limR[j0]), st: stretchAt(j0) });
  }
  for (let i = j0; i < n; i++) {
    if (P[i].v > 1) {
      // oltre il fondo del tronco (riavvolgimento): chiude esattamente a v = 1
      if (i > j0) {
        const a0 = i - 1, f = (1 - P[a0].v) / (P[i].v - P[a0].v || 1);
        const L = (x, y) => x + (y - x) * f;
        samples.push({ x: L(t.sx[a0], t.sx[i]), y: L(t.sy[a0], t.sy[i]), nx: t.nx[a0], ny: t.ny[a0], v: 1,
          limL: limL[a0], limR: limR[a0], st: stretchAt(a0) });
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
    const ax = [q.nx, q.ny, q.ny / q.st, -q.nx / q.st];
    const cur = [q.x - q.nx * oL, q.y - q.ny * oL, 0.5 - w, q.x + q.nx * oR, q.y + q.ny * oR, 0.5 + w, q.v, ax];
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

  // stella: un quad rigido con le proporzioni dell'immagine, appoggiato all'inizio della chioma
  // e orientato lungo il primo tratto della linea. Non si stira e non si curva.
  if (se > 0 && t.starSprite > 0.5 && samples.length) {
    const A = samples[0];
    // punto di partenza visibile (v = 0): dà la direzione della stella
    let sx = A.x, sy = A.y;
    for (let i = 0; i < n; i++) {
      if (P[i].v >= 0) {
        if (i > 0 && P[i - 1].v < 0) {
          const f = (0 - P[i - 1].v) / (P[i].v - P[i - 1].v || 1);
          sx = t.sx[i - 1] + (t.sx[i] - t.sx[i - 1]) * f; sy = t.sy[i - 1] + (t.sy[i] - t.sy[i - 1]) * f;
        } else { sx = t.sx[i]; sy = t.sy[i]; }
        break;
      }
    }
    let tx = A.x - sx, ty = A.y - sy;
    let tl = Math.hypot(tx, ty);
    if (tl < 2) { tx = A.ny; ty = -A.nx; tl = 1; } // troppo vicini: usa la tangente
    tx /= tl; ty /= tl;
    const nx = -ty, ny = tx;
    const len = t.starSprite * t.starScale;
    const hs = (V.width * (len / (se * V.height))) / 2;
    // con il "pop" finale la stella cresce attorno al suo centro
    const grow = (len - t.starSprite) * 0.5;
    const bx = A.x + tx * grow, by = A.y + ty * grow;
    const topx = bx - tx * len, topy = by - ty * len;
    batch.quad(
      topx - nx * hs, topy - ny * hs, topx + nx * hs, topy + ny * hs,
      bx - nx * hs, by - ny * hs, bx + nx * hs, by + ny * hs,
      [0, 0, 1, se], 1, 1, 1, a, [nx, ny, tx, ty],
    );
  }
  // la stella va sotto il resto del suo albero: se ci ripassi sopra disegnando, la copri
  if (!(se > 0) && CONFIG.starSize > 0 && samples.length) drawClayStar(t, samples);
  renderer.draw(V.tex, V.ntex, batch, { lit: V.lit });

  drawLights(t);
  drawOrnaments(t);
}

// lucine: fili scuri + lampadine + bagliore additivo che scintilla
function drawLights(t) {
  if (!t.lights.length) return;
  const L = CONFIG.lights, a = t.alpha;
  const sc = Math.max(0.5, Math.min(1.2, (t.halfW * 2) / 170)) * (t.retracting ? t.ornScale : 1);
  if (sc < 0.05) return;
  batch.reset();
  glowBatch.reset();
  const [wr, wg, wb] = L.wireColor;
  const p0 = { x: 0, y: 0 }, p1 = { x: 0, y: 0 };
  for (const st of t.lights) {
    const grow = Math.min(1, (t.time - st.born) / 0.25); // il filo appare morbido
    if (grow <= 0) continue;
    let prev = null;
    for (const q of st.pts) {
      if (!q.on) { prev = null; continue; }
      t.sample(q.u, q.v, p1);
      if (prev) batch.line(p0.x, p0.y, p1.x, p1.y, L.wireWidth, atlas.tube, wr, wg, wb, a * 0.9 * grow);
      p0.x = p1.x; p0.y = p1.y;
      prev = q;
    }
    for (const b of st.bulbs) {
      t.sample(b.u, b.v, p1);
      const tw = 0.55 + 0.45 * Math.sin(now * b.speed + b.phase);
      const [r, g, bl] = b.color;
      const rc = L.size * sc * grow;
      batch.quad(p1.x - rc, p1.y - rc, p1.x + rc, p1.y - rc, p1.x - rc, p1.y + rc, p1.x + rc, p1.y + rc,
        atlas.bulb, Math.min(1, r * 0.6 + 0.4 * tw), Math.min(1, g * 0.6 + 0.4 * tw), Math.min(1, bl * 0.6 + 0.4 * tw), a);
      const rg = L.glow * sc * (0.75 + 0.5 * tw);
      const k = L.glowStrength * tw * a * grow;
      glowBatch.quad(p1.x - rg, p1.y - rg, p1.x + rg, p1.y - rg, p1.x - rg, p1.y + rg, p1.x + rg, p1.y + rg,
        atlas.glow, r * k, g * k, bl * k, 1);
    }
  }
  renderer.draw(atlasTex, atlasNrm, batch, { lit: true, spec: [20, 0.5] });
  renderer.draw(atlasTex, atlasNrm, glowBatch, { lit: false, additive: true });
}

// stella in plastilina sulla punta: rigida, orientata lungo l'inizio della linea.
// Il centro resta fisso: il "pop" finale la scala attorno al suo centro.
function drawClayStar(t, samples) {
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
  // inclinazione personale della stella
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
  const st = stars[t.starVariant % stars.length];
  renderer.draw(st.tex, st.nrm, starBatch, { lit: true, spec: [30, 0.35] });
}

function drawOrnaments(t) {
  const a = t.alpha;
  batch.reset();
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
    if (o.len > 0.5) batch.line(anc.x, anc.y, topX, topY, CONFIG.stringWidth, atlas.tube, sr, sg, sb, a);
    const q = (r * 32) / 28;
    batch.quad(o.x - q, o.y - q, o.x + q, o.y - q, o.x - q, o.y + q, o.x + q, o.y + q, atlas.balls[o.color], 1, 1, 1, a);
    if (capH > 0) {
      const [cr, cg, cb] = CONFIG.capColor;
      batch.line(c0x, c0y, topX, topY, r * 0.55, atlas.tube, cr, cg, cb, a);
    }
  }
  if (debug) drawDebug(t);
  renderer.draw(atlasTex, atlasNrm, batch, { lit: true, spec: CONFIG.ornamentSpec });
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

function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTime) / 1000);
  lastTime = ts;
  now = ts / 1000;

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
