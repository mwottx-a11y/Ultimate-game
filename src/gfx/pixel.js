// The sprite rasteriser. Shapes are painted as materials in small 'art units' (a creature is 16 to 27 of them
// tall), but onto a grid many times finer, so edges come out clean. Every shape is a small faceted solid: an
// 'ellipse' is a cut stone of eight or ten sides, a box has bevelled edges, a triangle is a low pyramid. Each
// facet takes one flat tone from the angle it makes with a lamp up and to the left, parts in front drop a hard
// shadow on those behind, and the whole is edged with one thin dark line and averaged down to the atlas
// resolution. Creatures, people, trees and props are all drawn this way, so they share a look.

export const rgb = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const toHex = (r, g, b) => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
export function toHsl(c) {
  let [r, g, b] = rgb(c); r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return [h, s, l];
}
export function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
const toward = (h, target, amt) => { let d = ((target - h + 540) % 360) - 180; return h + Math.max(-amt, Math.min(amt, d)); };
// four shades of a colour: shadows lean to violet, lights to yellow, as hand-pixelled art does
export function ramp(c) {
  const [h, s, l] = toHsl(c);
  return [fromHsl(toward(h, 265, 26), Math.min(1, s * 1.1 + 0.05), l * 0.42), fromHsl(toward(h, 265, 12), s, l * 0.72), c, fromHsl(toward(h, 55, 12), s * 0.9, l + (1 - l) * 0.38)];
}
export const shiftHue = (c, d) => { const [h, s, l] = toHsl(c); return fromHsl(h + d, s, l); };
export const mixCol = (a, b, k) => { const A = rgb(a), B = rgb(b); return toHex(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k); };

export const ART = 4;          // atlas texels per art unit: the one number that sets how sharp the sprites are
const OS = 2;                  // shapes are drawn OS times finer than that and averaged down, for clean edges

// the lamp, and the tone (1..255) of a facet whose normal is (nx, ny, nz); y runs down the image, z toward the viewer
const LX = -0.5, LY = -0.62, LZ = 0.605;
const tone = (nx, ny, nz) => 1 + Math.round(254 * Math.max(0, Math.min(1, nx * LX + ny * LY + nz * LZ)));
const FLAT = tone(0, 0, 1), tilt = (x, y, deg) => { const a = deg * Math.PI / 180; return tone(x * Math.sin(a), y * Math.sin(a), Math.cos(a)); };
// a cut stone seen from above: n sides (one of them level along the top), a flat table, and two rings of facets
const stones = {};
function stone(n) {
  if (stones[n]) return stones[n];
  const x = [], y = [], t1 = [], t2 = [], a = (1 + Math.cos(Math.PI / n)) / 2;
  for (let i = 0; i < n; i++) { const az = -Math.PI / 2 + i * 2 * Math.PI / n; x.push(Math.cos(az)); y.push(Math.sin(az)); t1.push(tilt(x[i], y[i], 34)); t2.push(tilt(x[i], y[i], 63)); }
  return (stones[n] = { n, x, y, t1, t2, a, out2: (a / Math.cos(Math.PI / n)) ** 2 });
}
// a triangle wave with the period and swing of a sine: what a wavy edge becomes when everything is cut straight
export const zig = x => Math.asin(Math.sin(x)) * 2 / Math.PI;

