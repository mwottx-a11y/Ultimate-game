// HEXBEAT — the song's own extra voices. Pure data, no audio, no imports.
//
// The tune (theme.js) and a genre's arrangement (genres/*.js) are not the whole band. Every song also has
// voices that belong to the song itself, written from the frame so that any genre's player can take them:
//   counter  a second melody under the tune: it holds a guide tone while the tune moves and answers with a
//            little figure of its own while the tune holds or rests (call and response);
//   pad      the bar's chord, held: the harmony as one sustained layer;
//   menace   the boss's melody: slow, low and heavy, built on the root and the fifth with a neighbour note
//            leaning on them, falling by step into the next bar. It is only played in the boss variant, where
//            the song is in a minor mode, so its neighbours are that mode's dark half steps;
//   harm     a harmony voice under the tune as a genre actually plays it (harmOf: a transform of the lead stem).
// Rules that hold by construction (tools/t/layers.mjs checks them): every note is in the bar's scale; every
// held note (a beat or longer) is a chord tone; the counter-melody stays under the tune note it sounds against
// and never a semitone from it; nothing leaves the bar.
// Events are the engine's: { o, d, v, n, ns?, p, x? } per beat.

const hash = (seed, a, b) => { let h = (seed ^ Math.imul(a + 3, 0x9E3779B1) ^ Math.imul(b + 11, 0x85EBCA6B)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h = Math.imul(h ^ (h >>> 12), 0x297A2D39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const stem = n => Array.from({ length: n }, () => []);
// helpers on one frame: pitch classes are relative to the bar's tonic
function tools(f) {
  const T = f.tonic, pcs = f.chord.pcs, sc = f.chord.scale, pc = n => (((n - T) % 12) + 12) % 12;
  const isCT = n => pcs.includes(pc(n)), inSc = n => sc.includes(pc(n));
  // n moved k steps along the bar's scale (a note off the scale is first pulled down onto it)
  const walk = (n, k) => { let p = pc(n), i = sc.indexOf(p); while (i < 0) { n--; p = pc(n); i = sc.indexOf(p); } const j = i + k; return n - p + sc[((j % 7) + 7) % 7] + 12 * Math.floor(j / 7); };
  const ctNear = (n, dir) => { for (let k = 1; k <= 12; k++) if (isCT(n + dir * k)) return n + dir * k; return n; };
  // the chord tone number t (0 root, 1 third, 2 fifth) nearest to `centre`
  const tone = (t, centre) => { let n = centre - 6; while (pc(n) !== pcs[t]) n++; return n; };
  const sounding = t => f.theme.find(n => n.beat + n.o <= t + 1e-9 && n.beat + n.o + n.d > t + 1e-9) || null;
  return { T, pcs, sc, pc, isCT, inSc, walk, ctNear, tone, sounding };
}
const at = (f, p) => [Math.floor(p / f.ppb), (p % f.ppb) / f.ppb];

// ----- the counter-melody
// One guide tone per bar (the chord's third for choice, the fifth when the tune's bar head already has the
// third), in the octave under the tune. Per group of beats: if the tune is busy there, the guide tone is held;
// if the tune holds one note or rests, the counter-melody answers with three notes (out along the scale and
// on to the next chord tone, up in one bar, down in the next).
export function counterBar(song, idx, beats, unit) {
  const f = song.frame(idx, beats, unit), ev = stem(beats), K = tools(f), th = f.theme, ppb = f.ppb;
  const head = th.length ? th[0].n : 72;
  let t = K.pc(head) === K.pcs[1] ? 2 : 1;
  let guide = K.tone(t, 63); if (guide > head - 3) guide -= 12; if (guide < 55) guide += 12;
  if (guide > head - 3) { t = t === 1 ? 2 : 1; guide = K.tone(t, 60); if (guide > head - 3) guide -= 12; }
  // may the counter-melody sound n at beat-time tm? Under the tune there (a third for a held note, a step for a
  // passing one) and never a semitone from it, in any octave
  const ok = (n, tm, long) => { const L = K.sounding(tm); if (n < 50 || !K.inSc(n) || (long && !K.isCT(n))) return false; if (!L) return true; const d = (((L.n - n) % 12) + 12) % 12; return n <= L.n - (long ? 3 : 2) && d !== 1 && d !== 11; };
  // the guide tone for a group starting at beat a: the bar's, or the chord tone under it that fits
  const held = a => { let n = guide; for (let k = 0; k < 4 && !ok(n, a, true); k++) n = K.ctNear(n, -1); return ok(n, a, true) ? n : null; };
  const turn = (idx + (hash(song.seed, 5, 0) < 0.5 ? 0 : 1)) & 1 ? 1 : -1;
  let a = 0;
  f.groups.forEach((G, gi) => {
    const onsets = th.filter(n => n.beat + n.o > a + 1e-9 && n.beat + n.o < a + G - 1e-9).length;
    const rest = f.holes.some(h => h.beat + h.o <= a + 1e-9 + (G > 1 ? 1 : 0) && h.beat + h.o + h.d >= a + G - 1e-9);
    const n1 = held(a);
    if (n1 == null) { a += G; return; }                               // the tune sits too low here: the counter-melody waits
    let done = false;
    if ((onsets <= 1 || rest) && G >= 2) {
      // the answer: guide tone, a step out, on to the chord tone beyond (the other way if that would touch the
      // tune). In a two-beat group of /4 the last two notes are eighths.
      for (const dir of [turn, -turn]) {
        const n2 = K.walk(n1, dir), n3 = K.isCT(n2) ? K.walk(n2, dir) : K.ctNear(n2, dir), quick = unit === 4 && G === 2;
        const t3 = quick ? a + 1.5 : a + 2, long3 = !quick && G >= 3;
        if (!ok(n2, a + 1, false) || (G >= 3 || quick ? !ok(n3, t3, long3) : false)) continue;
        ev[a].push({ o: 0, d: 0.95, v: 0.6, n: n1, p: 1 });
        if (quick) { ev[a + 1].push({ o: 0, d: 0.5, v: 0.5, n: n2, p: 2 }); ev[a + 1].push({ o: 0.5, d: 0.5, v: 0.55, n: n3, p: 2 }); }
        else { ev[a + 1].push({ o: 0, d: 0.95, v: 0.5, n: n2, p: 2 }); if (G >= 3) ev[a + 2].push({ o: 0, d: (G - 2) * 0.95, v: 0.55, n: n3, p: 2 }); }
        done = true; break;
      }
    }
    if (!done) ev[a].push({ o: 0, d: G * 0.95, v: gi ? 0.5 : 0.6, n: n1, p: 1 });
    a += G;
  });
  void ppb;
  return ev;
}

// ----- the pad: the bar's chord in the comp register, held for the bar
export function padBar(song, idx, beats, unit) {
  const f = song.frame(idx, beats, unit), ev = stem(beats), v = f.voicing;
  ev[0].push({ o: 0, d: beats, v: 0.55, n: v[0], ns: [v[0], v[1], v[2]], p: 0, x: { pad: 1 } });   // p0: one chord a bar, never thinned out
  return ev;
}

// ----- the boss's melody
// One head per bar: the fifth, the root, the fifth, the third of the chord in turn (one of three such mottos per
// song), in the octave around middle C. The first group holds the head and leans on its neighbour (the scale
// step above it: over a minor chord's fifth that is the flat sixth, a half step) on its last pulse; the last
// group strikes the head again and walks down or up by step into the next bar's head.
const MOTTO = [[2, 0, 2, 1], [0, 2, 1, 0], [2, 2, 0, 1]];
const menaceHead = (song, f) => { const K = tools(f), m = MOTTO[Math.floor(hash(song.seed, 9, 1) * MOTTO.length)]; return K.tone(m[f.pos & 3], 59 + Math.floor(hash(song.seed, 9, 2) * 4)); };
export function menaceBar(song, idx, beats, unit) {
  const f = song.frame(idx, beats, unit), nf = song.frame(idx + 1, beats, unit), ev = stem(beats), K = tools(f), ppb = f.ppb;
  const H = menaceHead(song, f), H2 = menaceHead(song, nf), edge = song.keyEdge(idx);
  const put = (p, len, n, v, pr) => { if (len <= 0) return; const [b, o] = at(f, p); ev[b].push({ o, d: len / ppb, v, n, p: pr }); };
  // the neighbour that leans on the head: the half step above it if the scale has one, else the step above
  const up = K.walk(H, 1), dn = K.walk(H, -1), nb = up - H === 1 || H - dn !== 1 ? up : dn;
  let p0 = 0; const last = f.groups.length - 1;
  f.groups.forEach((G, gi) => {
    const P = G * ppb;
    if (gi === last && !edge && P >= 2) {
      // into the next bar by step: two pulses when there is room, from the side the head lies on
      const k = P >= 4 || (gi === 0 && P >= 3) ? 2 : 1, s = H2 <= H ? 1 : -1, held = P - k - (gi === 0 && P - k >= 3 ? 1 : 0);
      put(p0, held, H, 0.85, 0);
      if (gi === 0 && P - k >= 3) put(p0 + held, 1, nb, 0.65, 1);
      for (let j = k; j >= 1; j--) { let n = K.walk(H2, s * j); if (!K.inSc(n)) n = K.walk(n, 0); put(p0 + P - j, 1, n, 0.7, 1); }
    } else if (gi === 0 && P >= 3) { put(p0, P - 1, H, 0.9, 0); put(p0 + P - 1, 1, nb, 0.65, 1); }
    else put(p0, P, H, gi ? 0.75 : 0.9, 0);
    p0 += P;
  });
  return ev;
}

// ----- the harmony voice: under every note of the tune that lasts, as the genre plays it
// lead = one bar of a lead stem (Ev[][]). A chord tone gets the chord tone a third to a sixth below it, a passing
// note the scale tone a third below (parallel thirds). Ornaments and echoes are the soloist's own.
export function harmOf(lead, f) {
  const K = tools(f), out = lead.map(() => []);
  for (let b = 0; b < lead.length; b++) for (const e of lead[b]) {
    if (typeof e.n !== 'number' || e.echo || (e.d < 0.45 && !e.s)) continue;
    let n = null;
    if (K.isCT(e.n)) { for (let k = 3; k <= 9; k++) if (K.isCT(e.n - k)) { n = e.n - k; break; } }
    else if (K.inSc(e.n)) n = K.walk(e.n, -2);
    if (n != null) out[b].push({ o: e.o, d: e.d, v: e.v * 0.6, n, p: Math.max(1, e.p | 0) });
  }
  return out;
}

export const EXTRA = { counter: counterBar, pad: padBar, menace: menaceBar };
