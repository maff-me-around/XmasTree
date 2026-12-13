"""
Prepara un PNG di albero per alberi-warp:
  - ritaglia attorno all'albero (centrato in orizzontale)
  - pulisce l'alone chiaro lasciato dallo scontorno su fondo bianco
  - aggiunge un tronco sotto la chioma (se l'immagine non lo ha)
  - ridimensiona e stampa il valore di trunkStart da mettere in src/config.js

Uso:
  pip install pillow numpy scipy
  python tools/prepara_albero.py input.png assets/trees/albero-02.png
  python tools/prepara_albero.py input.png out.png --no-trunk --trunk-start 0.88   (se il tronco c'è già)
"""
import argparse
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, minimum_filter

ap = argparse.ArgumentParser()
ap.add_argument("input")
ap.add_argument("output")
ap.add_argument("--width", type=int, default=1024, help="larghezza finale in px")
ap.add_argument("--trunk-len", type=float, default=0.11, help="lunghezza tronco visibile (frazione dell'altezza chioma)")
ap.add_argument("--trunk-width", type=float, default=0.075, help="larghezza tronco (frazione della larghezza)")
ap.add_argument("--trunk-color", default="#58341e")
ap.add_argument("--no-trunk", action="store_true")
ap.add_argument("--trunk-start", type=float, default=None, help="con --no-trunk: dove inizia il tronco (0..1); se omesso viene rilevato")
ap.add_argument("--no-defringe", action="store_true")
a = ap.parse_args()

src = np.array(Image.open(a.input).convert("RGBA")).astype(np.float32)
alpha = src[..., 3] / 255
ys, xs = np.where(alpha > 0.04)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
cx = int(np.average(np.arange(src.shape[1]), weights=alpha.sum(0) + 1e-6))
half = max(cx - x0, x1 - cx) + 16
pad = np.zeros((src.shape[0], src.shape[1] + 2 * half, 4), np.float32)
pad[:, half:half + src.shape[1]] = src
tree = pad[max(0, y0 - 8):y1 + 2, cx:cx + 2 * half]
a_ = tree[..., 3] / 255

if not a.no_defringe:
    rgb = tree[..., :3]
    solid = (a_ > 0.98).astype(np.float32)
    fill = np.stack([gaussian_filter(rgb[..., c] * solid, 4) for c in range(3)], -1) / (gaussian_filter(solid, 4)[..., None] + 1e-4)
    rgb = np.where((a_ < 0.98)[..., None], fill, rgb)
    inner = (minimum_filter(a_, size=41) > 0.98).astype(np.float32)
    fill2 = np.stack([gaussian_filter(rgb[..., c] * inner, 10) for c in range(3)], -1) / (gaussian_filter(inner, 10)[..., None] + 1e-4)
    band = (a_ > 0) & (inner < 1)
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = (mx - mn) / (mx + 1e-3)
    t = np.clip((mx - 105) / 60, 0, 1) * np.clip((0.35 - sat) / 0.15, 0, 1)
    t = np.where(band & (mx > 105) & (sat < 0.35), t, 0)[..., None]
    rgb = rgb * (1 - t) + fill2 * t * 0.85
    a_ = np.clip((a_ - 0.25) / 0.75, 0, 1)
    tree = np.concatenate([rgb, a_[..., None] * 255], -1)

Ht, W = tree.shape[:2]
def detect_trunk_start(alpha):
    # fondo della chioma: risalendo dal basso, la prima riga molto più larga del tronco
    H = alpha.shape[0]
    widths = np.array([(np.ptp(np.where(r > 0.5)[0]) if (r > 0.5).any() else 0) for r in alpha])
    ys = np.where(widths > 0)[0]
    bottom = ys.max()
    trunk_w = np.median(widths[max(0, bottom - int(H * 0.08)):bottom + 1])
    for y in range(bottom, 0, -1):
        if widths[y] > trunk_w * 1.8:
            return (y + 1) / H
    return 0.88

if a.no_trunk:
    out = tree
    ts = a.trunk_start if a.trunk_start is not None else detect_trunk_start(tree[..., 3] / 255)
else:
    tl = int(Ht * a.trunk_len)
    H = Ht + tl
    arr = np.zeros((H, W, 4), np.float32)
    tw = int(W * a.trunk_width)
    ttop, tbot = Ht - int(Ht * 0.1), H - 6
    rng = np.random.default_rng(3)
    streak = gaussian_filter(rng.normal(0, 1, (tbot - ttop, 256)), (14, 1.0)) * 3.0
    base = np.array([int(a.trunk_color[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    for y in range(ttop, tbot):
        yy = y - ttop
        w2 = max(2, int(tw * (1 + 0.14 * yy / (tbot - ttop))) // 2)
        fx = np.arange(-w2, w2); uu = fx / w2
        sh = np.clip(0.3 + 0.8 * np.sqrt(np.clip(1 - uu ** 2, 0, 1)) * (0.8 - 0.4 * uu), 0, 1.2)
        tex = 1 + 0.22 * streak[yy, np.clip(((uu + 1) / 2 * 255).astype(int), 0, 255)]
        al = np.clip((1 - np.abs(uu)) * w2 / 1.5, 0, 1)
        if yy > (tbot - ttop) - 20:
            r = (yy - ((tbot - ttop) - 20)) / 20
            al = al * np.clip((np.sqrt(np.clip(1 - uu ** 2, 0, 1)) - r) * 8 + 0.5, 0, 1)
        arr[y, W // 2 + fx, :3] = base[None, :] * (sh * tex)[:, None]
        arr[y, W // 2 + fx, 3] = al * 255
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    img.alpha_composite(Image.fromarray(np.clip(tree, 0, 255).astype(np.uint8), "RGBA"))
    out = np.array(img).astype(np.float32)
    ts = Ht / H

img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")
img = img.resize((a.width, round(a.width * img.height / img.width)), Image.LANCZOS)
img.save(a.output, optimize=True)
print(f"Salvato {a.output} ({img.width}x{img.height})")
print(f"In src/config.js:  {{ src: '{a.output}', trunkStart: {ts:.4f} }},")
