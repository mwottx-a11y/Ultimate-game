// Procedural creatures. A species is a body plan, three colours and a handful of features. The game shows form 1
// only, at three sizes (stars make a creature bigger, not different; see atlas.monSp). The plans can still draw the
// two larger forms a species once evolved into (more horns, wings, crests): unused, and kept.
// Everything is seeded by the species, so a creature looks the same on every device and in every run.
import { rng } from '../rng.js';
import { Px, shiftHue, mixCol, zig } from './pixel.js';
import { ELEM } from '../data/core.js';

export const SIZE = [0, 16, 21, 27];        // how tall each form stands, in art units

function eyes(g, cx, y, dx, style, s) {
  const big = s >= 2 ? 1 : 0;
  if (style === 'one') { const rr = 1.5 + 0.5 * s; g.next().ell(cx, y, rr, rr, 4); g.ell(cx, y, 0.5 + 0.25 * s, 0.6 + 0.3 * s, 5); g.set(cx - 1, y - 1, 4); return; }
  for (const sg of [-1, 1]) {
    const x = Math.round(cx + sg * dx - (sg > 0 ? 0 : 1)), yy = Math.round(y);
    if (style === 'dot') { g.rect(x + (sg > 0 ? 0 : 1) - (big && sg < 0 ? 1 : 0), yy, 1 + big, 2, 5); }
    else if (style === 'glow') { g.rect(x, yy, 2, 1 + big, 6); if (s === 3) g.set(x + (sg > 0 ? 1 : 0), yy - 1, 5); }
    else if (style === 'many') { g.set(x, yy, 5); g.set(x + 1, yy + 1, 5); g.set(x + (sg > 0 ? 2 : -1), yy - 1, 5); if (s >= 2) g.set(x + (sg > 0 ? 2 : -1), yy + 2, 5); }
    else {                                             // cute, growing fiercer
      g.rect(x, yy, 2, 2 + big, 5); g.set(x + (sg > 0 ? 0 : 1), yy, 4);
      if (s === 3) { g.set(x + (sg > 0 ? 1 : 0), yy - 1, 5); g.set(x + (sg > 0 ? 2 : -1), yy - 2, 5); }
    }
  }
}
function ears(g, cx, hy, hr, k, type, s) {
  if (type === 'none' || !type) return;
  for (const sg of [-1, 1]) {
    g.next();
    if (type === 'point') { g.tri(cx + sg * hr * 0.35, hy - k * 0.1, cx + sg * hr * 1.08, hy - k * (0.3 + 0.03 * s), cx + sg * hr * 1.02, hy + k * 0.02, 1); g.line(cx + sg * hr * 0.82, hy - k * 0.12, cx + sg * hr * 0.98, hy - k * 0.22, 2); }
    else if (type === 'round') { g.ell(cx + sg * hr * 0.82, hy - k * 0.2, k * 0.095, k * 0.095, 1); g.ell(cx + sg * hr * 0.82, hy - k * 0.19, k * 0.045, k * 0.045, 2); }
    else if (type === 'long') { g.ell(cx + sg * hr * 0.72, hy - k * 0.3, k * 0.07, k * 0.19, 1); g.line(cx + sg * hr * 0.72, hy - k * 0.4, cx + sg * hr * 0.72, hy - k * 0.2, 2); }
  }
}
function horns(g, cx, y, spread, k, n, s) {
  if (!n) return; g.next(); const len = k * (0.1 + 0.05 * s);
  if (n === 1) { g.tri(cx - 1, y, cx + 1, y, cx, y - len * 1.3, 3); return; }
  for (const sg of [-1, 1]) g.tri(cx + sg * spread * 0.5, y, cx + sg * spread * 1.0, y + 1, cx + sg * spread * 1.35, y - len, 3);
}
function tail(g, x, y, k, type, s) {
  if (!type || type === 'none') return; g.next();
  if (type === 'bush') { g.ell(x + k * 0.06, y - k * 0.06, k * 0.11, k * 0.15, 1); g.ell(x + k * 0.09, y - k * 0.14, k * 0.06, k * 0.07, 2); }
  else if (type === 'thin') { g.line(x - k * 0.06, y + k * 0.1, x + k * 0.1, y, 1, 1.6); g.line(x + k * 0.1, y, x + k * 0.12, y - k * 0.16, 1, 1.4); g.ell(x + k * 0.12, y - k * 0.2, 1.2, 1.2, 3); }
  else if (type === 'flame') { g.line(x - k * 0.08, y + k * 0.1, x + k * 0.08, y, 1, 1.6); g.ell(x + k * 0.1, y - k * 0.1, k * 0.09, k * 0.12, 3); g.ell(x + k * 0.1, y - k * 0.06, k * 0.045, k * 0.07, 6); g.set(x + k * 0.1, y - k * 0.24, 3); }
  else if (type === 'bolt') { g.line(x - k * 0.06, y + k * 0.08, x + k * 0.08, y - k * 0.02, 3, 1.5); g.line(x + k * 0.08, y - k * 0.02, x + k * 0.02, y - k * 0.12, 3, 1.5); g.line(x + k * 0.02, y - k * 0.12, x + k * 0.14, y - k * 0.24, 3, 1.5); }
}
function wings(g, cx, y, k, size) {
  for (const sg of [-1, 1]) { g.next(); const w = k * (0.2 + 0.09 * size), h = k * (0.16 + 0.08 * size); g.tri(cx + sg * k * 0.12, y, cx + sg * (k * 0.14 + w), y - h, cx + sg * (k * 0.12 + w * 0.9), y + h * 0.5, 2); g.line(cx + sg * k * 0.14, y, cx + sg * (k * 0.14 + w), y - h, 3); g.line(cx + sg * k * 0.16, y + 1, cx + sg * (k * 0.12 + w * 0.8), y + h * 0.2, 3); }
}
function crest(g, cx, y, k, s) { g.next(); for (let i = -1; i <= 1; i++) g.tri(cx + i * k * 0.08 - 1, y, cx + i * k * 0.08 + 1, y, cx + i * k * 0.12, y - k * (0.1 + 0.04 * s) * (i === 0 ? 1.3 : 1), 3); }
function pattern(g, cx, k, type, r) {
  // (xi, yi) is the art unit, (x, y) the exact spot: the second pair is what keeps a pattern smooth
  if (type === 'stripes') g.over(1, (xi, yi, x, y) => { const d = Math.abs(x - cx), v = (((y + 0.32 * d) % 3) + 3) % 3; return y > k * 0.25 && d > k * 0.05 && Math.abs(v - 1.5) < Math.min(0.55, (d - k * 0.05) * 0.4) ? 2 : 0; });
  else if (type === 'spots') { const pts = []; for (let i = 0; i < 5; i++) pts.push([cx + r.range(-0.26, 0.26) * k, r.range(0.25, 0.8) * k, r.range(0.8, 1.3)]); g.over(1, (xi, yi, x, y) => (pts.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - y) * 1.15 < p[2] * 1.25) ? 2 : 0)); }
  else if (type === 'plates') g.over(1, (xi, yi, x, y) => { if (y < k * 0.5) return 0; const row = Math.floor(y / 2.4), u = (x + (row % 2) * 1.5) / 3, fx = (u - Math.floor(u)) * 3 - 1.5, fy = y - row * 2.4; return Math.abs(Math.abs(fx) * 0.8 + fy - 1.75) < 0.24 && fy > 0.4 ? 2 : 0; });
  else if (type === 'cracks') { g.over(1, (xi, yi, x, y) => { const a = (((x + y * 0.8 + 1.2 * zig(y * 0.7)) % 6) + 6) % 6, b = (((x * 0.7 - y + 1.1 * zig(x * 0.9) + 40) % 7) + 7) % 7; return a < 0.5 || b < 0.42 ? 2 : 0; }); g.over(1, (x, y) => ((x * 3 + y * 5) % 11 === 0 || (x * 7 - y * 2 + 40) % 13 === 0 ? 6 : 0), true); }
  else if (type === 'stars') g.over(1, (x, y) => ((x * 13 + y * 7) % 17 === 0 ? 6 : 0), true);
}

