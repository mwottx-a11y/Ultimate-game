// Finished creature art, in place of the drawn one. Any PNG in art/creatures/ named <species>_<form>.png (form 1, 2
// or 3, e.g. burrkin_1.png) is picked up at build time and used wherever that creature appears: the world, the
// board, portraits and the codex. This is the door for creatures rendered from 3-D models: render each form on a
// transparent ground, facing the viewer and lit from the upper left, filling the height of the frame. Forms with
// no picture go on drawing themselves, so models can arrive a few at a time.
import { drawCreature, SIZE } from './creature.js';
import { getSpecies } from '../data/species.js';
import { ELEM } from '../data/core.js';
import { rgb, toHsl, fromHsl } from './pixel.js';

// aspects and shinies are tinted from the one picture, as the drawn creatures recolour themselves
function tinted(img, aspect, shiny) {
  if (!aspect && !shiny) return img;
  const d = new Uint8ClampedArray(img.data), a = aspect ? rgb(ELEM[aspect].c) : null;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    if (shiny) { const [h, s, l] = toHsl((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]), c = rgb(fromHsl(h + 140, s, l)); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
    if (a) for (let k = 0; k < 3; k++) d[i + k] += (a[k] - d[i + k]) * 0.3;
  }
  return { ...img, data: d };
}
// img: { w, h, data (RGBA, straight alpha), s (texels to one art unit), fly }
export function useArt(atlas, spId, star, img) {
  atlas.art[`${spId}:${star}`] = (aspect, shiny) => tinted(img, aspect, shiny);
  for (const k in atlas.frames) if (k.startsWith(`mon:${spId}:${star}:`)) delete atlas.frames[k];
  atlas.version++;
}
export async function loadArt(atlas, doc = document) {
  const files = import.meta.glob('../../art/creatures/*.png', { eager: true, query: '?url', import: 'default' }); let n = 0;
  await Promise.all(Object.entries(files).map(async ([path, url]) => {
    const m = /([a-z0-9]+)_([123])\.png$/i.exec(path); if (!m) return; const id = m[1], star = +m[2]; let sp; try { sp = getSpecies(id); } catch (e) { return; } if (!sp) return;
    const im = new Image(); im.src = url; try { await im.decode(); } catch (e) { return; }
    // no bigger than 12 texels to an art unit: beyond that the atlas fills for nothing
    const tall = SIZE[star] + 2, s = Math.min(12, im.naturalHeight / tall), h = Math.round(tall * s), w = Math.round(im.naturalWidth * h / im.naturalHeight), cv = doc.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d'); c.drawImage(im, 0, 0, w, h);
    useArt(atlas, id, star, { w, h, data: c.getImageData(0, 0, w, h).data, s, fly: drawCreature(sp, star).fly }); n++;
  }));
  return n;
}
