// node tools/icons.mjs : app icons into public/, drawn by the same generator as the game.
import { SPECIES } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { Sheet } from './png.mjs';
function icon(size, path) {
  const sh = new Sheet(size, size, [22, 38, 28]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, d = Math.hypot(x - size / 2, y - size * 0.55) / size, k = Math.max(0, 1 - d * 1.7); sh.d[i] = 22 + 60 * k; sh.d[i + 1] = 38 + 110 * k; sh.d[i + 2] = 28 + 50 * k; }
  const a = drawCreature(SPECIES.cindkit, 2), b = drawCreature(SPECIES.sproutle, 1), c = drawCreature(SPECIES.zapkit, 1);
  const put = (img, cx, w) => { const h = Math.round(img.h * w / img.w); sh.draw(img, Math.round(cx - w / 2), Math.round(size * 0.86 - h), w); };
  put(b, size * 0.24, Math.round(size * 0.36)); put(c, size * 0.76, Math.round(size * 0.36)); put(a, size * 0.5, Math.round(size * 0.62));
  sh.save(path);
}
icon(192, 'public/icon-192.png'); icon(512, 'public/icon-512.png'); icon(180, 'public/apple-touch-icon.png'); console.log('icons written');
