// HEXBEAT — the song. Pure data, no audio.
//
// A Song is composed once from a seed: key, mode, a 16-bar AABA chord plan with real cadences, one clave per
// meter and ONE tune (theme.js). After the constructor has picked the mode from the leading genre it never
// looks at the mix again: every genre is a deck that can play any stem of this same song, so any blend is in
// key and on the grid by construction.
//
//   song.frame(idx, beats, unit)                 the genre-free bar: chord, voicing, clave, theme, rune line
//   song.stem(idx, beats, unit, genreId, part)   one genre's kit | tops | bass | comp | color | lead for that bar
//
// Events: Ev = { o, d, v, n, ns?, p, i?, s?, orn?, on?, x? } per beat (see src/genres/_lib.js and the packs).
// Everything inside chord (root, tones, pcs, scale, sev) is in semitones relative to frame.tonic.

import { GENRES } from './genres/index.js';
import { composeTheme, themeBar, dialect, runeLine, climbsByThird } from './theme.js';
import { EXTRA } from './layers.js';

export { GENRES };

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const pickR = (R, arr) => arr[Math.floor(R() * arr.length)];

export const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
};
export const MODE_LABEL = { major: 'major', dorian: 'dorian', aeolian: 'minor', phrygian: 'phrygian', mixolydian: 'mixolydian', harmonic: 'harmonic minor' };
export const NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// Progressions as scale degrees (0 = tonic). 'V' = the major dominant of a minor key (it raises the seventh).
// Every bar of a song as composed is a major or a minor triad (see mkChord).
export const PROGS = {
  aeolian: [[0, 5, 6, 0], [0, 6, 5, 'V'], [0, 3, 6, 2], [0, 3, 'V', 0], [5, 6, 0, 0], [0, 2, 6, 'V']],
  harmonic: [[0, 3, 'V', 0], [0, 3, 6, 2], [0, 5, 3, 'V'], [0, 'V', 5, 'V']],
  dorian: [[0, 3, 0, 3], [0, 6, 3, 0], [0, 2, 3, 0], [0, 3, 6, 0]],
  phrygian: [[0, 1, 0, 6], [0, 1, 2, 1], [0, 6, 1, 0]],
  major: [[0, 4, 5, 3], [0, 5, 1, 4], [0, 3, 4, 0], [1, 4, 0, 5], [0, 3, 0, 4], [0, 2, 3, 4]],
  mixolydian: [[0, 6, 3, 0], [0, 6, 0, 6], [0, 3, 6, 0], [0, 4, 6, 3]],
};
// The cadence plan's vocabulary, per mode: the chord that leads home, the chords that prepare it, and the
// off-tonic chords a bridge may start on. All diatonic.
const DOMINANT = { aeolian: 'V', harmonic: 'V', dorian: 6, phrygian: 1, major: 4, mixolydian: 6 };
const PREDOM = { aeolian: [3, 5], harmonic: [3, 5], dorian: [3, 1], phrygian: [3, 6], major: [3, 1], mixolydian: [3, 4] };
const OFFTONIC = { aeolian: [5, 2, 3, 6], harmonic: [5, 2, 3, 6], dorian: [3, 6, 2], phrygian: [1, 5, 2], major: [3, 5, 1], mixolydian: [6, 3, 4] };
// How likely a song led by this genre is a 12-bar one (the rest are 16 bars)
const FORM12 = { jazz: 0.6, funk: 0.6, metal: 0.5, chiprock: 0.5, latin: 0.4, celtic: 0.35, baroque: 0.3, synthwave: 0.3 };
// The boss plays your song in a minor mode: the parallel darker one (major turns minor, minor turns darker), same
// degrees, and a step away in key (Song.bossShift) so that a song already in a minor mode changes too.
const BOSS_MODE = { major: 'aeolian', mixolydian: 'dorian', dorian: 'aeolian', aeolian: 'phrygian', harmonic: 'harmonic', phrygian: 'phrygian' };
// Decorative lead notes of a pentatonic dialect stay on these scale degrees
const PENTA = { major: [0, 1, 2, 4, 5], mixolydian: [0, 1, 2, 4, 5], dorian: [0, 2, 3, 4, 6], aeolian: [0, 2, 3, 4, 6], phrygian: [0, 2, 3, 4, 6], harmonic: [0, 2, 3, 4, 6] };

