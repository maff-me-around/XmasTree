// ─────────────────────────────────────────────────────────────
//  Alberi in stile "clay 3D": forme gonfie (sfere, tubi, coni morbidi)
//  fuse tra loro con una smooth-union, come plastilina.
//
//  Per ogni albero generiamo due texture:
//   - albedo  (colore puro + occlusione ambientale nelle pieghe)
//   - normal  (rilievo), usata dallo shader per illuminare in tempo reale:
//     la luce resta coerente anche quando l'albero si curva o cade.
//
//  Convenzione immagine: verticale, punta in alto, tronco in basso,
//  "trunkStart" = frazione d'altezza in cui inizia il tronco.
// ─────────────────────────────────────────────────────────────

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mix3 = (a, b, t, out) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; return out; };

// gradiente verticale in coordinate immagine
const vGrad = (top, bot, y0, y1) => { const a = hex(top), b = hex(bot); return (x, y, out) => mix3(a, b, smoothstep(y0, y1, y), out); };
const solid = (h) => { const c = hex(h); return (x, y, out) => { out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; return out; }; };

// ── SDF 2D ───────────────────────────────────────────────────
const sdCircle = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;

// tubo lungo una polilinea, raggio che va da r0 a r1
function sdTube(pts, r0, r1) {
  const nseg = pts.length - 1;
  return (x, y) => {
    let best = 1e9;
    for (let j = 0; j < nseg; j++) {
      const ax = pts[j][0], ay = pts[j][1], bx = pts[j + 1][0], by = pts[j + 1][1];
      const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay;
      const t = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay || 1), 0, 1);
      const d = Math.hypot(pax - bax * t, pay - bay * t) - (r0 + (r1 - r0) * ((j + t) / nseg));
      if (d < best) best = d;
    }
    return best;
  };
}

// triangolo isoscele arrotondato: apice (cx, ay), base a y = by, semilarghezza hw
function sdCone(cx, ay, by, hw, round) {
  const qx = Math.max(1, hw - round), qy = Math.max(1, by - ay - 2 * round);
  const oy = ay + round;
  return (x, y) => {
    let px = Math.abs(x - cx), py = y - oy;
    const dq = qx * qx + qy * qy;
    let t = clamp((px * qx + py * qy) / dq, 0, 1);
    const ax = px - qx * t, ay2 = py - qy * t;
    t = clamp(px / qx, 0, 1);
    const bx = px - qx * t, by2 = py - qy;
    const d1 = Math.min(ax * ax + ay2 * ay2, bx * bx + by2 * by2);
    const d2 = Math.min(-(px * qy - py * qx), -(py - qy));
    return -Math.sqrt(d1) * Math.sign(d2) - round;
  };
}

// curva di Bézier quadratica campionata
function bez(p0, p1, p2, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  return out;
}

// ── Generatore height field ─────────────────────────────────
class ClayCanvas {
  constructor(W, H) {
    this.W = W; this.H = H;
    const n = W * H;
    this.h = new Float32Array(n).fill(-1e9); // altezza
    this.d = new Float32Array(n).fill(1e9);  // distanza con segno (silhouette)
    this.col = new Float32Array(n * 3);
    this.tmp = [0, 0, 0];
  }

