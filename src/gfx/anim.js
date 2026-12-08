// Frames of movement. Each creature and each person has a strip in art/anim/: the same model as its single picture,
// posed and rendered several times over, side by side (tools/blender/creatures.py and things.py make them). The world
// plays them; everything else (portraits, the codex, the bench) goes on using the single picture.
//
// The strips live in a second atlas, a canvas of their own, since a fight's worth of frames would crowd the creatures
// out of the first one. A strip is fetched the first time the world asks for one of its frames, and a frame is copied
// in the first time it is drawn; until then the caller has no frame and shows the single picture instead. When the
// canvas fills it is wiped and filled again as frames are asked for, as the first atlas does with creatures.
import { tintData } from './art.js';

const STRIPS = import.meta.glob('../../art/anim/*.png', { eager: true, query: '?url', import: 'default' });
const URL_OF = {}; for (const p in STRIPS) { const m = /([a-z0-9_]+)\.png$/i.exec(p); if (m) URL_OF[m[1]] = STRIPS[p]; }
// The frames of a strip, in order. A creature: standing, two steps, striking, head down to the ground; then the same
// from behind (no grazing there). A person: standing, two steps, an arm flung out to send a creature in; then from behind.
export const MON_POSES = ['idle', 'w1', 'w2', 'atk', 'eat', 'b', 'bw1', 'bw2', 'batk'], NPC_POSES = ['idle', 'w1', 'w2', 'cmd', 'b', 'bw1', 'bw2'];
export const ANIM_IDS = Object.keys(URL_OF);
const MON_S = 10, NPC_S = 8;        // texels to the art unit, as rendered (ANIM_S in creatures.py, PEOPLE_S in things.py)
// A walk is four beats: a step, standing, the other step, standing. -> the pose at time t, or null for standing
export const stride = (t, rate = 7, back = false) => { const k = Math.floor(t * rate) & 3; return k === 0 ? (back ? 'bw1' : 'w1') : k === 2 ? (back ? 'bw2' : 'w2') : back ? 'b' : null; };

export function buildAnim(doc = typeof document !== 'undefined' ? document : null) {
  const SIZE = 2048, cv = doc.createElement('canvas'); cv.width = cv.height = SIZE;
  const ctx = cv.getContext('2d', { willReadFrequently: true }), frames = {}, strips = {}, anim = { canvas: cv, frames, size: SIZE, version: 0 };
  let cx = 2, cy = 2, rowH = 0;
  const alloc = (w, h) => {
    if (cx + w + 2 > SIZE) { cx = 2; cy += rowH + 2; rowH = 0; }
    if (cy + h + 2 > SIZE) { for (const k in frames) delete frames[k]; ctx.clearRect(0, 0, SIZE, SIZE); cx = cy = 2; rowH = 0; }
    const f = { x: cx, y: cy, w, h }; cx += w + 2; rowH = Math.max(rowH, h); return f;
  };
  // Every frame of a strip is drawn to one scale in a cell of one size, standing on the bottom edge and centred on one
  // line. Each is cut down here to what it fills, still centred on that line, so that it takes no more room than it needs.
  const strip = id => {
    let s = strips[id]; if (s) return s.cells ? s : null;
    s = strips[id] = {}; if (!URL_OF[id]) return null;
    const im = new Image(); im.src = URL_OF[id];
    im.decode().then(() => {
      const n = (id.startsWith('npc') ? NPC_POSES : MON_POSES).length, W = im.naturalWidth, h = im.naturalHeight, w = W / n, t = doc.createElement('canvas'); t.width = W; t.height = h;
      const c = t.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0); const d = c.getImageData(0, 0, W, h).data, cells = [];
      for (let k = 0; k < n; k++) {
        let top = h, half = 1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * W + k * w + x) * 4 + 3] > 8) { if (y < top) top = y; const o = Math.abs(x + 0.5 - w / 2); if (o > half) half = o; }
        const hw = Math.min(w / 2, Math.ceil(half) + 1), y0 = Math.max(0, Math.min(h - 2, top - 1)); cells.push({ x: k * w + w / 2 - hw, y: y0, w: hw * 2, h: h - y0 });
      }
      s.im = im; s.cells = cells;
    }).catch(() => { /* no strip: the single picture stands in */ });
    return null;
  };
  // key: what the thing is called in the first atlas: a creature's frame there (mon:<species>:<stars>:<aspect>:<shiny>)
  // or a person's (npc0_3). -> the name of that pose's frame here, or null while there is none.
  anim.get = (key, pose) => {
    const mon = key.startsWith('mon:'), p = mon ? key.split(':') : null, id = mon ? p[1] : key, i = (mon ? MON_POSES : NPC_POSES).indexOf(pose); if (i < 0) return null;
    const name = mon ? `${id}:${p[3]}:${p[4]}:${pose}` : `${id}:${pose}`; if (frames[name]) return name;
    const s = strip(id); if (!s) return null;
    const c = s.cells[i], f = alloc(c.w, c.h); ctx.clearRect(f.x, f.y, c.w, c.h); ctx.drawImage(s.im, c.x, c.y, c.w, c.h, f.x, f.y, c.w, c.h);
    if (mon && (p[3] || p[4] === '1')) { const d = ctx.getImageData(f.x, f.y, c.w, c.h); tintData(d.data, p[3] || null, p[4] === '1'); ctx.putImageData(d, f.x, f.y); }   // aspects and shinies, as the single pictures are tinted
    f.s = mon ? MON_S : NPC_S; f.at = ++anim.version; frames[name] = f; return name;      // at: the version of the canvas that first holds it (the world draws it once that has reached the screen's copy)
  };
  return anim;
}