// The lead device of the dialects that have no ornament of their own (theme.js: dialect, `dev`). The
// packs' dialect table has no column for it, so it is named here; a pack that sets dialect.dev itself wins.
const LEAD_DEV = { jazz: 'above', latin: 'clave', metal: 'chug', funk: 'stab' };
// how a pack plays the tune: its dialect numbers plus its device
export const leadDialect = pack => { const P = pack.dialect, dev = P.dev || LEAD_DEV[pack.id]; return dev && dev !== P.dev ? { ...P, dev } : P; };
// Each spell class has a genre. The runes on your wheel decide the band (see src/blend.js).
export const ELEM_GENRE = { arcane: 'baroque', fire: 'metal', frost: 'jazz', volt: 'funk', void: 'synthwave', nature: 'celtic', steel: 'chiprock', mod: 'latin' };
// { fire: 5, frost: 2 } -> [['metal', 5], ['jazz', 2]] sorted by weight
export function genreMix(elemWeights) {
  const w = {}; for (const e in elemWeights || {}) { const g = ELEM_GENRE[e]; if (g && elemWeights[e] > 0) w[g] = (w[g] || 0) + elemWeights[e]; }
  const out = Object.entries(w).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return out.length ? out : [['baroque', 1]];
}

// How each meter is felt: groups of beats. Group starts carry the accents.
export function grouping(beats, unit) {
  if (unit === 4) return { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2] }[beats] || [beats];
  return { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3], 7: [2, 2, 3], 8: [2, 2, 2, 2] }[beats] || [beats];
}
// The metric accent of each beat: 2 the downbeat, 1 the other group heads, 0 the rest. audio.js plays a skill's
// answer harder or softer by it and game.js scales the skill's damage by ACCENT_MUL, so the order of the wheel is
// something you hear and something you feel.
const ACC = new Map();
export function accentLevels(beats, unit) {
  const key = beats * 16 + unit; let a = ACC.get(key);
  if (!a) { a = Array(beats).fill(0); let k = 0; for (const n of grouping(beats, unit)) { if (k < beats) a[k] = k ? 1 : 2; k += n; } ACC.set(key, a = Object.freeze(a)); }
  return a;
}
// Damage per beat: 1 + 0.09 x (accent - the bar's mean accent). A full wheel averages exactly 1; the downbeat is
// worth about +11..13%, a weak beat about -5..7%, a second group head a little above 1. One beat: no accent.
export const ACCENT_K = 0.09;
export function accentMul(beats, unit) {
  const a = accentLevels(beats, unit), mean = a.reduce((x, y) => x + y, 0) / a.length;
  return a.map(l => 1 + ACCENT_K * (l - mean));
}
// Backbone drum pattern per meter: K kick, S snare, s soft snare/rim, h nothing special
const KIT = {
  4: { 1: 'K', 2: 'KS', 3: 'Kss', 4: 'KSKS', 5: 'KhSKS' },
  8: { 1: 'K', 2: 'KS', 3: 'KhS', 4: 'KhSh', 5: 'KhhSh', 6: 'KhhShh', 7: 'KhShKhS', 8: 'KhShKhSh' },
};
// One clave per song and meter: a two-bar accent timeline in pulses (pulse = half a beat in /4, a beat in /8).
// The whole band syncopates on it. [bar 1 side, bar 2 side]; a bar plays side pos % 2.
const CLAVES = {
  '4:1': [[[0], [0, 1]]],
  '4:2': [[[0, 3], [0, 2]], [[0, 3], [1, 2]]],
  '4:3': [[[0, 2, 4], [0, 3]], [[0, 3, 4], [0, 2, 4]]],                       // the hemiola pair
  '4:4': [[[0, 3, 6], [2, 4]], [[0, 3, 6], [0, 3, 6]], [[0, 3, 5], [2, 6]]],  // son, tresillo, rumba
  '4:5': [[[0, 3, 6, 8], [0, 3, 6, 8]], [[0, 2, 4, 7], [0, 3, 6, 8]]],         // the Take Five vamp
  '8:1': [[[0], [0]]],
  '8:2': [[[0], [0, 1]]],
  '8:3': [[[0, 2], [0, 1]]],
  '8:4': [[[0, 3], [0, 2]]],
  '8:5': [[[0, 3], [0, 3]], [[0, 3], [0, 2, 3]]],
  '8:6': [[[0, 3], [0, 2, 4]], [[0, 2, 4, 5], [1, 3, 5]]],                     // jig against hemiola; bembe halves
  '8:7': [[[0, 2, 4], [0, 2, 4]], [[0, 2, 4], [0, 2, 4, 6]]],
  '8:8': [[[0, 3, 6], [2, 4]], [[0, 3, 6], [0, 3, 6]]],
};
const freeze = Object.freeze;
const deep = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { freeze(o); for (const k in o) deep(o[k]); } return o; };
// the tables above are shared by every Song and handed out inside frozen frames: freeze them once, here
for (const tbl of [MODES, MODE_LABEL, NOTE, PROGS, DOMINANT, PREDOM, OFFTONIC, BOSS_MODE, PENTA, LEAD_DEV, ELEM_GENRE, KIT, CLAVES]) deep(tbl);