  // primitiva: sdf, bbox, r = raggio del "rigonfiamento", z = quota, k = morbidezza dell'unione
  add({ sdf, bbox, r = 30, z = 0, k = 10, color }) {
    const { W, H, h, d: D, col, tmp } = this;
    const pad = k + 4;
    const x0 = Math.max(0, Math.floor(bbox[0] - pad)), y0 = Math.max(0, Math.floor(bbox[1] - pad));
    const x1 = Math.min(W - 1, Math.ceil(bbox[2] + pad)), y1 = Math.min(H - 1, Math.ceil(bbox[3] + pad));
    const kc = k * 0.35;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const d = sdf(px, py);
        if (d > pad) continue;
        const del = -d;
        const hi = del <= 0 ? z + del * 3 : z + (del < r ? Math.sqrt(r * r - (r - del) * (r - del)) : r);
        color(px, py, tmp);
        const i = y * W + x, a = h[i];
        if (a < -1e8) {
          h[i] = hi; D[i] = d;
          col[i * 3] = tmp[0]; col[i * 3 + 1] = tmp[1]; col[i * 3 + 2] = tmp[2];
          continue;
        }
        let w = clamp(0.5 + (0.5 * (hi - a)) / k, 0, 1);
        h[i] = a + (hi - a) * w + k * w * (1 - w);              // smooth max
        const wd = clamp(0.5 + (0.5 * (D[i] - d)) / k, 0, 1);
        D[i] = D[i] + (d - D[i]) * wd - k * wd * (1 - wd);       // smooth min
        const wc = clamp(0.5 + (0.5 * (hi - a)) / kc, 0, 1);    // colore: transizione più netta
        col[i * 3] += (tmp[0] - col[i * 3]) * wc;
        col[i * 3 + 1] += (tmp[1] - col[i * 3 + 1]) * wc;
        col[i * 3 + 2] += (tmp[2] - col[i * 3 + 2]) * wc;
      }
    }
  }

  finish() {
    const { W, H } = this, n = W * H;
    const A = new Float32Array(n), Hh = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      A[i] = clamp(0.5 - this.d[i], 0, 1);
      Hh[i] = A[i] > 0 ? Math.max(0, this.h[i]) : 0;
    }
    const B = boxBlur(boxBlur(Hh, W, H, 10), W, H, 10);
    return buildCanvases(W, H, A, Hh, B, (i, out) => { out[0] = this.col[i * 3]; out[1] = this.col[i * 3 + 1]; out[2] = this.col[i * 3 + 2]; });
  }
}

function boxBlur(src, W, H, r) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    let s = 0;
    const row = y * W;
    for (let x = -r; x <= r; x++) s += src[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = s * inv;
      s += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, H - 1) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s * inv;
      s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

// height field → canvas albedo (con AO) + canvas normal map
function buildCanvases(W, H, A, Hh, blurred, colorAt, aoStrength = 0.5) {
  const albedo = document.createElement('canvas');
  const normal = document.createElement('canvas');
  albedo.width = normal.width = W;
  albedo.height = normal.height = H;
  const ia = albedo.getContext('2d').createImageData(W, H);
  const inn = normal.getContext('2d').createImageData(W, H);
  const a = ia.data, nm = inn.data;
  const c = [0, 0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4;
      if (A[i] <= 0) {
        nm[o] = 128; nm[o + 1] = 128; nm[o + 2] = 255; nm[o + 3] = 255;
        continue;
      }
      const gx = (Hh[y * W + Math.min(W - 1, x + 1)] - Hh[y * W + Math.max(0, x - 1)]) * 0.5;
      const gy = (Hh[Math.min(H - 1, y + 1) * W + x] - Hh[Math.max(0, y - 1) * W + x]) * 0.5;
      let nx = -gx, ny = -gy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      nm[o] = (nx * 0.5 + 0.5) * 255; nm[o + 1] = (ny * 0.5 + 0.5) * 255; nm[o + 2] = (nz * 0.5 + 0.5) * 255; nm[o + 3] = 255;

      const ao = clamp((blurred[i] - Hh[i]) / 14, 0, 1);
      const occl = 1 - aoStrength * ao;
      colorAt(i, c);
      a[o] = c[0] * occl * 255; a[o + 1] = c[1] * occl * 255; a[o + 2] = c[2] * occl * 255;
      a[o + 3] = A[i] * 255;
    }
  }
  albedo.getContext('2d').putImageData(ia, 0, 0);
  normal.getContext('2d').putImageData(inn, 0, 0);
  return { albedo, normal };
}

// ── Palette (generiche, saturate, pastello) ─────────────────
const PALETTES = [
  { a: '#2f9a5c', b: '#0e5a3b', frost: '#fff3f7', frost2: '#ff9fd0', accents: ['#ff3340', '#ffd23a', '#7fd6ff'], trunk: ['#b0603a', '#6e351d'] },
  { a: '#8fe9ff', b: '#2b56f0', frost: '#ffffff', frost2: '#bfe8ff', accents: ['#ff2e3a', '#2234c9', '#ff8fd2'], trunk: ['#ff9fc8', '#c74f8e'] },
  { a: '#ecf86a', b: '#33a845', frost: '#ffffff', frost2: '#fff6a8', accents: ['#ff3b3b', '#ff9be0', '#4fb8ff'], trunk: ['#b56a3e', '#71391e'] },
  { a: '#f6f26a', b: '#2b9443', frost: '#fffbe0', frost2: '#ffe08a', accents: ['#ff4b4b', '#5a7dff'], trunk: ['#a2552f', '#62301a'] },
  { a: '#ffb8e4', b: '#c81d9a', frost: '#ffffff', frost2: '#ffd9f0', accents: ['#ffd23a', '#4b6bff', '#ff3340'], trunk: ['#8a5cff', '#4d2bb5'] },
  { a: '#7ff0c8', b: '#138a7a', frost: '#ffffff', frost2: '#ffc4e6', accents: ['#ff4f8b', '#ffd23a', '#3a52ff'], trunk: ['#c06a40', '#7a3a20'] },
];

export const TRUNK_START = 0.85;

export function createClayTree(seed) {
  const W = 512, H = 1024;
  const rnd = mulberry32(seed * 7919 + 3);
  const pal = PALETTES[(seed - 1) % PALETTES.length];
  const kind = (seed - 1) % 5;
  const g = new ClayCanvas(W, H);
  const ts = TRUNK_START;
  const cx = W / 2;
  const top = 64;
  const foot = ts * H - 26; // la chioma deve restare sopra trunkStart
  const fol = vGrad(pal.a, pal.b, top, foot);

  // tronco (sotto a tutto)
  const tr = 26 + rnd() * 8;
  g.add({
    sdf: sdTube([[cx, ts * H - 60], [cx, H - tr - 6]], tr, tr * 1.1),
    bbox: [cx - tr * 1.2, ts * H - 60 - tr, cx + tr * 1.2, H],
    r: tr, z: 0, k: 6, color: vGrad(pal.trunk[0], pal.trunk[1], ts * H, H),
  });

  const topper = (r, col) => g.add({ sdf: sdCircle(cx, top - 4, r), bbox: [cx - r, top - 4 - r, cx + r, top - 4 + r], r, z: 140, k: 8, color: solid(col) });

  if (kind === 0) {
    // ── coni morbidi impilati con glassa che cola ──
    const nT = 3 + Math.floor(rnd() * 2);
    const maxHW = 200 + rnd() * 30;
    const frost = hex(pal.frost), frost2 = hex(pal.frost2);
    for (let i = nT - 1; i >= 0; i--) {
      const base = top + (foot - top) * ((i + 1) / nT) - 18;
      const prevBase = top + (foot - top) * (i / nT);
      const apex = i === 0 ? top : prevBase - (foot - top) / nT * 0.75;
      const hw = maxHW * Math.pow((i + 1) / nT, 0.75);
      const z = (nT - i) * 18;
      const tierH = base - apex;
      const phase = rnd() * 6;
      const color = (x, y, out) => {
        fol(x, y, out);
        const edge = apex + tierH * 0.32 + Math.sin(x * 0.05 + phase) * 12 + Math.sin(x * 0.13 + phase) * 5;
        const f = smoothstep(edge - 6, edge + 6, y);
        const fr = mix3(frost, frost2, smoothstep(apex, edge, y), [0, 0, 0]);
        return mix3(fr, out, f, out);
      };
      g.add({ sdf: sdCone(cx, apex, base, hw, 22), bbox: [cx - hw, apex, cx + hw, base], r: 48, z, k: 10, color });
      // orlo di lobi morbidi
      const m = 4 + Math.floor(hw / 60);
      const lr = (hw / m) * 1.15;
      for (let j = 0; j < m; j++) {
        const lx = cx - hw * 0.82 + (hw * 1.64 * j) / (m - 1);
        const ly = base - lr * 0.55 + Math.abs(lx - cx) * -0.04;
        g.add({ sdf: sdCircle(lx, ly, lr), bbox: [lx - lr, ly - lr, lx + lr, ly + lr], r: lr, z: z - 4, k: 16, color });
      }
    }
    topper(24, pal.accents[1]);
  } else if (kind === 1) {
    // ── tubi che si aprono a ventaglio, con sfere in punta ──
    g.add({ sdf: sdTube([[cx, top], [cx, foot - 30]], 16, 30), bbox: [cx - 32, top - 18, cx + 32, foot], r: 28, z: 10, k: 8, color: fol });
    const L = 5 + Math.floor(rnd() * 2);
    const maxLen = 200;
    const yEnd = foot - maxLen * 0.42 - 30;
    let ai = 0;
    for (let l = 0; l < L; l++) {
      const t = l / (L - 1);
      const y0 = top + 50 + (yEnd - top - 50) * t;
      const len = 70 + (maxLen - 70) * t;
      for (const s of [-1, 1]) {
        const p0 = [cx, y0], p1 = [cx + s * len * 0.55, y0 - 18], p2 = [cx + s * len, y0 + len * 0.38];
        const pts = bez(p0, p1, p2, 10);
        g.add({ sdf: sdTube(pts, 19, 15), bbox: [Math.min(p0[0], p2[0]) - 22, y0 - 40, Math.max(p0[0], p2[0]) + 22, p2[1] + 22], r: 18, z: 22 + l * 2, k: 12, color: fol });
        const br = 21 + rnd() * 4;
        const col = pal.accents[ai++ % pal.accents.length];
        g.add({ sdf: sdCircle(p2[0], p2[1], br), bbox: [p2[0] - br, p2[1] - br, p2[0] + br, p2[1] + br], r: br, z: 50 + l * 2, k: 5, color: solid(col) });
      }
    }
    topper(22, pal.accents[0]);
  } else if (kind === 2) {
    // ── cono di bolle ──
    const maxHW = 205;
    g.add({ sdf: sdCone(cx, top + 10, foot - 30, maxHW * 0.85, 30), bbox: [cx - maxHW, top, cx + maxHW, foot], r: 30, z: 0, k: 8, color: vGrad(pal.b, pal.b, 0, 1) });
    const R = 6 + Math.floor(rnd() * 2);
    for (let j = 0; j < R; j++) {
      const y = top + 30 + (foot - 70 - top) * (j / (R - 1));
      const hw = maxHW * ((j + 0.7) / R);
      const count = j + 1;
      const sp = count > 1 ? (2 * hw - 40) / (count - 1) : 0;
      const baseR = Math.min(46, (2 * hw) / count * 0.62 + 10);
      for (let q = 0; q < count; q++) {
        const x = cx + (q - (count - 1) / 2) * sp + (rnd() - 0.5) * 8;
        const r = baseR * (0.85 + rnd() * 0.3);
        const accent = rnd() < 0.18;
        const color = accent ? solid(pal.accents[Math.floor(rnd() * pal.accents.length)]) : fol;
        g.add({ sdf: sdCircle(x, y, r), bbox: [x - r, y - r, x + r, y + r], r, z: 12 + rnd() * 10, k: 9, color });
      }
    }
    topper(26, pal.accents[0]);
  } else if (kind === 3) {
    // ── corpo affusolato con braccia morbide che ricadono ──
    g.add({ sdf: sdCone(cx, top, foot - 10, 95, 40), bbox: [cx - 95, top, cx + 95, foot], r: 50, z: 10, k: 8, color: fol });
    const T = 4;
    for (let t = 0; t < T; t++) {
      const f = t / (T - 1);
      const y = top + 70 + (foot - top - 260) * f;
      const len = 90 + 120 * f;
      for (const s of [-1, 1]) {
        const pts = [
          [cx + s * 20, y],
          [cx + s * len * 0.55, y - 6],
          [cx + s * len * 0.92, y + len * 0.28],
          [cx + s * len, y + len * 0.7],
        ];
        const smoothPts = bez(pts[0], pts[1], pts[2], 8).concat(bez(pts[2], [cx + s * len * 1.02, y + len * 0.45], pts[3], 6).slice(1));
        g.add({ sdf: sdTube(smoothPts, 26, 22), bbox: [cx - len - 30, y - 30, cx + len + 30, y + len * 0.7 + 30], r: 24, z: 26 + t * 6, k: 14, color: fol });
      }
    }
    topper(24, pal.accents[0]);
  } else {
    // ── ghirlanda a zig-zag che disegna il cono ──
    const maxHW = 190;
    g.add({ sdf: sdCone(cx, top + 20, foot - 30, maxHW * 0.75, 30), bbox: [cx - maxHW, top, cx + maxHW, foot], r: 34, z: 0, k: 8, color: vGrad(pal.b, pal.b, 0, 1) });
    const turns = 7 + Math.floor(rnd() * 2);
    const pts = [[cx, top + 10]];
    for (let i = 1; i <= turns; i++) {
      const y = top + 10 + ((foot - 50 - top) * i) / turns;
      pts.push([cx + (i % 2 ? -1 : 1) * maxHW * (i / turns) * 0.95, y]);
    }
    const sm = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      sm.push(...bez(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 30], b, 8).slice(i ? 1 : 0));
    }
    g.add({ sdf: sdTube(sm, 18, 32), bbox: [cx - maxHW - 40, top - 20, cx + maxHW + 40, foot + 10], r: 30, z: 30, k: 10, color: fol });
    topper(26, pal.accents[0]);
  }

  const { albedo, normal } = g.finish();
  return { albedo, normal, trunkStart: ts };
}

