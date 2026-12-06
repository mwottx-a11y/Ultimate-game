// A tiny pixel-art rasteriser. Shapes are painted as materials into a small grid; the grid is then lit from
// the top left, given seams where one body part overlaps another, and outlined in a dark shade of its own
// colour. Creatures, trees, rocks and props are all drawn this way, so everything shares one look.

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

// materials: 1..3 are shaded ramps (body, secondary, accent); 4 white; 5 ink; 6 glow (drawn unshaded, bright)
export class Px {
  constructor(w, h) { this.w = w; this.h = h; this.m = new Uint8Array(w * h); this.p = new Uint8Array(w * h); this.part = 1; this.flat = new Uint8Array(w * h); }
  next() { this.part++; return this; }
  set(x, y, mat) { x = Math.round(x); y = Math.round(y); if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) return; const k = y * this.w + x; this.m[k] = mat; this.p[k] = this.part; }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.m[y * this.w + x]; }
  ell(cx, cy, rx, ry, mat) { rx = Math.max(0.5, rx); ry = Math.max(0.5, ry); for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) { const dx = (x - cx) / rx, dy = (y - cy) / ry; if (dx * dx + dy * dy <= 1.0) this.set(x, y, mat); } return this; }
  rect(x, y, w, h, mat) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(Math.round(x) + i, Math.round(y) + j, mat); return this; }
  tri(x0, y0, x1, y1, x2, y2, mat) {
    const mnx = Math.floor(Math.min(x0, x1, x2)), mxx = Math.ceil(Math.max(x0, x1, x2)), mny = Math.floor(Math.min(y0, y1, y2)), mxy = Math.ceil(Math.max(y0, y1, y2)), e = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    for (let y = mny; y <= mxy; y++) for (let x = mnx; x <= mxx; x++) { const a = e(x0, y0, x1, y1, x, y), b = e(x1, y1, x2, y2, x, y), c = e(x2, y2, x0, y0, x, y); if ((a >= -0.5 && b >= -0.5 && c >= -0.5) || (a <= 0.5 && b <= 0.5 && c <= 0.5)) this.set(x, y, mat); }
    return this;
  }
  line(x0, y0, x1, y1, mat, th = 1) { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2)); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (th <= 1) this.set(x, y, mat); else this.ell(x, y, th / 2, th / 2, mat); } return this; }
  // paint over existing pixels of one material only (patterns: stripes, spots, bellies)
  over(only, fn) { for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) { const k = y * this.w + x; if (this.m[k] === only) { const v = fn(x, y); if (v) this.m[k] = v; } } return this; }
  erase(x, y) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.m[y * this.w + x] = 0; }
  // mark pixels that should not be shaded (eyes, glows)
  // bounding box of what was drawn
  bounds() { let x0 = this.w, y0 = this.h, x1 = -1, y1 = -1; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.m[y * this.w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : { x0, y0, x1, y1 }; }

  // -> { w, h, data: Uint8ClampedArray } cropped to the art plus a one-pixel outline
  render(cols, o = {}) {
    const R = [null, ramp(cols[0]), ramp(cols[1] ?? cols[0]), ramp(cols[2] ?? cols[0])], b = this.bounds(); if (!b) return { w: 1, h: 1, data: new Uint8ClampedArray(4) };
    const ox = b.x0 - 1, oy = b.y0 - 1, w = b.x1 - b.x0 + 3, h = b.y1 - b.y0 + 3, out = new Uint8ClampedArray(w * h * 4), W = this.w;
    const outline = o.outline ?? R[1][0], glow = o.glow ?? 0xffffff, M = (x, y) => this.get(x, y), P = (x, y) => (x < 0 || y < 0 || x >= W || y >= this.h ? 0 : this.p[y * W + x]);
    const put = (x, y, c, a = 255) => { const i = (y * w + x) * 4, [r, g, bl] = rgb(c); out[i] = r; out[i + 1] = g; out[i + 2] = bl; out[i + 3] = a; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x + ox, gy = y + oy, m = M(gx, gy);
      if (!m) { if (o.outline !== null && (M(gx - 1, gy) || M(gx + 1, gy) || M(gx, gy - 1) || M(gx, gy + 1))) put(x, y, outline); continue; }
      if (m === 4) { put(x, y, 0xffffff); continue; } if (m === 5) { put(x, y, 0x14101f); continue; } if (m === 6) { put(x, y, glow); continue; }
      const p = P(gx, gy), seam = (xx, yy) => { const mm = M(xx, yy); return !mm || (mm === m && P(xx, yy) > p); }, open = (xx, yy) => !M(xx, yy);
      const lit = open(gx - 1, gy) || open(gx, gy - 1), dark = seam(gx + 1, gy) || seam(gx, gy + 1);
      let s = 2; if (dark) s = 1; else if (lit) s = 3;
      if (lit && dark) s = 2;
      if (o.ground && gy > b.y0 + (b.y1 - b.y0) * 0.78 && s > 1) s--;
      put(x, y, R[m][s]);
    }
    return { w, h, data: out };
  }
}
