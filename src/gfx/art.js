// Finished creature art, in place of the drawn one. Any PNG in art/creatures/ named <species>.png (e.g. burrkin.png)
// is picked up at build time and used wherever that creature appears: the world, the board, portraits and the codex.
// This is the door for creatures rendered from 3-D models: render each on a transparent ground, facing the viewer
// and lit from the upper left, filling the height of the frame. One picture serves all three stars (a creature with
// more stars is the same creature, bigger). Species with no picture go on drawing themselves, so models can arrive
// a few at a time.
import { drawCreature, SIZE } from './creature.js';
import { getSpecies } from '../data/species.js';
import { ELEM } from '../data/core.js';
import { rgb, toHsl, fromHsl } from './pixel.js';

// aspects and shinies are tinted from the one picture, as the drawn creatures recolour themselves
export function tintData(d, aspect, shiny) {
  const a = aspect ? rgb(ELEM[aspect].c) : null;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    if (shiny) { const [h, s, l] = toHsl((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]), c = rgb(fromHsl(h + 140, s, l)); d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
    if (a) for (let k = 0; k < 3; k++) d[i + k] += (a[k] - d[i + k]) * 0.3;
  }
  return d;
}
function tinted(img, aspect, shiny) { return !aspect && !shiny ? img : { ...img, data: tintData(new Uint8ClampedArray(img.data), aspect, shiny) }; }
// How finely a picture is kept in the atlas, in texels to the art unit, by stars. A little finer than the drawn
// creatures (TEXELS: 6, 8, 10), since a render has more in it, and no finer: every creature in a fight, on the bench
// and in the camp has to fit in the atlas at once, and a full atlas forgets them all and starts again.
const FINE = [0, 8, 10, 12];
// img: { w, h, data (RGBA, straight alpha), s (texels to one art unit), fly }, or star => such a picture
export function useArt(atlas, spId, img) {
  atlas.art[spId] = (aspect, shiny, star = 1) => tinted(typeof img === 'function' ? img(star) : img, aspect, shiny);
  for (const k in atlas.frames) if (k.startsWith(`mon:${spId}:`)) delete atlas.frames[k];
  atlas.version++;
}
export async function loadArt(atlas, doc = document) {
  const files = import.meta.glob('../../art/creatures/*.png', { eager: true, query: '?url', import: 'default' }); let n = 0;
  await Promise.all(Object.entries(files).map(async ([path, url]) => {
    const m = /([a-z0-9]+)\.png$/i.exec(path); if (!m) return; const id = m[1]; let sp; try { sp = getSpecies(id); } catch (e) { return; } if (!sp) return;
    const im = new Image(); im.src = url; try { await im.decode(); } catch (e) { return; }
    // one size for each number of stars, made the first time it is asked for: a bigger creature is kept finer (see FINE)
    const tall = SIZE[1] + 2, fly = drawCreature(sp, 1).fly, sized = {};
    useArt(atlas, id, star => sized[star] || (sized[star] = (() => {
      const s = Math.min(FINE[star] || FINE[1], im.naturalHeight / tall), h = Math.round(tall * s), w = Math.round(im.naturalWidth * h / im.naturalHeight), cv = doc.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, w, h);
      return { w, h, data: c.getImageData(0, 0, w, h).data, s, fly };
    })())); n++;
  }));
  return n;
}

// Everything else with a finished picture: items, charms, relics, boons, what stands in the world and the people in it
// (art/things/, in full colour) and the emblems the game tints (art/glyphs/, in white clay). A picture is named for the
// atlas frame it stands in for (i_fang, r_tent, tree, npc0_3, e_fire...); a forged item, which had no frame of its own, is
// it_<a>_<b>. See tools/blender/things.py, which makes them all.
const THINGS = import.meta.glob('../../art/things/*.png', { eager: true, query: '?url', import: 'default' }), GLYPHS = import.meta.glob('../../art/glyphs/*.png', { eager: true, query: '?url', import: 'default' });
const frameOf = path => (/([a-z0-9_]+)\.png$/i.exec(path) || [])[1];
export const ART_FRAMES = new Set([...Object.keys(THINGS), ...Object.keys(GLYPHS)].map(frameOf));      // for buildAtlas: do not draw these
export async function loadThings(atlas, doc = document) {
  const got = [], one = async (path, url, full) => {
    const name = frameOf(path), im = new Image(); im.src = url;
    try { await im.decode(); got.push({ name, im, full }); } catch (e) { if (atlas.lazy[name]) atlas.put(name, atlas.lazy[name].make()); }    // unreadable: the drawing, as before
  };
  await Promise.all([...Object.entries(THINGS).map(([p, u]) => one(p, u, true)), ...Object.entries(GLYPHS).map(([p, u]) => one(p, u, false))]);
  // tallest first, so that the atlas's rows are each of one height and little of it is wasted
  for (const { name, im, full } of got.sort((a, b) => b.im.naturalHeight - a.im.naturalHeight || (a.name < b.name ? -1 : 1))) {
    const lazy = atlas.lazy[name], old = atlas.frames[name], w = im.naturalWidth, h = im.naturalHeight, cv = doc.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
    // as tall, in art units, as what it replaces (an icon is 7), so nothing that draws it has to know
    const units = lazy ? lazy.units : old ? old.h / old.s : 7;
    delete atlas.frames[name]; atlas.put(name, { w, h, data: c.getImageData(0, 0, w, h).data, s: h / units, full });
  }
  atlas.seal();                                         // creatures go below these
  return got.length;
}
