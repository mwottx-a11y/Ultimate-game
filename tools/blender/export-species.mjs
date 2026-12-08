// node tools/blender/export-species.mjs : writes tools/blender/species.json, the bestiary as the Blender script reads it.
// Run it again whenever src/data/species.js changes, then re-render (see tools/blender/README.md).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SPECIES, SPECIES_IDS } from '../../src/data/species.js';
import { ELEM } from '../../src/data/core.js';

const hex = c => '#' + c.toString(16).padStart(6, '0');
const out = SPECIES_IDS.map(id => { const s = SPECIES[id]; return { id, name: s.names[0], elem: s.elem, cls: s.cls, cost: s.cost, plan: s.plan, col: s.col.map(hex), look: s.look, tribe: s.tribe, feral: s.feral, seed: s.seed, elemCol: hex(ELEM[s.elem].c) }; });
const path = fileURLToPath(new URL('./species.json', import.meta.url));
writeFileSync(path, JSON.stringify(out, null, 1) + '\n');
console.log(path, out.length, 'species');
