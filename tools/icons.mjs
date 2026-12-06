// node tools/icons.mjs : home-screen icons into public/, drawn by the same generator as the game.
// Each is painted at 4x and averaged down. `fit` is how much of the width the creatures take: the
// maskable ones keep everything inside the middle 80%, which is all a round Android mask is sure to show.
import { SPECIES } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { Sheet } from './png.mjs';
const SS = 4;
function icon(size, path, fit = 0.92) {
  const N = size * SS, sh = new Sheet(N, N, [13, 11, 26]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, u = x / N - 0.5, v = y / N - 0.56, d = Math.hypot(u, v * 1.15), k = Math.max(0, 1 - d * 1.75), g = k * k * (3 - 2 * k);
    const ring = Math.exp(-((d - 0.33) ** 2) / 0.0009) * 0.16, floor = Math.exp(-((v - 0.26) ** 2) / 0.004 - u * u / 0.09) * 0.5;
    sh.d[i] = 26 + 84 * g + 50 * ring - 24 * floor; sh.d[i + 1] = 62 + 150 * g + 60 * ring - 44 * floor; sh.d[i + 2] = 84 + 56 * g + 50 * ring - 26 * floor;
  }
  const fine = { k: Math.max(6, Math.min(40, Math.round(N / 50))) };   // the same shapes, rasterised as finely as the icon needs
  const hero = drawCreature(SPECIES.cindkit, 2, fine), left = drawCreature(SPECIES.sproutle, 1, fine), right = drawCreature(SPECIES.zapkit, 1, fine);
  const base = N * (0.5 + 0.37 * fit), put = (img, cx, w, up = 0) => { w = Math.round(w); sh.draw(img, Math.round(cx - w / 2), Math.round(base - up - img.h * w / img.w), w); };
  // two friends look over the hero's shoulders
  put(left, N * (0.5 - 0.3 * fit), N * 0.38 * fit, N * 0.2 * fit); put(right, N * (0.5 + 0.3 * fit), N * 0.38 * fit, N * 0.2 * fit); put(hero, N * 0.5, N * 0.64 * fit);
  const out = new Sheet(size, size, [0, 0, 0]); out.draw({ w: N, h: N, data: rgba(sh) }, 0, 0, size); out.save(path);
}
function rgba(sh) { const n = sh.w * sh.h, d = new Uint8Array(n * 4); for (let i = 0; i < n * 4; i += 4) { d[i] = sh.d[i]; d[i + 1] = sh.d[i + 1]; d[i + 2] = sh.d[i + 2]; d[i + 3] = 255; } return d; }
icon(192, 'public/icon-192.png'); icon(512, 'public/icon-512.png'); icon(180, 'public/apple-touch-icon.png'); icon(32, 'public/favicon-32.png', 1);
icon(192, 'public/icon-maskable-192.png', 0.66); icon(512, 'public/icon-maskable-512.png', 0.66);
console.log('icons written');
