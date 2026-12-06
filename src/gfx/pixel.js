// The sprite rasteriser. Shapes are painted as materials in small 'art units' (a creature is 16 to 27 of them
// tall), but onto a grid many times finer, so curves come out smooth. The grid is then lit from the top left,
// given seams where one body part overlaps another, outlined in a dark shade of its own colour and averaged
// down to the atlas resolution. Creatures, people, trees and props are all drawn this way, so they share a look.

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

// materials: 1..3 are shaded ramps (body, secondary, accent); 4 white; 5 ink; 6 glow (drawn unshaded, bright);
// 7 and up are further shaded ramps, cols[3], cols[4], ...
export class Px {
  constructor(w, h, k = ART) { const F = this.F = k * OS; this.k = k; this.lw = w; this.lh = h; this.w = w * F; this.h = h * F; this.m = new Uint8Array(this.w * this.h); this.p = new Uint8Array(this.w * this.h); this.part = 1; }
  next() { this.part++; return this; }
  // paint every fine pixel of the art-unit box whose centre passes the test. One art unit all round stays clear for the outline.
  fill(x0, y0, x1, y1, mat, inside) {
    const F = this.F, W = this.w, i0 = Math.max(F, Math.floor((x0 + 0.5) * F)), i1 = Math.min(W - F - 1, Math.ceil((x1 + 0.5) * F)), j0 = Math.max(F, Math.floor((y0 + 0.5) * F)), j1 = Math.min(this.h - F - 1, Math.ceil((y1 + 0.5) * F));
    for (let j = j0; j <= j1; j++) { const ly = (j + 0.5) / F - 0.5; for (let i = i0; i <= i1; i++) { if (inside((i + 0.5) / F - 0.5, ly)) { const q = j * W + i; this.m[q] = mat; this.p[q] = this.part; } } }
    return this;
  }
  // one art unit, as a soft-cornered square
  set(x, y, mat) { x = Math.round(x); y = Math.round(y); const r = 0.34, a = 0.5 - r; return this.fill(x - 0.5, y - 0.5, x + 0.5, y + 0.5, mat, (lx, ly) => { const dx = Math.max(0, Math.abs(lx - x) - a), dy = Math.max(0, Math.abs(ly - y) - a); return dx * dx + dy * dy <= r * r; }); }
  get(x, y) { const F = this.F, i = Math.floor((x + 0.5) * F), j = Math.floor((y + 0.5) * F); return i < 0 || j < 0 || i >= this.w || j >= this.h ? 0 : this.m[j * this.w + i]; }
  ell(cx, cy, rx, ry, mat) { rx = Math.max(0.5, rx) + 0.4; ry = Math.max(0.5, ry) + 0.4; return this.fill(cx - rx, cy - ry, cx + rx, cy + ry, mat, (lx, ly) => { const dx = (lx - cx) / rx, dy = (ly - cy) / ry; return dx * dx + dy * dy <= 1; }); }
  rect(x, y, w, h, mat, rad = 0.3) {
    x = Math.round(x) - 0.5; y = Math.round(y) - 0.5; w = Math.ceil(w); h = Math.ceil(h); if (w <= 0 || h <= 0) return this;
    const r = Math.min(rad, w / 2, h / 2), cx = x + w / 2, cy = y + h / 2, ax = w / 2 - r, ay = h / 2 - r;
    return this.fill(x, y, x + w, y + h, mat, (lx, ly) => { const dx = Math.max(0, Math.abs(lx - cx) - ax), dy = Math.max(0, Math.abs(ly - cy) - ay); return dx * dx + dy * dy <= r * r; });
  }
  tri(x0, y0, x1, y1, x2, y2, mat) {
    const e = 0.3, area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0), sg = area < 0 ? -1 : 1;
    const E = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]].map(([ax, ay, bx, by]) => { const l = Math.hypot(bx - ax, by - ay) || 1; return [ax, ay, (bx - ax) / l * sg, (by - ay) / l * sg]; });
    const mnx = Math.min(x0, x1, x2) - e, mxx = Math.max(x0, x1, x2) + e, mny = Math.min(y0, y1, y2) - e, mxy = Math.max(y0, y1, y2) + e;
    return this.fill(mnx, mny, mxx, mxy, mat, (lx, ly) => { if (lx < mnx || lx > mxx || ly < mny || ly > mxy) return false; for (const [ax, ay, ux, uy] of E) if (ux * (ly - ay) - uy * (lx - ax) < -e) return false; return true; });
  }
  line(x0, y0, x1, y1, mat, th = 1) {
    const r = Math.max(0.5, th * 0.55), dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
    return this.fill(Math.min(x0, x1) - r, Math.min(y0, y1) - r, Math.max(x0, x1) + r, Math.max(y0, y1) + r, mat, (lx, ly) => { const t = Math.max(0, Math.min(1, ((lx - x0) * dx + (ly - y0) * dy) / l2)), ex = lx - x0 - dx * t, ey = ly - y0 - dy * t; return ex * ex + ey * ey <= r * r; });
  }
  // repaint pixels of one material (patterns: stripes, spots, bellies). fn(xi, yi, lx, ly) gets the art unit and the
  // exact position; with dot, each art unit it accepts becomes a round spot instead of a square.
  over(only, fn, dot) { const F = this.F, W = this.w; for (let j = 0; j < this.h; j++) { const ly = (j + 0.5) / F - 0.5, yi = Math.round(ly); for (let i = 0; i < W; i++) { const q = j * W + i; if (this.m[q] !== only) continue; const lx = (i + 0.5) / F - 0.5, xi = Math.round(lx); if (dot && (lx - xi) * (lx - xi) + (ly - yi) * (ly - yi) > 0.2) continue; const v = fn(xi, yi, lx, ly); if (v) this.m[q] = v; } } return this; }
  // rub out wherever fn(lx, ly) says so
  cut(fn) { const F = this.F, W = this.w; for (let j = 0; j < this.h; j++) { const ly = (j + 0.5) / F - 0.5; for (let i = 0; i < W; i++) { const q = j * W + i; if (this.m[q] && fn((i + 0.5) / F - 0.5, ly)) this.m[q] = 0; } } return this; }
  erase(x, y) { x = Math.round(x); y = Math.round(y); return this.cut((lx, ly) => Math.abs(lx - x) <= 0.5 && Math.abs(ly - y) <= 0.5); }
  // bounding box of what was drawn, in fine pixels
  bounds() { const W = this.w; let x0 = W, y0 = this.h, x1 = -1, y1 = -1; for (let y = 0; y < this.h; y++) for (let x = 0; x < W; x++) if (this.m[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; }

  // -> { w, h, data: Uint8ClampedArray, s } cropped to the art and its outline; s is texels per art unit
  render(cols, o = {}) {
    const F = this.F, W = this.w, H = this.h, M = this.m, PT = this.p, b = this.bounds(); if (!b) return { w: 1, h: 1, data: new Uint8ClampedArray(4), s: this.k };
    const ramps = cols.map(ramp), R = m => ramps[m <= 3 ? m - 1 : m - 4] || ramps[0];
    const ow = o.outline === null ? 0 : Math.max(1, Math.round(F * (o.line ?? 0.5))), outline = rgb(o.outline ?? ramps[0][0]), glow = rgb(o.glow ?? 0xffffff);
    const tl = Math.max(1, Math.round(F * 0.8)), td = Math.max(1, Math.round(F * 0.6)), tl2 = Math.round(tl * 0.7), td2 = Math.round(td * 0.7);
    // the outline: a disc stamped round every pixel on the rim
    const edge = new Uint8Array(W * H);
    if (ow) {
      const disc = []; for (let dy = -ow; dy <= ow; dy++) for (let dx = -ow; dx <= ow; dx++) if (dx * dx + dy * dy <= ow * ow + 1) disc.push(dx, dy);
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) {
        const q = y * W + x; if (!M[q] || (M[q - 1] && M[q + 1] && M[q - W] && M[q + W])) continue;
        for (let k = 0; k < disc.length; k += 2) { const xx = x + disc[k], yy = y + disc[k + 1]; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !M[yy * W + xx]) edge[yy * W + xx] = 1; }
      }
    }
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : M[y * W + x]);
    const x0 = Math.floor(Math.max(0, b.x0 - ow) / OS) * OS, y0 = Math.floor(Math.max(0, b.y0 - ow) / OS) * OS, w = Math.ceil((Math.min(W - 1, b.x1 + ow) - x0 + 1) / OS), h = Math.ceil((Math.min(H - 1, b.y1 + ow) - y0 + 1) / OS);
    const out = new Uint8ClampedArray(w * h * 4), low = b.y0 + (b.y1 - b.y0) * 0.78;
    for (let oy = 0; oy < h; oy++) for (let ox = 0; ox < w; ox++) {
      let r = 0, g = 0, bl = 0, n = 0;
      for (let sy = 0; sy < OS; sy++) for (let sx = 0; sx < OS; sx++) {
        const x = x0 + ox * OS + sx, y = y0 + oy * OS + sy; if (x >= W || y >= H) continue;
        const q = y * W + x, m = M[q]; let c;
        if (!m) { if (!edge[q]) continue; c = outline; }
        else if (m === 4) c = WHITE; else if (m === 5) c = INK; else if (m === 6) c = glow;
        else {
          const p = PT[q], seam = (xx, yy) => { const mm = at(xx, yy); return !mm || (mm === m && PT[yy * W + xx] > p); };
          const lit = !at(x - tl, y) || !at(x, y - tl) || !at(x - tl2, y - tl2), dark = seam(x + td, y) || seam(x, y + td) || seam(x + td2, y + td2);
          let s = 2; if (dark) s = 1; else if (lit) s = 3;
          if (lit && dark) s = 2;
          if (o.ground && y > low && s > 1) s--;
          c = RGB(R(m)[s]);
        }
        r += c[0]; g += c[1]; bl += c[2]; n++;
      }
      if (n) { const i = (oy * w + ox) * 4; out[i] = r / n; out[i + 1] = g / n; out[i + 2] = bl / n; out[i + 3] = 255 * n / (OS * OS); }
    }
    return { w, h, data: out, s: this.k };
  }
}
const WHITE = [255, 255, 255], INK = [20, 16, 31], rgbCache = new Map();
const RGB = c => { let v = rgbCache.get(c); if (!v) { v = rgb(c); rgbCache.set(c, v); } return v; };
