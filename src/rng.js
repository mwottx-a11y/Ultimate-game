// Seeded RNG (mulberry32) and helpers. Everything random in a run flows from the run seed, so runs replay.
export function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.chance = p => r() < p;
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.shuffle = arr => { const a2 = arr.slice(); for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; } return a2; };
  r.weighted = (arr, wf) => { let tot = 0; for (const x of arr) tot += Math.max(0, wf(x)); let k = r() * tot; for (const x of arr) { k -= Math.max(0, wf(x)); if (k <= 0) return x; } return arr[arr.length - 1]; };
  r.state = () => a; r.setState = s => { a = s >>> 0; };
  return r;
}
export const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const mix32 = (a, b) => { let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