// ── Stella in plastilina (disegnata a parte, rigida, sulla punta) ──
function sdStar(cx, cy, R, r, round, points = 5) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points, rr = i % 2 === 0 ? R : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return (x, y) => {
    let d = 1e9, inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i];
      const ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
      d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return (inside ? -d : d) - round;
  };
}

const shadeHex = (h, amt) => {
  const c = hex(h), t = amt < 0 ? 0 : 1, p = Math.abs(amt);
  const to = (v) => Math.round((v + (t - v) * p) * 255).toString(16).padStart(2, '0');
  return '#' + c.map(to).join('');
};

// Stella in plastilina. opts: { points, inner (rapporto raggio interno), round, puff }
// Il centro geometrico della stella coincide con il centro della texture.
export function createClayStar(color = '#f1ae2c', opts = {}) {
  const S = 256, g = new ClayCanvas(S, S);
  const points = opts.points ?? 5, inner = opts.inner ?? 0.48;
  const c = S / 2, R = S * 0.43, round = S * (opts.round ?? 0.05);
  g.add({
    sdf: sdStar(c, c, R - round, R * inner - round, round, points),
    bbox: [0, 0, S, S], r: S * (opts.puff ?? 0.16), z: 0, k: 6,
    color: vGrad(shadeHex(color, 0.28), shadeHex(color, -0.12), c - R, c + R),
  });
  return g.finish();
}

