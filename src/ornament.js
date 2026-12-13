import { CONFIG, bounds, STEP } from './config.js';

// Pallina = pendolo. L'ancora è in coordinate texture (u, v) dell'albero,
// quindi resta "sul ramo" anche mentre la mesh si allunga, curva o cade.
// La gravità è sempre attiva, anche mentre si disegna.
export class Ornament {
  constructor(u, v, r, len, colorIndex, x, y) {
    this.u = u; this.v = v;
    this.r = r; this.len = len;
    this.color = colorIndex;
    this.x = x; this.y = y + len + r;
    this.px = this.x; this.py = this.y;
    this.anchor = { x, y };
    this.age = 0;
  }

  step(tree) {
    this.age += STEP;
    const a = tree.sample(this.u, this.v, this.anchor);

    let vx = (this.x - this.px) * CONFIG.ornamentDamping;
    let vy = (this.y - this.py) * CONFIG.ornamentDamping;
    const maxV = 60; // limite per passo, evita esplosioni
    const sp = Math.hypot(vx, vy);
    if (sp > maxV) { vx *= maxV / sp; vy *= maxV / sp; }
    this.px = this.x; this.py = this.y;
    this.x += vx;
    this.y += vy + CONFIG.gravity * STEP * STEP;

    // filo: corda (si tende solo se troppo lunga)
    const L = this.len + this.r;
    const dx = this.x - a.x, dy = this.y - a.y;
    const d = Math.hypot(dx, dy) || 1e-6;
    if (d > L) {
      this.x = a.x + (dx / d) * L;
      this.y = a.y + (dy / d) * L;
    }

    if (CONFIG.floor && this.y > bounds.h - this.r) {
      this.y = bounds.h - this.r;
      this.px = this.x - (this.x - this.px) * 0.9;
    }
  }

  // scala di "pop" alla nascita
  get scale() {
    const t = Math.min(1, this.age / 0.35);
    const c = 1.70158;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }
}
