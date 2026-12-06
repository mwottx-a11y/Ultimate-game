// node tools/icons.mjs : home-screen icons into public/, drawn by the same generator as the game.
// Each is painted at 4x and averaged down. `fit` is how much of the width the creatures take: the
// maskable ones keep everything inside the middle 80%, which is all a round Android mask is sure to show.
import { SPECIES } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { Sheet } from './png.mjs';
const SS = 4;
function icon(size, path, fit = 0.92) {
  const N = size * SS, sh = new Sheet(N, N, [13, 11, 26]);
  // the backdrop: a glade lit from its middle, laid as flat triangles like the ground in the game
  const T = 7.5, h1 = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, px = x / N * T, py = y / N * T, sx = px - py * 0.57735, sy = py * 1.1547, ix = Math.floor(sx), iy = Math.floor(sy), up = (sx - ix) + (sy - iy) >= 1 ? 1 : 0;
    const cxs = ix + (1 + up) / 3, cys = iy + (1 + up) / 3, u = (cxs + cys * 0.5) / T - 0.5, v = cys * 0.866 / T - 0.56, d = Math.hypot(u, v * 1.15), k = Math.max(0, 1 - d * 1.75), g = k * k * (3 - 2 * k) * (0.82 + 0.36 * h1(ix * 2 + up, iy));
    sh.d[i] = 22 + 84 * g; sh.d[i + 1] = 54 + 150 * g; sh.d[i + 2] = 78 + 56 * g;
  }
  const fine = { k: Math.max(6, Math.min(40, Math.round(N / 50))) };   // the same shapes, rasterised as finely as the icon needs
  const hero = drawCreature(SPECIES.cindkit, 1, fine), left = drawCreature(SPECIES.sproutle, 1, fine), right = drawCreature(SPECIES.zapkit, 1, fine);
  const base = N * (0.5 + 0.37 * fit), put = (img, cx, w, up = 0) => { w = Math.round(w); sh.draw(img, Math.round(cx - w / 2), Math.round(base - up - img.h * w / img.w), w); };
  // two friends look over the hero's shoulders
  put(left, N * (0.5 - 0.3 * fit), N * 0.38 * fit, N * 0.2 * fit); put(right, N * (0.5 + 0.3 * fit), N * 0.38 * fit, N * 0.2 * fit); put(hero, N * 0.5, N * 0.64 * fit);
  const out = new Sheet(size, size, [0, 0, 0]); out.draw({ w: N, h: N, data: rgba(sh) }, 0, 0, size); out.save(path);
}
function rgba(sh) { const n = sh.w * sh.h, d = new Uint8Array(n * 4); for (let i = 0; i < n * 4; i += 4) { d[i] = sh.d[i]; d[i + 1] = sh.d[i + 1]; d[i + 2] = sh.d[i + 2]; d[i + 3] = 255; } return d; }
icon(192, 'public/icon-192.png'); icon(512, 'public/icon-512.png'); icon(180, 'public/apple-touch-icon.png'); icon(32, 'public/favicon-32.png', 1);
icon(192, 'public/icon-maskable-192.png', 0.66); icon(512, 'public/icon-maskable-512.png', 0.66);
console.log('icons written');