// Normal map per immagini esterne senza normal map: "gonfia" la silhouette.
export function normalFromAlpha(source) {
  const W = source.width, H = source.height;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0);
  const data = ctx.getImageData(0, 0, W, H).data;
  const A = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) A[i] = data[i * 4 + 3] / 255;
  let h = A;
  for (let k = 0; k < 3; k++) h = boxBlur(h, W, H, Math.max(2, Math.round(W / 60)));
  const Hh = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) Hh[i] = Math.sqrt(h[i]) * 40 * A[i];
  return buildCanvases(W, H, A, Hh, Hh, (i, out) => {
    out[0] = data[i * 4] / 255; out[1] = data[i * 4 + 1] / 255; out[2] = data[i * 4 + 2] / 255;
  }, 0).normal;
}

// ── Analisi silhouette ───────────────────────────────────────
export function analyzeTreeImage(source) {
  const AW = 128, AH = 256;
  const c = document.createElement('canvas');
  c.width = AW; c.height = AH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, AW, AH);
  const data = ctx.getImageData(0, 0, AW, AH).data;
  const alpha = new Uint8Array(AW * AH);
  const raw = new Float32Array(AH);
  for (let y = 0; y < AH; y++) {
    let minX = -1, maxX = -1;
    for (let x = 0; x < AW; x++) {
      const a = data[(y * AW + x) * 4 + 3];
      alpha[y * AW + x] = a;
      if (a > 10) { if (minX < 0) minX = x; maxX = x; }
    }
    raw[y] = minX < 0 ? 0 : Math.max(0.5 - minX / AW, (maxX + 1) / AW - 0.5);
  }
  const profile = new Float32Array(AH);
  for (let y = 0; y < AH; y++) {
    let m = 0;
    for (let k = -4; k <= 4; k++) m = Math.max(m, raw[clamp(y + k, 0, AH - 1)]);
    profile[y] = Math.min(0.5, Math.max(0.03, m + 0.02));
  }
  return {
    starEnd: detectStar(raw, AH),
    profAt(v) {
      const f = clamp(v, 0, 1) * (AH - 1);
      const i = Math.floor(f), t = f - i;
      return profile[i] + (profile[Math.min(AH - 1, i + 1)] - profile[i]) * t;
    },
    alphaAt(u, v) {
      return alpha[clamp(Math.floor(v * AH), 0, AH - 1) * AW + clamp(Math.floor(u * AW), 0, AW - 1)];
    },
  };
}