const PLAN = {
  beast(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.42, hr = k * (0.3 - 0.015 * s);
    tail(g, cx + k * 0.28, k * 0.72, k, L.tail, s);
    if (L.wings) wings(g, cx, k * 0.56, k, L.wings + (s - 1) * 0.5);
    g.next().ell(cx, k * 0.72, k * (0.23 + 0.01 * s), k * 0.18, 1);
    if (L.spikes) for (let i = -2; i <= 2; i++) g.next().tri(cx + i * k * 0.11 - 1, hy - k * 0.1, cx + i * k * 0.11 + 1, hy - k * 0.1, cx + i * k * 0.13, hy - k * (0.3 + 0.02 * s) + Math.abs(i) * 1.2, i % 2 ? 2 : 3);
    for (const sg of [-1, 1]) g.next().ell(cx + sg * k * 0.17, k * 0.88, k * 0.085, k * 0.055, 1);
    if (L.pattern === 'belly') g.next().ell(cx, k * 0.76, k * 0.12, k * 0.1, 2);
    ears(g, cx, hy, hr, k, L.ears, s);
    horns(g, cx, hy - k * 0.2, hr * 0.7, k, L.horns && s >= 2 ? L.horns : 0, s);
    g.next().ell(cx, hy, hr, k * 0.225, 1);
    g.next().ell(cx, hy + k * 0.09, k * 0.12, k * 0.075, L.pattern === 'belly' || L.pattern === 'spots' ? 2 : 1);
    if (s === 3) for (const sg of [-1, 1]) g.next().tri(cx + sg * hr * 0.9, hy, cx + sg * hr * 1.35, hy + k * 0.06, cx + sg * hr * 0.9, hy + k * 0.14, L.pattern === 'belly' ? 2 : 1);   // a mane's cheek tufts
    eyes(g, cx, hy - k * 0.03, hr * 0.48, L.eyes || 'cute', s);
    g.set(cx, hy + k * 0.07, 5); if (s >= 2) { g.set(cx - 1, hy + k * 0.13, 5); g.set(cx + 1, hy + k * 0.13, 5); }
    if (L.gem) g.set(cx, hy - k * 0.14, 6);
    return { head: [cx, hy] };
  },
  bird(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.36;
    if (L.tail) { g.next(); for (let i = -1; i <= 1; i++) g.tri(cx + i * 2 - 1, k * 0.8, cx + i * 2 + 1, k * 0.8, cx + i * k * 0.12, k * 0.97, L.tail === 'flame' ? 3 : 2); }
    for (const sg of [-1, 1]) { g.next(); if (s >= 2) { g.tri(cx + sg * k * 0.16, k * 0.5, cx + sg * k * (0.36 + 0.05 * s), k * (0.36 - 0.05 * s), cx + sg * k * 0.3, k * 0.74, 2); g.line(cx + sg * k * 0.2, k * 0.52, cx + sg * k * (0.34 + 0.05 * s), k * (0.4 - 0.05 * s), 3); } else g.ell(cx + sg * k * 0.27, k * 0.6, k * 0.09, k * 0.16, 2); }
    g.next().ell(cx, k * 0.62, k * 0.24, k * 0.24, 1);
    g.next().ell(cx, k * 0.68, k * 0.15, k * 0.15, 2);
    if (L.ears === 'point') for (const sg of [-1, 1]) g.next().tri(cx + sg * k * 0.08, hy - k * 0.12, cx + sg * k * 0.22, hy - k * 0.3, cx + sg * k * 0.2, hy - k * 0.04, 1);
    if (L.crest) crest(g, cx, hy - k * 0.14, k, s);
    g.next().ell(cx, hy, k * 0.21, k * 0.18, 1);
    eyes(g, cx, hy - k * 0.03, k * 0.11, L.eyes || 'cute', s);
    g.next().tri(cx - 1.5, hy + k * 0.06, cx + 1.5, hy + k * 0.06, cx, hy + k * 0.17, 3);
    for (const sg of [-1, 1]) { g.set(cx + sg * 2, k * 0.9, 3); g.set(cx + sg * 3, k * 0.9, 3); }
    return { head: [cx, hy] };
  },
  biped(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.3;
    tail(g, cx + k * 0.22, k * 0.76, k, L.tail, s);
    if (L.wings) wings(g, cx, k * 0.5, k, L.wings + (s - 1) * 0.6);
    for (const sg of [-1, 1]) g.next().rect(cx + sg * k * 0.11 - 1, k * 0.76, 3, k * 0.16, 1).ell(cx + sg * k * 0.13, k * 0.92, k * 0.08, 1.2, 2);
    g.next().ell(cx, k * 0.62, k * 0.2, k * 0.2, 1);
    g.next().ell(cx, k * 0.65, k * 0.11, k * 0.12, 2);
    for (const sg of [-1, 1]) g.next().ell(cx + sg * k * 0.25, k * 0.58, k * 0.065, k * 0.13, 1).ell(cx + sg * k * 0.26, k * 0.69, 1.3, 1.3, 2);
    ears(g, cx, hy, k * 0.22, k, L.ears, s);
    horns(g, cx, hy - k * 0.16, k * 0.16, k, L.horns && (s >= 2 || L.horns > 1) ? L.horns : 0, s);
    g.next().ell(cx, hy, k * 0.225, k * 0.195, 1);
    eyes(g, cx, hy - k * 0.01, k * 0.1, L.eyes || 'cute', s);
    if (s >= 2) g.rect(cx - 1, hy + k * 0.1, 3, 1, 5);
    if (L.gem) g.ell(cx, k * 0.6, 1.2, 1.2, 6);
    return { head: [cx, hy] };
  },
  golem(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.24, tw = Math.round(k * 0.44);
    for (const sg of [-1, 1]) g.next().rect(cx + sg * k * 0.12 - 1.5, k * 0.74, 4, k * 0.2, 1);
    for (const sg of [-1, 1]) { g.next().rect(cx + sg * k * 0.33 - 2, k * 0.36, 4 + (s > 1 ? 1 : 0), k * 0.36, 1).ell(cx + sg * k * 0.34, k * 0.75, k * 0.09, k * 0.08, 2); if (s === 3) g.tri(cx + sg * k * 0.26, k * 0.36, cx + sg * k * 0.44, k * 0.36, cx + sg * k * 0.4, k * 0.2, 3); }
    g.next().rect(cx - tw / 2, k * 0.36, tw + 1, k * 0.4, 1); g.erase(cx - tw / 2, k * 0.36); g.erase(cx + tw / 2, k * 0.36);
    g.next().rect(cx - k * 0.13, hy - k * 0.08, Math.round(k * 0.26) + 1, k * 0.2, 1);
    horns(g, cx, hy - k * 0.08, k * 0.1, k, L.horns && s >= 2 ? L.horns : 0, s);
    eyes(g, cx, hy, k * 0.07, L.eyes || 'glow', s);
    g.next().ell(cx, k * 0.55, k * 0.07 + s * 0.3, k * 0.07 + s * 0.3, 6); g.set(cx, k * 0.55, 3);
    return { head: [cx, hy] };
  },
  ghost(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.4, bw = k * 0.27;
    if (L.crest || L.tail === 'flame') { g.next().ell(cx, hy - k * 0.26, k * 0.08, k * 0.12, 3); g.ell(cx, hy - k * 0.22, k * 0.04, k * 0.07, 6); g.set(cx + 1, hy - k * 0.4, 3); }
    horns(g, cx, hy - k * 0.2, k * 0.18, k, L.horns && s >= 2 ? 2 : 0, s);
    g.next().ell(cx, hy, bw, k * 0.26, 1); g.rect(cx - bw, hy, bw * 2 + 1, k * 0.36, 1);
    g.cut((x, y) => y > hy + k * 0.36 - 1.3 - 1.5 * zig(x * 1.6 + s));
    for (const sg of [-1, 1]) g.next().ell(cx + sg * (bw + 1.2), hy + k * 0.12, 1.6 + s * 0.4, 1.3 + s * 0.3, 1);
    g.over(1, (xi, yi, x, y) => (y > hy + k * 0.21 + 0.5 * zig(x * 1.6 + s + 1.5) ? 2 : 0));
    eyes(g, cx, hy - k * 0.03, k * 0.11, L.eyes || 'dot', s);
    if (s >= 2) g.ell(cx, hy + k * 0.12, 1.2, 1 + s * 0.3, 5);
    return { head: [cx, hy], fly: 1 };
  },
  bug(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.33;
    if (L.wings) for (const sg of [-1, 1]) { g.next().ell(cx + sg * k * 0.28, k * 0.42, k * (0.13 + 0.02 * s), k * 0.2, 2); g.ell(cx + sg * k * 0.24, k * 0.66, k * 0.1, k * 0.13, 2); g.line(cx + sg * k * 0.16, k * 0.5, cx + sg * k * 0.36, k * 0.32, 3); }
    for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) { g.next(); const y0 = k * (0.5 + i * 0.1); g.line(cx + sg * k * 0.12, y0, cx + sg * k * (0.3 + 0.02 * i), y0 + k * 0.06, 5); g.line(cx + sg * k * (0.3 + 0.02 * i), y0 + k * 0.06, cx + sg * k * (0.34 + 0.02 * i), y0 + k * 0.16, 5); }
    g.next().ell(cx, k * 0.72, k * 0.2, k * 0.19, 1);
    g.over(1, (x, y) => (y > k * 0.6 && Math.round(y) % 3 === 0 ? 2 : 0));
    g.next().ell(cx, k * 0.52, k * 0.15, k * 0.12, 1);
    for (const sg of [-1, 1]) { g.next().line(cx + sg * k * 0.07, hy - k * 0.1, cx + sg * k * 0.2, hy - k * (0.26 + 0.03 * s), 5); g.set(cx + sg * k * 0.2, hy - k * (0.27 + 0.03 * s), 3); }
    g.next().ell(cx, hy, k * 0.17, k * 0.14, 1);
    eyes(g, cx, hy - k * 0.02, k * 0.09, L.eyes || 'dot', s);
    for (const sg of [-1, 1]) g.next().tri(cx + sg * k * 0.03, hy + k * 0.1, cx + sg * k * 0.12, hy + k * 0.1, cx + sg * k * 0.05, hy + k * (0.16 + 0.02 * s), 3);
    return { head: [cx, hy], fly: L.fly };
  },
  serpent(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.26;
    g.next().line(cx + k * 0.24, k * 0.84, cx + k * 0.38, k * 0.66, 1, 2); g.ell(cx + k * 0.39, k * 0.62, 1.2, 1.2, 3);
    if (L.wings && s >= 2) wings(g, cx, k * 0.44, k, L.wings + (s - 2));
    g.next().ell(cx, k * 0.84, k * 0.31, k * 0.11, 1);
    g.next().ell(cx, k * 0.72, k * 0.23, k * 0.1, 1);
    if (s >= 2) g.next().ell(cx, k * 0.4, k * (0.15 + 0.04 * s), k * 0.17, 1);
    g.next().rect(cx - k * 0.1, hy, Math.round(k * 0.2) + 1, k * 0.44, 1);
    g.over(1, (x, y) => (Math.abs(x - cx) < k * 0.055 && y > hy + k * 0.12 && y < k * 0.68 && Math.round(y) % 2 === 0 ? 2 : 0));
    g.over(1, (x, y) => (y > k * 0.7 && (x + y) % 4 === 0 ? 2 : 0), true);
    if (L.crest) crest(g, cx, hy - k * 0.1, k, s);
    horns(g, cx, hy - k * 0.1, k * 0.14, k, L.horns && s >= 2 ? 2 : 0, s);
    g.next().ell(cx, hy, k * 0.18, k * 0.14, 1);
    eyes(g, cx, hy - k * 0.02, k * 0.09, L.eyes || 'cute', s);
    g.set(cx, hy + k * 0.1, 3); if (s >= 2) g.set(cx, hy + k * 0.14, 3);
    return { head: [cx, hy], fly: L.fly };
  },
  plant(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.62;
    for (const sg of [-1, 1]) { g.next().tri(cx + sg * k * 0.14, k * 0.62, cx + sg * k * (0.38 + 0.03 * s), k * (0.46 - 0.03 * s), cx + sg * k * 0.3, k * 0.74, 2); if (s >= 2) g.tri(cx + sg * k * 0.14, k * 0.74, cx + sg * k * 0.4, k * 0.8, cx + sg * k * 0.24, k * 0.88, 2); }
    for (const sg of [-1, 1]) g.next().ell(cx + sg * k * 0.13, k * 0.9, k * 0.08, k * 0.05, 1);
    g.next().ell(cx, hy, k * 0.24, k * 0.23, 1);
    g.over(1, (x, y) => (y > hy + k * 0.1 && (x + y * 2) % 4 === 0 ? 2 : 0), true);
    // what grows on top: a sprout, then a bud, then a bloom
    g.next().line(cx, hy - k * 0.2, cx, hy - k * 0.34, 2, 1.4);
    if (s === 1) { g.ell(cx - 2, hy - k * 0.36, 2, 1.2, 2); g.ell(cx + 2, hy - k * 0.38, 2, 1.2, 2); }
    else { const pr = k * (0.07 + 0.03 * s); for (let i = 0; i < 5 + s; i++) { const a = i / (5 + s) * 6.283 - 1.57; g.next().ell(cx + Math.cos(a) * pr, hy - k * 0.38 + Math.sin(a) * pr * 0.8, pr * 0.6, pr * 0.6, 3); } g.next().ell(cx, hy - k * 0.38, pr * 0.55, pr * 0.5, 6); }
    if (s === 3) for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) g.next().tri(cx + sg * k * 0.22, hy - k * 0.1 + i * 3, cx + sg * k * 0.22, hy - k * 0.02 + i * 3, cx + sg * k * 0.32, hy - k * 0.08 + i * 3, 3);
    eyes(g, cx, hy - k * 0.04, k * 0.1, L.eyes || 'cute', s);
    g.set(cx, hy + k * 0.08, 5);
    return { head: [cx, hy] };
  },
  fairy(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.36;
    for (const sg of [-1, 1]) { g.next().ell(cx + sg * k * 0.27, k * 0.36, k * (0.15 + 0.02 * s), k * (0.2 + 0.02 * s), 2); g.ell(cx + sg * k * 0.22, k * 0.66, k * 0.11, k * 0.12, 2); g.line(cx + sg * k * 0.12, k * 0.46, cx + sg * k * 0.36, k * 0.24, 3); g.set(cx + sg * k * 0.28, k * 0.4, 6); if (s === 3) g.ell(cx + sg * k * 0.38, k * 0.16, 1.4, 2.4, 3); }
    g.next().ell(cx, k * 0.68, k * 0.09, k * 0.15, 1); g.ell(cx, k * 0.84, 1.3, 1.6, 1);
    for (const sg of [-1, 1]) { g.next().line(cx + sg * 1.5, hy - k * 0.12, cx + sg * k * 0.14, hy - k * 0.27, 5); g.set(cx + sg * k * 0.15, hy - k * 0.29, 6); }
    g.next().ell(cx, hy, k * 0.17, k * 0.155, 1);
    eyes(g, cx, hy - k * 0.01, k * 0.085, L.eyes || 'cute', s);
    if (s >= 2) g.rect(cx - 1, k * 0.6, 3, 1, 3);
    return { head: [cx, hy], fly: 1 };
  },
  blob(g, N, L, s, r) {
    const cx = (N - 1) / 2, k = N, hy = k * 0.6;
    horns(g, cx, hy - k * 0.2, k * 0.18, k, L.horns && s >= 2 ? L.horns : 0, s);
    if (L.spikes && s >= 2) for (let i = -2; i <= 2; i++) g.next().tri(cx + i * k * 0.1 - 1, hy - k * 0.14, cx + i * k * 0.1 + 1, hy - k * 0.14, cx + i * k * 0.12, hy - k * 0.3 + Math.abs(i) * 1.2, 3);
    g.next().ell(cx, k * 0.72, k * (0.3 + 0.01 * s), k * 0.2, 1);
    g.next().ell(cx, hy, k * 0.24, k * 0.22, 1);
    g.over(1, (xi, yi, x, y) => (y > k * 0.79 + 0.45 * zig(x * 1.3) ? 2 : 0));
    for (const sg of [-1, 1]) if (s >= 2) g.next().ell(cx + sg * k * 0.33, k * 0.74, k * 0.06, k * 0.09, 1);
    g.ell(cx - k * 0.1, hy - k * 0.12, 1.3, 1, 4);
    eyes(g, cx, hy - k * 0.01, k * 0.11, L.eyes || 'cute', s);
    g.rect(cx - 1, hy + k * 0.12, 2 + (s > 1 ? 1 : 0), 1, 5);
    if (L.gem) { g.next().ell(cx, hy - k * 0.24, 1.3 + s * 0.3, 1.5 + s * 0.4, 6); g.set(cx, hy - k * 0.24, 3); }
    return { head: [cx, hy], fly: L.fly };
  },
};

// -> { w, h, data, fly } for one form of a species. o: { aspect: elem, shiny }
export function drawCreature(sp, star, o = {}) {
  const N = SIZE[star], g = new Px(N + 2, N + 2, o.k || 6), r = rng((sp.seed ^ 0x51ed) >>> 0), L = sp.look || {};
  const info = (PLAN[sp.plan] || PLAN.blob)(g, N, L, star, r) || {};
  if (L.pattern && L.pattern !== 'belly') pattern(g, (N - 1) / 2, N, L.pattern, r);
  let col = sp.col.slice();
  if (o.aspect) { const a = ELEM[o.aspect].c; col = [mixCol(col[0], a, 0.28), a, mixCol(a, 0xffffff, 0.45)]; }
  if (o.shiny) col = [shiftHue(col[0], 140), shiftHue(col[1], 140), 0xfff7c8];
  const out = g.render(col, { glow: o.aspect ? mixCol(ELEM[o.aspect].c, 0xffffff, 0.6) : mixCol(col[2], 0xffffff, 0.55), ground: true });
  out.fly = !!(info.fly || L.fly);
  return out;
}
