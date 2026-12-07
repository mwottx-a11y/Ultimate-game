// Two saves: the profile (ribbons, kept as `renown`; Lodge kit; codex; options) and the expedition in progress.
import { META, RELICS, RELIC_WAS } from './data/relics.js';
const KEY = 'wildchorus_v1', RUN_KEY = 'wildchorus_run_v3';
const fresh = () => ({
  renown: 0, meta: {}, codex: {}, asc: 0, maxAsc: 0, starters: ['cindkit', 'sproutle', 'zapkit'], look: 0,
  stats: { runs: 0, wins: 0, bestZone: 0, caught: 0, battles: 0, renown: 0 },
  opts: { sfx: true, music: true, shake: true, bloom: true, haptics: true, speed: 1, lowRes: false, names: true }, seenHelp: false,
});
export let save = fresh();
export function loadSave() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw), f = fresh(); save = { ...f, ...d, stats: { ...f.stats, ...d.stats }, opts: { ...f.opts, ...d.opts } }; } } catch (e) { /* storage unavailable: a fresh profile */ }
  return save;
}
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
export function resetSave() { save = fresh(); persist(); clearRun(); }
export const metaLvl = id => save.meta[id] || 0;
export function buyMeta(id) { const m = META.find(x => x.id === id), r = metaLvl(id); if (!m || r >= m.max || save.renown < m.cost(r)) return false; save.renown -= m.cost(r); save.meta[id] = r + 1; persist(); return true; }
// codex: { speciesId: { s: highest star seen, c: highest star owned, name } }
export function codexSeen(sp, star, name) { const c = save.codex[sp] || (save.codex[sp] = { s: 0, c: 0 }); if (name) c.n = name; if (star > c.s) { c.s = star; return true; } return false; }
export function codexCaught(sp, star, name) { const c = save.codex[sp] || (save.codex[sp] = { s: 0, c: 0 }); if (name) c.n = name; const isNew = c.c === 0; if (star > c.c) c.c = star; if (star > c.s) c.s = star; return isNew; }
export function saveRun(run) { try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch (e) { /* ignore */ } }
export function loadRun() {
  try { const raw = localStorage.getItem(RUN_KEY); if (!raw) return null; const run = JSON.parse(raw); run.relics = [...new Set((run.relics || []).map(id => RELIC_WAS[id] || id))].filter(id => RELICS[id]); return run; } catch (e) { return null; }
}
export function clearRun() { try { localStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ } }
