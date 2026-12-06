// node tools/sheet.mjs [out.png] : every species at its three sizes (one, two and three stars), for eyeballing the generator.
import { SPECIES, SPECIES_IDS, anomaly } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { ART } from '../src/gfx/pixel.js';
import { Sheet } from './png.mjs';
const out = process.argv[2] || 'sheet.png', cols = 5, U = ART, cellW = 78 * U, cellH = 32 * U;
const ids = [...SPECIES_IDS.map(id => SPECIES[id]), ...Array.from({ length: 10 }, (_, i) => anomaly(4242 + i * 977))];
const sh = new Sheet(cols * cellW, Math.ceil(ids.length / cols) * cellH);
ids.forEach((sp, i) => { const x0 = (i % cols) * cellW + 6, y0 = Math.floor(i / cols) * cellH; let x = x0; for (const k of [4, 5, 6.5]) { const img = drawCreature(sp, 1, { k, ...(i % 7 === 6 ? { aspect: 'frost' } : {}) }); sh.blit(img, x, y0 + cellH - 4 - img.h); x += img.w + 6; } });
sh.save(out); console.log(out, sh.w, sh.h);