// One bar's chord and scale. 'V' is the major dominant: the bar raises the seventh, and (the boss's phrygian)
// keeps a natural second, so the chord has a perfect fifth. In harmonic minor III and VII come from the natural
// form, as they do in any minor key: i iv VII III is a circle of fifths, not a diminished and an augmented bar.
function mkChord(deg, mode) {
  let sc = MODES[mode], d = deg;
  if (deg === 'V') { d = 4; if (sc[6] !== 11 || sc[1] === 1) { sc = sc.slice(); sc[6] = 11; if (sc[1] === 1) sc[1] = 2; } }
  else if (mode === 'harmonic' && (deg === 2 || deg === 6)) sc = MODES.aeolian;
  const at = k => sc[k % 7] + 12 * Math.floor(k / 7), tones = [at(d), at(d + 2), at(d + 4)];
  return deep({ deg, di: d, root: tones[0] % 12, tones, pcs: tones.map(x => x % 12), scale: sc, sev: at(d + 6) % 12 });
}

export class Song {
  // mix: [[genreId, weight], ...] strongest first. Only its leader matters, and only here: it picks the mode.
  // opts.prevKey (0..11) and opts.avoid ([0..11]): the new key is none of them, so a stage never sounds like the one
  // before it; otherwise every key is equally likely.
  constructor(seed, mix, opts = {}) {
    this.seed = seed >>> 0;
    const R = rng(this.seed);
    this.genreId = mix && mix.length && GENRES[mix[0][0]] ? mix[0][0] : 'baroque';
    this.mode = pickR(R, GENRES[this.genreId].modes);
    const kr = R(), no = new Set([opts.prevKey, ...(opts.avoid || [])].filter(k => k != null).map(k => ((k % 12) + 12) % 12));
    let keys = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(k => !no.has(k)); if (!keys.length) keys = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.keyPc = keys[Math.floor(kr * keys.length)];
    this.tonic = 48 + ((this.keyPc + 6) % 12) - 6; if (this.tonic < 45) this.tonic += 12;      // tonic near C3: 45..56
    // ----- form: a 12- or a 16-bar song. Verse (4 bars), pre-chorus (4, climbing to the tune's peak), then the
    // refrain: once with a closed ending (12 bars), or twice, open and then closed (16 bars).
    this.len = opts.len === 12 || opts.len === 16 ? opts.len : R() < (FORM12[this.genreId] || 0.4) ? 12 : 16;
    // ----- keys: the refrain may lift into its own key (the tune and the band move with it), and the boss takes the
    // whole song to a minor mode a step away (see BOSS_MODE)
    this.lift = opts.lift != null ? opts.lift : [3, 3, 3, 2, 2, 2, 0, 0][Math.floor(R() * 8)];
    this.bossShift = [-1, 1, 2][Math.floor(R() * 3)];
    // ----- harmony: one chord per bar; the progression runs through the whole 12 or 16 bars
    const m = this.mode, progs = PROGS[m], dom = DOMINANT[m];
    this.progA = progs[Math.floor(R() * progs.length)];
    // the verse has a progression of its own: another one of the mode, not opening like the refrain where there is a choice
    const others = progs.filter(g => g !== this.progA), fresh = others.filter(g => g[0] !== this.progA[0] || g[1] !== this.progA[1]);
    const pv = pickR(R, fresh.length ? fresh : others.length ? others : progs);
    const off = OFFTONIC[m].filter(d => d !== dom), o1 = pickR(R, off), o2 = pickR(R, off.filter(d => d !== o1).length ? off.filter(d => d !== o1) : off);
    const pre = PREDOM[m].filter(d => d !== o2), pd = pickR(R, pre.length ? pre : PREDOM[m]);
    // the tune: ladder ranks over the lead register, which starts at the first scale note >= 67
    const sc = MODES[m]; let base = 0; while (this.tonic + 12 * Math.floor(base / 7) + sc[base % 7] < 67) base++;
    // The pre-chorus climbs to the tune's highest note on the downbeat of bar 6, and the tune reaches it from a
    // chord tone of bar 5. The same chords are laid out so that the third under the peak is such a tone where
    // the pools allow it: the two off-tonic bars change places, or the other predominant is taken.
    let br = [o1, o2, pd];
    const lays = [br, [o2, o1, pd]]; for (const p of PREDOM[m]) if (p !== pd) lays.push([o1, o2, p], [o2, o1, p]);
    for (const l of lays) if (l[1] !== l[2] && l[0] !== dom && climbsByThird(base, l[1], l[2])) { br = l; break; }
    const A = this.progA;
    this.plan = freeze([
      pv[0], pv[1], pv[2], pv[3] === 0 ? pd : pv[3],   // V: the verse, ending open (never on the tonic)
      br[0], br[1], br[2], dom,                         // B: off the tonic, predominant, dominant
      ...(this.len === 16 ? [A[0], A[1], A[2], dom] : []),   // R: the refrain, first ending (open, on the dominant)
      A[0], A[1], dom, 0,                               // R: the refrain, dominant, then home (the tune lands on the root)
    ]);
    this.parts = freeze(this.len === 16 ? ['V', 'B', 'R', 'R'] : ['V', 'B', 'R']);
    this.shift = freeze(this.plan.map((d, i) => (i >= 8 ? this.lift : 0)));     // semitones above the home key, per bar
    this.variant = null;
    this._chords = { '': this.plan.map(d => mkChord(d, m)), boss: this.plan.map(d => mkChord(d, BOSS_MODE[m])) };
    this._voic = {}; this._claves = new Map(); this._meters = new Map(); this._band = {};
    this._frames = new Map(); this.cache = new Map(); this.writes = 0;
    this.theme = composeTheme(rng((this.seed ^ 0x9E3779B9) >>> 0), { deg: this.plan.map(d => (d === 'V' ? 4 : d)), base, sc: this._chords[''].map(c => c.scale), len: this.len });
    // the voices that are the song's, not a genre's (layers.js): a pad under the refrain, the boss's own melody
    const RL = rng(hashStr(this.seed + ':layers'));
    this.padInst = pickR(RL, ['strings', 'warmpad', 'choir', 'strings', 'glass']);
    this.menaceInst = pickR(RL, ['choir', 'b3', 'pipes', 'oboe', 'cello', 'organ']);
    this._extra = new Map();
  }
  // bar index inside the song, whatever comes in
  wrap(idx) { const n = this.len; return ((idx % n) + n) % n; }
  // 'V' verse, 'B' pre-chorus, 'R' refrain
  partOf(idx) { return this.parts[this.wrap(idx) >> 2]; }
  // which of the band's four lead slots (blend.js allocate) a phrase takes: the leader states the refrain (0) and
  // its closed ending is the tutti (3); the runner-up takes the verse (1), the smallest holder the pre-chorus (2)
  leadSlot(rep) { const n = this.parts.length, r = ((rep % n) + n) % n, part = this.parts[r]; return part === 'V' ? 1 : part === 'B' ? 2 : r === n - 1 ? 3 : 0; }
  // the last phrase of the song: the refrain with the closed ending (the tutti; a DROP jumps here)
  get finale() { return this.len - 4; }
  // the tonic of a bar: the refrain's lift and the boss's key are part of it
  tonicAt(idx) { return this.tonic + this.shift[this.wrap(idx)] + (this.variant === 'boss' ? this.bossShift : 0); }
  // true when the bar after this one is in another key (the tune takes no pickup across it)
  keyEdge(idx) { return this.shift[this.wrap(idx)] !== this.shift[this.wrap(idx + 1)]; }
  // a song-level part for one bar (layers.js): 'counter' | 'pad' | 'menace'. Cached like a stem; frozen.
  extra(idx, beats, unit, part) {
    idx = this.wrap(idx);
    const key = idx + ':' + beats + ':' + unit + ':' + (this.variant || '') + ':' + part; let ev = this._extra.get(key);
    if (!ev) { ev = deep(EXTRA[part](this, idx, beats, unit)); this._extra.set(key, ev); if (this._extra.size > 400) { let n = 80; for (const k of this._extra.keys()) { if (n-- <= 0) break; this._extra.delete(k); } } }
    return ev;
  }
  // The players a genre brings to THIS song: one lead pair, bass, comp and colour patch drawn from the pack's
  // pools, and one of its feels. Seeded by song and genre, so a genre sounds the same all stage and different
  // the next. Takes a genre id or a pack object (a draft pack falls back to its inst and first feel).
  band(g) {
    const pack = typeof g === 'string' ? GENRES[g] : g, id = pack.id, mine = GENRES[id] === pack;
    if (!mine && !this._draft) this._draft = new WeakMap();             // a draft pack (tools) is cached by object, never under a real id
    let b = mine ? this._band[id] : this._draft.get(pack);
    if (b) return b;
    const P = pack.band || {}, R = rng(hashStr(this.seed + ':band:' + id)), I = pack.inst;
    const pick = (arr, def) => (arr && arr.length ? arr[Math.floor(R() * arr.length)] : def);
    const lead = pick(P.lead, I.lead), bass = pick(P.bass, I.bass), comp = pick(P.comp, I.comp);
    let color = pick(P.color, I.color);
    for (let k = 0; k < 4 && (color === lead[0] || color === comp); k++) color = pick(P.color, I.color);   // three different voices where the pool allows
    const feel = pick(pack.feel, { s8: 0.5, s16: 0.5 });
    b = deep({ lead: lead.slice(), bass, comp, color, feel: { s8: feel.s8 || 0.5, s16: feel.s16 || 0.5 } });
    if (mine) this._band[id] = b; else this._draft.set(pack, b);
    return b;
  }
  get activeMode() { return this.variant === 'boss' ? BOSS_MODE[this.mode] : this.mode; }
  get keyLabel() { return NOTE[(((this.keyPc + (this.variant === 'boss' ? this.bossShift : 0)) % 12) + 12) % 12] + ' ' + MODE_LABEL[this.activeMode]; }
  // 'boss' re-harmonises the same song in the parallel darker mode; null goes back. The variant is part of
  // every cache key, so nothing is recomposed twice and nothing stale is ever returned.
  setVariant(v) { this.variant = v === 'boss' ? 'boss' : null; return this; }

