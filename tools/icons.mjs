// node tools/icons.mjs : app icons into public/, drawn by the same generator as the game.
import { SPECIES } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { Sheet } from './png.mjs';
function icon(size, path) {
  const sh = new Sheet(size, size, [22, 38, 28]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = (y * size + x) * 4, d = Math.hypot(x - size / 2, y - size * 0.55) / size, k = Math.max(0, 1 - d * 1.7), band = Math.floor(k * 5) / 5; sh.d[i] = 22 + 60 * band; sh.d[i + 1] = 38 + 110 * band; sh.d[i + 2] = 28 + 50 * band; }
  const a = drawCreature(SPECIES.cindkit, 2), b = drawCreature(SPECIES.sproutle, 1), c = drawCreature(SPECIES.zapkit, 1), S = Math.floor(size / 40);
  sh.blit(b, Math.round(size * 0.08), Math.round(size * 0.86 - b.h * S), S); sh.blit(c, Math.round(size * 0.92 - c.w * S), Math.round(size * 0.86 - c.h * S), S);
  const S2 = Math.floor(size / 30); sh.blit(a, Math.round(size / 2 - a.w * S2 / 2), Math.round(size * 0.84 - a.h * S2), S2);
  sh.save(path);
}
icon(192, 'public/icon-192.png'); icon(512, 'public/icon-512.png'); icon(180, 'public/apple-touch-icon.png'); console.log('icons written');
