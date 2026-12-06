// node tools/sheet.mjs [out.png] : every species in its three forms, for eyeballing the generator.
import { SPECIES, SPECIES_IDS, anomaly } from '../src/data/species.js';
import { drawCreature } from '../src/gfx/creature.js';
import { Sheet } from './png.mjs';
const out = process.argv[2] || 'sheet.png', S = 5, cols = 5, cellW = 3 * 30 * S / 2 + 40, cellH = 30 * S + 6;
const ids = [...SPECIES_IDS.map(id => SPECIES[id]), ...Array.from({ length: 10 }, (_, i) => anomaly(4242 + i * 977))];
const sh = new Sheet(cols * cellW, Math.ceil(ids.length / cols) * cellH);
ids.forEach((sp, i) => { const x0 = (i % cols) * cellW + 6, y0 = Math.floor(i / cols) * cellH; let x = x0; for (let s = 1; s <= 3; s++) { const img = drawCreature(sp, s, i % 7 === 6 ? { aspect: 'frost' } : {}); sh.blit(img, x, y0 + cellH - 4 - img.h * S, S); x += img.w * S + 6; } });
sh.save(out); console.log(out, sh.w, sh.h);