  section(idx) { idx = this.wrap(idx); const s = idx >> 2, part = this.parts[s]; return { sec: part === 'B' ? 'B' : 'A', part, pos: idx & 3, rep: s, deg: this.plan[idx] }; }
  chordAt(idx) { return this._chords[this.variant || ''][this.wrap(idx)]; }
  meter(beats, unit) {
    const key = beats * 16 + unit; let m = this._meters.get(key);
    if (!m) {
      const groups = grouping(beats, unit), accents = []; let k = 0; for (const n of groups) { accents.push(k); k += n; }
      m = deep({ groups, accents, ppb: unit === 4 ? 2 : 1, lastAcc: accents[accents.length - 1], backbone: (KIT[unit] && KIT[unit][beats]) || 'K' + 'h'.repeat(Math.max(0, beats - 1)) });
      this._meters.set(key, m);
    }
    return m;
  }
  // [side A, side B] for a meter: chosen by the seed, never by a genre
  claveFor(beats, unit) {
    const key = beats * 16 + unit; let c = this._claves.get(key);
    if (!c) {
      const lib = CLAVES[unit + ':' + beats];
      if (lib) c = lib[hashStr(this.seed + ':clave:' + beats + ':' + unit) % lib.length];
      else { const N = beats * (unit === 4 ? 2 : 1), a = [], b = []; for (let p = 0; p < N; p += 3) a.push(p); for (let p = 2; p < N; p += 4) b.push(p); c = [a, b.length ? b : [0]]; }
      c = deep(c.map(s => s.slice())); this._claves.set(key, c);
    }
    return c;
  }
  // theme rank -> midi in bar idx, in the active variant's scale (so the boss changes pitches, never contour)
  pitchAt(idx, r) { const sc = this.chordAt(idx).scale, k = this.theme.base + r; return this.tonicAt(idx) + 12 * Math.floor(k / 7) + sc[((k % 7) + 7) % 7]; }
  // Comp voicings: the triad in close position between 55 and 67 (under the tune), each bar placed to move
  // as little as possible from the bar before; chained from bar 0 and memoised per variant.
  voicingAt(idx) {
    const v = this.variant || ''; let all = this._voic[v];
    if (!all) {
      all = []; let prev = null;
      for (let i = 0; i < this.len; i++) {
        const pcs = this._chords[v][i].tones.map(t => (((this.tonicAt(i) + t) % 12) + 12) % 12); let best = null, bc = 1e9;
        for (let inv = 0; inv < 3; inv++) {
          const a = 55 + ((pcs[inv] - 7 + 24) % 12), b = a + ((pcs[(inv + 1) % 3] - pcs[inv] + 12) % 12), c = b + ((pcs[(inv + 2) % 3] - pcs[(inv + 1) % 3] + 12) % 12);
          // a top note above 67 would crowd the tune: only as a last resort (the lowest inversion never needs it)
          const cost = Math.max(0, c - 67) * 4 + (prev ? Math.abs(a - prev[0]) + Math.abs(b - prev[1]) + Math.abs(c - prev[2]) : 0) + 0.15 * Math.abs(b - 61);
          if (cost < bc) { bc = cost; best = [a, b, c]; }
        }
        all.push(freeze(best)); prev = best;
      }
      this._voic[v] = all;
    }
    return all[this.wrap(idx)];
  }

