// Minimal RGBA PNG writer (node only), for contact sheets.
import zlib from 'zlib'; import fs from 'fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
export function writePng(path, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  fs.writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
export class Sheet {
  constructor(w, h, bg = [40, 60, 48]) { this.w = w; this.h = h; this.d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { this.d[i * 4] = bg[0]; this.d[i * 4 + 1] = bg[1]; this.d[i * 4 + 2] = bg[2]; this.d[i * 4 + 3] = 255; } }
  // alpha-blended; s enlarges by whole pixels
  blit(img, x0, y0, s = 1) { for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4, a = img.data[i + 3] / 255; if (!a) continue; for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) { const X = x0 + x * s + dx, Y = y0 + y * s + dy; if (X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue; const o = (Y * this.w + X) * 4; for (let k = 0; k < 3; k++) this.d[o + k] = this.d[o + k] * (1 - a) + img.data[i + k] * a; } } }
  // drawn w pixels wide (any size, area-averaged), alpha-blended
  draw(img, x0, y0, w) {
    const k = img.w / w, h = Math.round(img.h / k);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = Math.floor(y * k); sy < Math.max(Math.floor(y * k) + 1, Math.floor((y + 1) * k)); sy++) for (let sx = Math.floor(x * k); sx < Math.max(Math.floor(x * k) + 1, Math.floor((x + 1) * k)); sx++) { if (sx >= img.w || sy >= img.h) continue; const i = (sy * img.w + sx) * 4, al = img.data[i + 3] / 255; r += img.data[i] * al; g += img.data[i + 1] * al; b += img.data[i + 2] * al; a += al; n++; }
      const X = x0 + x, Y = y0 + y; if (!a || X < 0 || Y < 0 || X >= this.w || Y >= this.h) continue; const o = (Y * this.w + X) * 4, al = a / n; this.d[o] = this.d[o] * (1 - al) + r / n; this.d[o + 1] = this.d[o + 1] * (1 - al) + g / n; this.d[o + 2] = this.d[o + 2] * (1 - al) + b / n;
    }
    return h;
  }
  save(path) { writePng(path, this.w, this.h, this.d); }
}