// materials: 1..3 are shaded ramps (body, secondary, accent); 4 white; 5 ink; 6 glow (drawn unshaded, bright);
// 7 and up are further shaded ramps, cols[3], cols[4], ...
export class Px {
  constructor(w, h, k = ART) { const F = this.F = k * OS; this.k = k; this.lw = w; this.lh = h; this.w = w * F; this.h = h * F; this.m = new Uint8Array(this.w * this.h); this.p = new Uint8Array(this.w * this.h); this.l = new Uint8Array(this.w * this.h); this.part = 1; }
  next() { this.part++; return this; }
  // paint every fine pixel of the art-unit box whose centre passes the test. The test answers 0 (outside), true
  // (inside, facing the viewer) or the tone of the facet the pixel lies on. One art unit all round stays clear for the outline.
  fill(x0, y0, x1, y1, mat, inside) {
    const F = this.F, W = this.w, i0 = Math.max(F, Math.floor((x0 + 0.5) * F)), i1 = Math.min(W - F - 1, Math.ceil((x1 + 0.5) * F)), j0 = Math.max(F, Math.floor((y0 + 0.5) * F)), j1 = Math.min(this.h - F - 1, Math.ceil((y1 + 0.5) * F));
    for (let j = j0; j <= j1; j++) { const ly = (j + 0.5) / F - 0.5; for (let i = i0; i <= i1; i++) { const v = inside((i + 0.5) / F - 0.5, ly); if (v) { const q = j * W + i; this.m[q] = mat; this.p[q] = this.part; this.l[q] = v === true ? FLAT : v; } } }
    return this;
  }
  // one art unit, square
  set(x, y, mat) { x = Math.round(x); y = Math.round(y); return this.fill(x - 0.5, y - 0.5, x + 0.5, y + 0.5, mat, (lx, ly) => Math.abs(lx - x) <= 0.5 && Math.abs(ly - y) <= 0.5); }
  get(x, y) { const F = this.F, i = Math.floor((x + 0.5) * F), j = Math.floor((y + 0.5) * F); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.m[j * this.w + i]; }
  // an 'ellipse': a many-sided stone that fills about the same space
  ell(cx, cy, rx, ry, mat) {
    rx = Math.max(0.5, rx) + 0.4; ry = Math.max(0.5, ry) + 0.4;
    const big = (rx + ry) / 2, S = stone(big < 1.5 ? 6 : big < 5 ? 8 : 10), n = S.n, X = S.x, Y = S.y, a = S.a, small = big < 2.4;
    return this.fill(cx - rx * 1.1, cy - ry * 1.1, cx + rx * 1.1, cy + ry * 1.1, mat, (lx, ly) => {
      const u = (lx - cx) / rx, v = (ly - cy) / ry; if (u * u + v * v > S.out2) return 0;
      let best = -2, bi = 0; for (let i = 0; i < n; i++) { const d = u * X[i] + v * Y[i]; if (d > best) { best = d; bi = i; } }
      if (best > a) return 0; const rho = best / a;
      return small ? (rho < 0.45 ? FLAT : S.t2[bi]) : rho < 0.36 ? FLAT : rho < 0.7 ? S.t1[bi] : S.t2[bi];
    });
  }
  // a box with bevelled edges; cut > 0 takes a straight slice off each corner
  rect(x, y, w, h, mat, cut = 0) {
    x = Math.round(x) - 0.5; y = Math.round(y) - 0.5; w = Math.ceil(w); h = Math.ceil(h); if (w <= 0 || h <= 0) return this;
    const r = Math.min(cut, w / 2, h / 2), cx = x + w / 2, cy = y + h / 2, ax = w / 2 - r, ay = h / 2 - r, b = Math.min(0.9, w * 0.26, h * 0.26);
    return this.fill(x, y, x + w, y + h, mat, (lx, ly) => {
      const ex = w / 2 - Math.abs(lx - cx), ey = h / 2 - Math.abs(ly - cy); if (ex < 0 || ey < 0) return 0;
      if (r && Math.max(0, Math.abs(lx - cx) - ax) + Math.max(0, Math.abs(ly - cy) - ay) > r) return 0;
      return Math.min(ex, ey) > b ? FLAT : ex < ey ? (lx < cx ? BEV[0] : BEV[1]) : ly < cy ? BEV[2] : BEV[3];
    });
  }
  // a low pyramid: three facets meeting over the middle
  tri(x0, y0, x1, y1, x2, y2, mat) {
    const e = 0.2, area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0), sg = area < 0 ? -1 : 1;
    const E = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]].map(([ax, ay, bx, by]) => { const l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l * sg, uy = (by - ay) / l * sg; return [ax, ay, ux, uy, tilt(uy, -ux, 50)]; });
    const mnx = Math.min(x0, x1, x2) - e, mxx = Math.max(x0, x1, x2) + e, mny = Math.min(y0, y1, y2) - e, mxy = Math.max(y0, y1, y2) + e;
    return this.fill(mnx, mny, mxx, mxy, mat, (lx, ly) => { if (lx < mnx || lx > mxx || ly < mny || ly > mxy) return 0; let near = 1e9, t = FLAT; for (const [ax, ay, ux, uy, tn] of E) { const d = ux * (ly - ay) - uy * (lx - ax); if (d < -e) return 0; if (d < near) { near = d; t = tn; } } return t; });
  }
  // a bar with square ends and a ridge down its middle
  line(x0, y0, x1, y1, mat, th = 1) {
    const r = Math.max(0.5, th * 0.55), l = Math.hypot(x1 - x0, y1 - y0) || 1e-6, dx = (x1 - x0) / l, dy = (y1 - y0) / l, cap = r * 0.7, ta = tilt(-dy, dx, 46), tb = tilt(dy, -dx, 46);
    return this.fill(Math.min(x0, x1) - r - cap, Math.min(y0, y1) - r - cap, Math.max(x0, x1) + r + cap, Math.max(y0, y1) + r + cap, mat, (lx, ly) => { const al = (lx - x0) * dx + (ly - y0) * dy, pe = (ly - y0) * dx - (lx - x0) * dy; return al < -cap || al > l + cap || Math.abs(pe) > r ? 0 : pe > 0 ? ta : tb; });
  }
  // repaint pixels of one material (patterns: stripes, spots, bellies). fn(xi, yi, lx, ly) gets the art unit and the
  // exact position; with dot, each art unit it accepts becomes a small diamond instead of a square.
  over(only, fn, dot) { const F = this.F, W = this.w; for (let j = 0; j < this.h; j++) { const ly = (j + 0.5) / F - 0.5, yi = Math.round(ly); for (let i = 0; i < W; i++) { const q = j * W + i; if (this.m[q] !== only) continue; const lx = (i + 0.5) / F - 0.5, xi = Math.round(lx); if (dot && Math.abs(lx - xi) + Math.abs(ly - yi) > 0.52) continue; const v = fn(xi, yi, lx, ly); if (v) this.m[q] = v; } } return this; }
  // rub out wherever fn(lx, ly) says so
  cut(fn) { const F = this.F, W = this.w; for (let j = 0; j < this.h; j++) { const ly = (j + 0.5) / F - 0.5; for (let i = 0; i < W; i++) { const q = j * W + i; if (this.m[q] && fn((i + 0.5) / F - 0.5, ly)) this.m[q] = 0; } } return this; }
  erase(x, y) { x = Math.round(x); y = Math.round(y); return this.cut((lx, ly) => Math.abs(lx - x) <= 0.5 && Math.abs(ly - y) <= 0.5); }
  // bounding box of what was drawn, in fine pixels
  bounds() { const W = this.w; let x0 = W, y0 = this.h, x1 = -1, y1 = -1; for (let y = 0; y < this.h; y++) for (let x = 0; x < W; x++) if (this.m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; }

  // -> { w, h, data: Uint8ClampedArray, s } cropped to the art and its outline; s is texels per art unit
  render(cols, o = {}) {
    const F = this.F, W = this.w, H = this.h, M = this.m, PT = this.p, LT = this.l, b = this.bounds(); if (!b) return { w: 1, h: 1, data: new Uint8ClampedArray(4), s: this.k };
    const ramps = cols.map(c => ramp(c).map(rgb)), R = m => ramps[m <= 3 ? m - 1 : m - 4] || ramps[0];
    const ow = o.outline === null ? 0 : Math.max(1, Math.round(F * (o.line ?? 0.2))), outline = rgb(o.outline ?? mixCol(ramp(cols[0])[0], 0x14101f, 0.5)), glow = rgb(o.glow ?? 0xffffff);
    const td = Math.max(1, Math.round(F * 0.55)), cw = Math.max(1, Math.round(F * 0.1));
    // the outline: one thin line, square at the corners
    const edge = new Uint8Array(W * H);
    if (ow) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
      const q = y * W + x; if (!M[q] || (M[q - 1] && M[q + 1] && M[q - W] && M[q + W])) continue;
      for (let dy = -ow; dy <= ow; dy++) for (let dx = -ow; dx <= ow; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !M[yy * W + xx]) edge[yy * W + xx] = 1; }
    }
    const x0 = Math.floor(Math.max(0, b.x0 - ow) / OS) * OS, y0 = Math.floor(Math.max(0, b.y0 - ow) / OS) * OS, w = Math.ceil((Math.min(W - 1, b.x1 + ow) - x0 + 1) / OS), h = Math.ceil((Math.min(H - 1, b.y1 + ow) - y0 + 1) / OS);
    const out = new Uint8ClampedArray(w * h * 4), low = b.y0 + (b.y1 - b.y0) * 0.8, kz = LZ * 255;
    // is the pixel there part of something drawn later, that is, in front?
    const front = (xx, yy, p) => xx >= 0 && yy >= 0 && xx < W && yy < H && M[yy * W + xx] !== 0 && PT[yy * W + xx] > p;
    for (let oy = 0; oy < h; oy++) for (let ox = 0; ox < w; ox++) {
      let r = 0, g = 0, bl = 0, n = 0;
      for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) {
        const x = x0 + ox * OS + sx, y = y0 + oy * OS + sy; if (x >= W || y >= H) continue;
        const q = y * W + x, m = M[q];
        if (!m) { if (!edge[q]) continue; r += outline[0]; g += outline[1]; bl += outline[2]; n++; continue; }
        if (m === 4 || m === 5 || m === 6) { const c = m === 4 ? WHITE : m === 5 ? INK : glow; r += c[0]; g += c[1]; bl += c[2]; n++; continue; }
        // tone -> a place on the ramp: 0 deepest shade, 2 the colour itself (a face turned to the viewer), 3 the highlight
        const p = PT[q], l = LT[q]; let s = l <= kz ? 0.85 + 1.15 * l / kz : 2 + (l - kz) / (255 - kz);
        if (front(x - td, y - td, p) || front(x - td, y, p) || front(x, y - td, p)) s -= 0.75;                    // in the shadow of what stands in front
        else if (front(x + cw, y, p) || front(x, y + cw, p)) s -= 0.9;                                            // a crease where two parts meet
        if (o.ground && y > low) s -= 0.4;
        s = s < 0 ? 0 : s > 3 ? 3 : s;
        const i0 = s >= 3 ? 2 : Math.floor(s), f = s - i0, A = R(m)[i0], B = R(m)[i0 + 1];
        r += A[0] + (B[0] - A[0]) * f; g += A[1] + (B[1] - A[1]) * f; bl += A[2] + (B[2] - A[2]) * f; n++;
      }
      if (n) { const i = (oy * w + ox) * 4; out[i] = r / n; out[i + 1] = g / n; out[i + 2] = bl / n; out[i + 3] = 255 * n / (OS * OS); }
    }
    return { w, h, data: out, s: this.k };
  }
}
const BEV = [tilt(-1, 0, 52), tilt(1, 0, 52), tilt(0, -1, 52), tilt(0, 1, 52)];
const WHITE = [255, 255, 255], INK = [20, 16, 31];