// Trova dove finisce la stella in cima: la silhouette si allarga (punte della stella),
// poi si stringe di colpo nel "collo" dove inizia la chioma. Se non c'è un collo
// chiaro nel primo 35% dell'immagine, non c'è una stella separata (0).
function detectStar(raw, AH) {
  const y0 = raw.findIndex((w) => w > 0.005);
  if (y0 < 0) return 0;
  const lim = Math.floor(AH * 0.3);
  let runMax = 0;
  for (let y = y0; y < lim; y++) {
    if (raw[y] >= runMax) { runMax = raw[y]; continue; }
    if (runMax > 0.02 && raw[y] < runMax * 0.7) {
      // il collo è il punto più stretto prima che la chioma superi la stella
      let ym = y;
      for (let z = y; z < lim && raw[z] <= runMax; z++) if (raw[z] < raw[ym]) ym = z;
      return Math.min(0.3, (ym + 1) / AH);
    }
  }
  return 0;
}

// ── Atlas palline (albedo + normal) ──────────────────────────
// cella 0 = piatto bianco, cella 1 = tubo (fili), poi una sfera per colore.
export function createOrnamentAtlas(colors) {
  const C = 64, n = colors.length + 4; // + cella "bulbo" e cella "bagliore" in fondo
  const W = C * n, H = C;
  const albedo = document.createElement('canvas');
  const normal = document.createElement('canvas');
  albedo.width = normal.width = W;
  albedo.height = normal.height = H;
  const ia = albedo.getContext('2d').createImageData(W, H);
  const inn = normal.getContext('2d').createImageData(W, H);
  const a = ia.data, nm = inn.data;
  const cols = colors.map(hex);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const cell = Math.floor(x / C), lx = (x % C) + 0.5, ly = y + 0.5;
      let nx = 0, ny = 0, nz = 1, r = 1, g = 1, b = 1, al = 0;
      if (cell === 0) { al = 1; }
      else if (cell === 1) {
        al = 1;
        ny = clamp((ly - 32) / 28, -0.95, 0.95);
        nz = Math.sqrt(1 - ny * ny);
      } else if (cell === n - 1) {
        // bagliore: gradiente radiale morbido
        const d = Math.hypot(lx - 32, ly - 32) / 31;
        al = Math.pow(clamp(1 - d, 0, 1), 2.2);
      } else if (cell === n - 2) {
        // bulbo: sfera bianca (colorata dal vertice)
        const dx = (lx - 32) / 28, dy = (ly - 32) / 28, d = Math.hypot(dx, dy);
        al = clamp((1 - d) * 28 + 0.5, 0, 1);
        if (al > 0) { const dd = Math.min(0.999, d); nx = dx; ny = dy; nz = Math.sqrt(1 - dd * dd); }
      } else {
        const dx = (lx - 32) / 28, dy = (ly - 32) / 28;
        const d = Math.hypot(dx, dy);
        al = clamp((1 - d) * 28 + 0.5, 0, 1);
        if (al > 0) {
          const dd = Math.min(0.999, d);
          nx = dx; ny = dy; nz = Math.sqrt(1 - dd * dd);
          const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
          [r, g, b] = cols[cell - 2];
        }
      }
      a[o] = r * 255; a[o + 1] = g * 255; a[o + 2] = b * 255; a[o + 3] = al * 255;
      nm[o] = (nx * 0.5 + 0.5) * 255; nm[o + 1] = (ny * 0.5 + 0.5) * 255; nm[o + 2] = (nz * 0.5 + 0.5) * 255; nm[o + 3] = 255;
    }
  }
  albedo.getContext('2d').putImageData(ia, 0, 0);
  normal.getContext('2d').putImageData(inn, 0, 0);
  const uv = (x0, y0, x1, y1) => [x0 / W, y0 / H, x1 / W, y1 / H];
  return {
    albedo, normal,
    white: uv(28, 28, 36, 36),
    tube: uv(C + 8, 5, C + 56, 59),
    balls: cols.map((_, i) => uv(C * (i + 2) + 1, 1, C * (i + 3) - 1, C - 1)),
    bulb: uv(C * (n - 2) + 1, 1, C * (n - 1) - 1, C - 1),
    glow: uv(C * (n - 1) + 1, 1, C * n - 1, C - 1),
  };
}
