// Overworld maps. A zone is a wood with a road through it: a chain of clearings from the trailhead at the
// bottom to the warden's glade at the top, with side glades for chests and shrines. Built from a seed.
import { rng } from '../rng.js';

export const T = { GRASS: 0, PATH: 1, TALL: 2, TREE: 3, WATER: 4, ROCK: 5, FLOWER: 6 };
export const MAP_W = 25, MAP_H = 43;
export const walkable = t => t === T.GRASS || t === T.PATH || t === T.TALL || t === T.FLOWER;

export const BIOMES = {
  meadow: { name: 'Whisperwood', elems: ['nature', 'volt'], g1: 0x5a9a4a, g2: 0x4c8a42, path: 0xcdb27a, tall: 0x2f7a3a, water: 0x3b8ad0, floor: 0x2c5a32, fog: 0x16261c, acc: 0xc8f08a, tree: 'tree', rock: 'rock', mote: 0xfff7a8, sky: 0x9ad4f6 },
  ember: { name: 'Cinder Reach', elems: ['fire', 'steel'], g1: 0x8a5a44, g2: 0x7a4c3a, path: 0x4a3a3a, tall: 0xb0562a, water: 0xff7a2a, floor: 0x3a2622, fog: 0x1f0f0c, acc: 0xff9a4d, tree: 'deadtree', rock: 'basalt', mote: 0xff9a4d, sky: 0xff9a6a, lava: true },
  tundra: { name: 'Hushed Tundra', elems: ['frost', 'arcane'], g1: 0xdce8f2, g2: 0xc8d8ea, path: 0x9ab0c8, tall: 0x8ac0e0, water: 0x4a9ad8, floor: 0x7a94b0, fog: 0x1a2438, acc: 0xc8f4ff, tree: 'pine', rock: 'icerock', mote: 0xffffff, sky: 0xc8e4ff },
  mesa: { name: 'Stormspire Mesa', elems: ['volt', 'steel'], g1: 0xb89a5a, g2: 0xa88a50, path: 0xe0cc94, tall: 0x8a9a3a, water: 0x3b6ad0, floor: 0x6a5a3a, fog: 0x1c1a2a, acc: 0xffe14d, tree: 'spire', rock: 'rock', mote: 0xffe14d, sky: 0x8a9ad8 },
  hollow: { name: 'The Hollow', elems: ['void', 'arcane'], g1: 0x4a3a6b, g2: 0x3f3060, path: 0x7a6a9a, tall: 0x6a3a9a, water: 0x9a3ad8, floor: 0x241a3a, fog: 0x0d0818, acc: 0xff8ad8, tree: 'crystaltree', rock: 'crystal', mote: 0xff8ad8, sky: 0x4a2a7a },
};
export const BIOME_IDS = Object.keys(BIOMES);

