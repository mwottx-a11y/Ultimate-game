// The clock. The band and the battle share it: eight sim ticks to a beat, one audio step per beat (two in a
// DROP, when the wheel of the fight runs double time over a band that holds its tempo).
const BEAT = 0.42;                                   // seconds per beat at tempo 1.0 (143 BPM)

export class Conductor {
  constructor(audio) {
    this.audio = audio; this.acc = 0; this.tick = 0; this.beat = 0; this.bar = 0; this.beats = 4; this.unit = 4; this.tempo = 1; this.pace = 1;
    this.pulse = 0;             // 1 on the beat, decaying: what the visuals breathe to
    this.onTick = null;         // called once per sim tick (the battle)
    this.state = { drop: false, boss: false, prog: 0.05, kills: 0, bossHp: 1 };
    this.speed = 1;
  }
  setMeter(beats, unit) { if (beats !== this.beats || unit !== this.unit) { this.beats = beats; this.unit = unit; this.beat = 0; } }
  tickLen() { return BEAT / this.tempo / 8; }
  update(dt) {
    dt = Math.min(dt, 0.1);
    const want = (this.audio.tempo ? this.audio.tempo() : 1) * this.pace; this.tempo += (want - this.tempo) * Math.min(1, dt * 1.5);
    this.pulse = Math.max(0, this.pulse - dt * 3.2);
    this.acc += dt; let guard = 0;
    while (this.acc >= this.tickLen() && guard++ < 12) {
      this.acc -= this.tickLen();
      const per = (this.unit === 8 ? 4 : 8) / (this.state.drop ? 2 : 1);
      if (this.tick % per === 0) this.step(per);
      this.tick++;
      if (this.onTick) for (let k = 0; k < this.speed; k++) this.onTick();
    }
  }
  step(per) {
    const s = this.state, dur = this.tickLen() * per;
    if (!s.drop || this.half !== 1) this.pulse = 1;
    this.audio.step({ beat: this.beat % this.beats, beats: this.beats, unit: this.unit, dur, def: null, slot: 0, lvl: 1, drop: s.drop, boss: s.boss, ready: false, sig: { prog: s.prog, kills: s.kills, bossHp: s.bossHp } });
    if (s.drop) { this.half = this.half === 0 ? 1 : 0; if (this.half === 0) this.beat++; } else { this.half = 0; this.beat++; }
    if (this.beat % this.beats === 0 && this.half === 0) this.bar++;
  }
}