  // The genre-free bar. Cached per (idx, beats, unit, variant); frozen.
  frame(idx, beats, unit) {
    idx = this.wrap(idx);
    const key = idx + ':' + beats + ':' + unit + ':' + (this.variant || '');
    let f = this._frames.get(key); if (f) return f;
    const T = this.tonicAt(idx), TN = this.tonicAt(idx + 1);
    const S = this.section(idx), M = this.meter(beats, unit), chord = this.chordAt(idx), next = this.chordAt(idx + 1);
    const cl = this.claveFor(beats, unit), th = this.theme, theme = themeBar(this, idx, beats, unit);
    const holes = []; let t = 0;
    for (const n of theme) { const st = n.beat + n.o; if (st - t >= 1 - 1e-9) holes.push({ beat: Math.floor(t + 1e-9), o: t - Math.floor(t + 1e-9), d: st - t }); t = Math.max(t, st + n.d); }
    if (beats - t >= 1 - 1e-9) holes.push({ beat: Math.floor(t + 1e-9), o: t - Math.floor(t + 1e-9), d: beats - t });
    f = {
      idx, sec: S.sec, part: S.part, pos: S.pos, rep: S.rep, len: this.len, beats, unit, ppb: M.ppb, groups: M.groups, accents: M.accents, lastAcc: M.lastAcc, backbone: M.backbone,
      tonic: T, chord, next, voicing: this.voicingAt(idx),
      bassRoot: 36 + ((((T + chord.root) % 12) + 12) % 12), nextBassRoot: 36 + ((((TN + next.root) % 12) + 12) % 12),
      clave: cl[S.pos % 2], claves: cl, theme, holes, rune: null,
      // extras the dialects use: the song's dice, the lead register in this bar's scale, the pentatonic subset
      seed: this.seed, variant: this.variant, lo: this.pitchAt(idx, 0), cap: this.pitchAt(idx, th.bars[idx].cap), peak: this.pitchAt(th.pk, th.peak), penta: PENTA[this.activeMode],
    };
    f.rune = runeLine(theme, f);
    deep(f);
    this._frames.set(key, f);
    if (this._frames.size > 600) { let n = 100; for (const k of this._frames.keys()) { if (n-- <= 0) break; this._frames.delete(k); } }
    return f;
  }