export function buildMap(seed) {
  const r = rng(seed), W = MAP_W, H = MAP_H, t = new Uint8Array(W * H).fill(T.TREE);
  const idx = (x, y) => y * W + x, inb = (x, y) => x >= 2 && y >= 2 && x < W - 2 && y < H - 2;
  const set = (x, y, v, only) => { x = Math.round(x); y = Math.round(y); if (!inb(x, y)) return; const k = idx(x, y); if (only !== undefined && t[k] !== only) return; t[k] = v; };
  const blob = (cx, cy, rad, v, only) => { const ph = r() * 6.28, a1 = r.range(0.1, 0.25), a2 = r.range(0.05, 0.15); for (let y = Math.floor(cy - rad - 1); y <= cy + rad + 1; y++) for (let x = Math.floor(cx - rad - 1); x <= cx + rad + 1; x++) { const dx = x - cx, dy = y - cy, a = Math.atan2(dy, dx), rr = rad * (1 + a1 * Math.sin(a * 3 + ph) + a2 * Math.sin(a * 5 - ph)); if (dx * dx + dy * dy <= rr * rr) set(x, y, v, only); } };
  // the chain of clearings
  const N = 5, main = [], side = [];
  for (let i = 0; i < N; i++) main.push({ x: Math.round(W / 2 + (i === 0 || i === N - 1 ? 0 : r.range(-4.5, 4.5))), y: Math.round(H - 6 - i * (H - 12) / (N - 1)), rad: i === 0 ? 3 : i === N - 1 ? 3.6 : r.range(3.2, 4.2), main: true, i });
  let flip = r.chance(0.5) ? 1 : -1;
  for (const i of [1, 2, 3, r.int(1, 3)]) { const m = main[i]; flip = -flip; const x = Math.max(5, Math.min(W - 6, Math.round(m.x + flip * r.range(7, 9.5)))), y = Math.round(m.y + r.range(-3.5, 3.5)); if (side.some(s => Math.hypot(s.x - x, s.y - y) < 6)) continue; side.push({ x, y, rad: r.range(2.4, 3.1), main: false, link: i }); }
  for (const m of [...main, ...side]) blob(m.x, m.y, m.rad, T.GRASS);
  // roads: up, across, up (so they read as routes, not diagonals)
  const corridors = [];
  const road = (a, b, wide) => {
    const cells = [], put = (x, y, horiz) => { set(x, y, T.PATH); if (wide) set(x + (horiz ? 0 : 1), y + (horiz ? 1 : 0), T.PATH); cells.push({ x, y }); };
    let x = a.x, y = a.y; const midY = Math.round((a.y + b.y) / 2 + r.range(-1, 1));
    if (Math.abs(b.y - a.y) >= Math.abs(b.x - a.x)) { while (y !== midY) { put(x, y, false); y += Math.sign(midY - y); } while (x !== b.x) { put(x, y, true); x += Math.sign(b.x - x); } while (y !== b.y) { put(x, y, false); y += Math.sign(b.y - y); } }
    else { const midX = Math.round((a.x + b.x) / 2); while (x !== midX) { put(x, y, true); x += Math.sign(midX - x); } while (y !== b.y) { put(x, y, false); y += Math.sign(b.y - y); } while (x !== b.x) { put(x, y, true); x += Math.sign(b.x - x); } }
    put(x, y, false); return cells;
  };
  for (let i = 0; i < N - 1; i++) { const cells = road(main[i], main[i + 1], true); const out = cells.filter(c => Math.hypot(c.x - main[i].x, c.y - main[i].y) > main[i].rad + 0.5 && Math.hypot(c.x - main[i + 1].x, c.y - main[i + 1].y) > main[i + 1].rad + 0.5); corridors.push({ from: i, cells: out.length ? out : [cells[cells.length >> 1]] }); }
  for (const s of side) road(main[s.link], s, false);
  // tall grass, where the wild things are
  const patches = [];
  for (const m of [...main.slice(1, N - 1), ...side]) {
    const n = m.main && m.i === 2 ? 2 : 1;
    for (let k = 0; k < n; k++) { const a = r() * 6.28, d = m.rad * r.range(0.35, 0.7), px = m.x + Math.cos(a) * d, py = m.y + Math.sin(a) * d * 0.9, pr = r.range(1.5, 2.2); blob(px, py, pr, T.TALL, T.GRASS); patches.push({ x: Math.round(px), y: Math.round(py), rad: pr, room: m }); }
  }
  // a little grass along the roads too
  for (const c of corridors.slice(0, 1)) if (c.cells.length > 4) { const p = r.pick(c.cells), sx = p.x + (r.chance(0.5) ? -2 : 3); blob(sx, p.y, 1.6, T.GRASS, T.TREE); blob(sx, p.y, 1.4, T.TALL, T.GRASS); patches.push({ x: sx, y: p.y, rad: 1.3, room: null }); }
  // ponds and rocks in the deep wood, flowers in the glades
  for (let k = 0; k < 6; k++) { const x = r.int(4, W - 5), y = r.int(4, H - 5); let ok = true; for (let dy = -4; dy <= 4 && ok; dy++) for (let dx = -4; dx <= 4; dx++) if (walkable(t[idx(x + dx, y + dy)] ?? T.TREE)) { ok = false; break; } if (ok) blob(x, y, r.range(1.6, 2.6), T.WATER, T.TREE); }
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const k = idx(x, y);
    if (t[k] === T.GRASS && r.chance(0.07)) t[k] = T.FLOWER;
    else if (t[k] === T.TREE && r.chance(0.12)) { let edge = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (walkable(t[idx(x + dx, y + dy)])) edge = true; if (edge) t[k] = T.ROCK; }
  }
  // every pack needs a home it can be reached at: snap each patch to the nearest reachable tall grass, or drop it
  const start = { x: main[0].x, y: main[0].y + 1 }, seen = new Uint8Array(W * H), q = [idx(start.x, start.y)]; seen[q[0]] = 1;
  while (q.length) { const k = q.pop(), x = k % W, y = (k / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nk = idx(x + dx, y + dy); if (!seen[nk] && walkable(t[nk])) { seen[nk] = 1; q.push(nk); } } }
  for (let i = patches.length - 1; i >= 0; i--) {
    const p = patches[i]; let best = null, bd = 99;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = p.x + dx, y = p.y + dy; if (!inb(x, y) || !seen[idx(x, y)]) continue; const d = Math.hypot(dx, dy) + (t[idx(x, y)] === T.TALL ? 0 : 2); if (d < bd) { bd = d; best = { x, y }; } }
    if (best) { p.x = best.x; p.y = best.y; } else patches.splice(i, 1);
  }
  // The phone is held sideways, so the journey runs left to right: lay the finished map on its side.
  const tw = H, th = W, tt = new Uint8Array(tw * th), turn = p => { const x = H - 1 - p.y, y = p.x; p.x = x; p.y = y; return p; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) tt[x * tw + (H - 1 - y)] = t[idx(x, y)];
  const gate = turn({ x: main[N - 1].x, y: main[N - 1].y - 1 }); turn(start);
  for (const m of [...main, ...side]) turn(m); for (const c of corridors) for (const p of c.cells) turn(p); for (const p of patches) turn(p);
  return { w: tw, h: th, t: tt, main, side, corridors, patches, start, gate };
}

// 8-way A* over walkable tiles (no corner cutting). Returns [{x, y}] excluding the start, or null.
export function findPath(map, sx, sy, tx, ty, blocked) {
  const W = map.w, H = map.h, t = map.t, ok = (x, y) => x >= 0 && y >= 0 && x < W && y < H && walkable(t[y * W + x]) && !(blocked && blocked(x, y));
  if (!ok(tx, ty) || (sx === tx && sy === ty)) return null;
  const g = new Float32Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), open = [[sx, sy, 0]]; g[sy * W + sx] = 0;
  const h = (x, y) => { const dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.41 * Math.min(dx, dy); };
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][2] < open[bi][2]) bi = i;
    const [x, y] = open.splice(bi, 1)[0], k = y * W + x;
    if (x === tx && y === ty) { const out = []; let c = k; while (c !== sy * W + sx) { out.push({ x: c % W, y: (c / W) | 0 }); c = from[c]; } return out.reverse(); }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (!ok(nx, ny)) continue;
      if (dx && dy && (!ok(x + dx, y) || !ok(x, y + dy))) continue;
      const ng = g[k] + (dx && dy ? 1.41 : 1), nk = ny * W + nx; if (ng < g[nk]) { g[nk] = ng; from[nk] = k; open.push([nx, ny, ng + h(nx, ny)]); }
    }
  }
  return null;
}