  // One genre's stem for one bar: Ev[][] with `beats` lists. part: kit | tops | bass | comp | color | lead.
  // The lead is never written by a pack: it is the theme performed in the pack's dialect.
  // LRU of 1500 stems (the oldest 200 go when it is full; it is never cleared wholesale). The mix, the energy
  // and the tempo are not part of the key: a stem is the same whoever else is playing.
  stem(idx, beats, unit, genreId, part) {
    idx = this.wrap(idx);
    const key = idx + ':' + beats + ':' + unit + ':' + (this.variant || '') + ':' + genreId + ':' + part, C = this.cache;
    let ev = C.get(key);
    if (ev) { C.delete(key); C.set(key, ev); return ev; }
    const pack = GENRES[genreId]; if (!pack) throw new Error('unknown genre ' + genreId);
    ev = this.render(idx, beats, unit, pack, part);
    C.set(key, ev); this.writes++;
    if (C.size > 1500) { let n = 200; for (const k of C.keys()) { if (n-- <= 0) break; C.delete(k); } }
    return ev;
  }
  // The uncached write behind stem(): takes a pack object, so tools can audition a draft that is not in GENRES.
  // The engine fills the patch (`i`) from pack.inst where the pack left it out, and freezes the result.
  render(idx, beats, unit, pack, part) {
    const f = this.frame(idx, beats, unit); let ev, inst;
    const band = this.band(pack);
    if (part === 'lead') { ev = dialect(f.theme, leadDialect(pack), f); inst = band.lead[0]; }
    else { if (typeof pack[part] !== 'function') throw new Error('unknown part ' + part); ev = pack[part](this.context(f, pack.id, part)); inst = band[part]; }
    for (const list of ev) { for (const e of list) { if (typeof e.n === 'number' && !e.i && inst) e.i = inst; deep(e); } freeze(list); }
    return freeze(ev);
  }
  // What a pack generator sees: the frame without the theme, plus the theme as read-only `lead`, the accent
  // and clave tests, and three seeded dice:
  //   riff(tag)    seed:genre:part:beats:unit:tag — the same every bar; use it for anything that must repeat
  //   groove(tag)  seed:genre:beats:unit:tag      — also the same for every PART of the genre (kick follows bass)
  //   bar(tag)     riff plus the bar index        — per-bar variation, use sparingly
  context(f, genreId, part) {
    const tag = this.seed + ':' + genreId + ':', mt = ':' + f.beats + ':' + f.unit + ':', { accents, clave, ppb } = f;
    const c = {};
    for (const k in f) if (k !== 'theme' && k !== 'holes' && k !== 'rune') c[k] = f[k];
    c.lead = f.theme; c.fill = f.pos === 3;
    c.isAcc = i => accents.includes(i);
    c.isClave = (beat, o = 0) => clave.includes((beat + o) * ppb);
    c.riff = t => rng(hashStr(tag + part + mt + t));
    c.groove = t => rng(hashStr(tag + mt + t));
    c.bar = t => rng(hashStr(tag + part + mt + t + ':' + f.idx));
    return freeze(c);
  }
  // Pre-write stems so a downbeat never has to: layers = [{ g, part }] (a Scene's layers) or [[g, part]].
  warm(idx, beats, unit, layers) {
    for (const l of layers || []) {
      const g = l.g || l[0], part = l.part || l[1];
      if (EXTRA[part]) this.extra(idx, beats, unit, part); else if (GENRES[g]) this.stem(idx, beats, unit, g, part === 'harm' ? 'lead' : part);
    }
  }
}
