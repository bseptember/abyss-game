// Every sound in ABYSS, made on the spot. Air, iron and one bell.
// Nothing is created or played before the player's first press.

import type { Sound } from './themes';

const MUTE_KEY = 'abyss-muted';
const LEVEL = 0.85;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;
  // Each level rings its own notes and hums its own drone. The Shaft's: D minor pentatonic.
  private place: Sound = { low: 73.42, air: 210, scale: [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0, 440.0, 523.25], extra: 'none' };
  private nextExtra = 0;
  private beat = 0;
  private bed: {
    out: GainNode; air: BiquadFilterNode; airGain: GainNode; hiss: GainNode;
    low: OscillatorNode; low2: OscillatorNode; throb: OscillatorNode; throbDepth: GainNode; parts: AudioScheduledSourceNode[];
  } | null = null;

  constructor(private lite: boolean) {
    try { this.muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* ok */ }
  }

  isMuted() { return this.muted; }

  setPlace(sound: Sound) { this.place = sound; }

  setMuted(muted: boolean) {
    this.muted = muted;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ok */ }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : LEVEL, this.ctx.currentTime, 0.03);
  }

  /** Call from a press. Builds the sound system the first time. */
  resume() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => { /* ok */ });
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => { /* ok */ });
  }

  /** Back from a hidden tab: only wakes a system that already exists. */
  wake() {
    if (this.ctx) this.resume();
  }

  private build() {
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 6;
      // A compressor lets the first few milliseconds of a crash through, so leave room above it.
      const room = ctx.createGain();
      room.gain.value = 0.8;
      limiter.connect(room);
      room.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : LEVEL;
      this.master.connect(limiter);
      this.dry = ctx.createGain();
      this.dry.connect(this.master);

      const n = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;

      this.wet = ctx.createGain();
      if (this.lite) {
        // Phones: two crossed echoes that darken as they fade. Next to nothing to run.
        this.wet.gain.value = 0.42;
        const a = ctx.createDelay(0.5), b = ctx.createDelay(0.5), dark = ctx.createBiquadFilter(), back = ctx.createGain();
        a.delayTime.value = 0.113;
        b.delayTime.value = 0.171;
        dark.type = 'lowpass';
        dark.frequency.value = 1900;
        back.gain.value = 0.46;
        this.wet.connect(a);
        a.connect(dark);
        dark.connect(b);
        b.connect(back);
        back.connect(a);
        dark.connect(this.master);
        b.connect(this.master);
        return;
      }
      // The shaft's echo: a long dark tail.
      const len = Math.floor(ctx.sampleRate * 2.6);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < ir.numberOfChannels; c++) {
        const b = ir.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.48 * t);
          b[i] = lp * Math.pow(1 - t, 2.6);
        }
      }
      const echo = ctx.createConvolver();
      echo.buffer = ir;
      this.wet.gain.value = 0.5;
      this.wet.connect(echo);
      echo.connect(this.master);
    } catch { this.ctx = null; }
  }

  // ─── Building blocks ─────────────────

  private env(peak: number, at: number, attack: number, decay: number) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    return g;
  }

  private out(node: AudioNode, pan = 0, send = 0.5) {
    const ctx = this.ctx!;
    let last = node;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p);
      last = p;
    }
    last.connect(this.dry!);
    if (send > 0 && this.wet) {
      const s = ctx.createGain();
      s.gain.value = send;
      last.connect(s);
      s.connect(this.wet);
    }
  }

  private tone(type: OscillatorType, f0: number, f1: number, peak: number, at: number, attack: number, decay: number, pan = 0, send = 0.5) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = this.env(peak, at, attack, decay), end = at + attack + decay;
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, end);
    o.connect(g);
    this.out(g, pan, send);
    o.start(at);
    o.stop(end + 0.03);
  }

  private gust(type: BiquadFilterType, f0: number, f1: number, q: number, peak: number, at: number, attack: number, decay: number, pan = 0, send = 0.4) {
    const ctx = this.ctx!, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = this.env(peak, at, attack, decay), end = at + attack + decay;
    s.buffer = this.noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, end);
    s.connect(f);
    f.connect(g);
    this.out(g, pan, send);
    s.start(at, Math.random() * 1.2, attack + decay + 0.05);
  }

  private ready() { return !!(this.ctx && this.dry && this.noise); }

  // ─── The fall itself ─────────────────

  startFall() {
    if (!this.ready()) return;
    this.stopFall(0.02);
    const ctx = this.ctx!, now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.exponentialRampToValueAtTime(1, now + 0.9);
    out.connect(this.dry!);

    const loop = () => { const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; return s; };
    // rushing air
    const a = loop(), air = ctx.createBiquadFilter(), airGain = ctx.createGain();
    air.type = 'bandpass'; air.frequency.value = this.place.air; air.Q.value = 0.7; airGain.gain.value = 0.10;
    a.connect(air); air.connect(airGain); airGain.connect(out);
    const b = loop(), hp = ctx.createBiquadFilter(), hiss = ctx.createGain();
    hp.type = 'highpass'; hp.frequency.value = 3800; hiss.gain.value = 0;
    b.playbackRate.value = 0.83;
    b.connect(hp); hp.connect(hiss); hiss.connect(out);
    // the shaft's own tone, two notes just apart so it moves
    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.15;
    const low = ctx.createOscillator(), low2 = ctx.createOscillator();
    low.frequency.value = this.place.low; low2.frequency.value = this.place.low * 1.0065;
    low2.type = 'triangle';
    low.connect(lowGain); low2.connect(lowGain); lowGain.connect(out);
    // a throb that tightens as you speed up
    const throb = ctx.createOscillator(), throbDepth = ctx.createGain();
    throb.frequency.value = 1.3; throbDepth.gain.value = 0.05;
    throb.connect(throbDepth); throbDepth.connect(lowGain.gain);
    const parts = [a, b, low, low2, throb];
    parts.forEach((p) => p.start(now));
    this.bed = { out, air, airGain, hiss, low, low2, throb, throbDepth, parts };

    // the drop: a deep intake of air and the floor going
    this.gust('bandpass', 160, 1500, 0.9, 0.34, now, 0.42, 0.75, 0, 0.6);
    this.tone('sine', 118, 33, 0.5, now + 0.02, 0.03, 1.0, 0, 0.2);
  }

  /** t: 0 at the start of a run, 1 at full speed. */
  setFall(t: number) {
    if (!this.bed || !this.ctx) return;
    const n = this.ctx.currentTime, b = this.bed, k = 0.25;
    b.air.frequency.setTargetAtTime(this.place.air + t * 1250, n, k);
    b.airGain.gain.setTargetAtTime(0.10 + t * 0.15, n, k);
    b.hiss.gain.setTargetAtTime(t * t * 0.035, n, k);
    b.low.frequency.setTargetAtTime(this.place.low * (1 + t * 0.5), n, k);
    b.low2.frequency.setTargetAtTime(this.place.low * 1.0065 * (1 + t * 0.505), n, k);
    if (n >= this.nextExtra) this.ambient(n);
    b.throb.frequency.setTargetAtTime(1.3 + t * 4.2, n, k);
    b.throbDepth.gain.setTargetAtTime(0.05 + t * 0.06, n, k);
  }

  /** A small sound of the place: water, clockwork, wind or coil. */
  private ambient(t: number) {
    const e = this.place.extra, r = Math.random(), pan = Math.random() * 1.4 - 0.7;
    this.nextExtra = t + 2;
    if (e === 'drip') {
      this.tone('sine', 900 + r * 900, 420 + r * 300, 0.05, t, 0.003, 0.16, pan, 0.9);
      this.nextExtra = t + 0.5 + r * 1.6;
    } else if (e === 'tick') {
      this.gust('bandpass', this.beat++ % 2 ? 2500 : 3400, 2000, 9, 0.11, t, 0.001, 0.03, this.beat % 2 ? 0.4 : -0.4, 0.3);
      this.nextExtra = t + 0.42;
    } else if (e === 'wind') {
      this.gust('bandpass', 500 + r * 500, 1100 + r * 700, 7, 0.085, t, 0.9, 1.3, pan, 0.5);
      this.nextExtra = t + 1.8 + r * 2;
    } else if (e === 'hum') {
      this.tone('sawtooth', this.place.low * 2, this.place.low * 2.04, 0.022, t, 0.35, 0.7, pan, 0.4);
      this.tone('sine', this.place.low * 12, this.place.low * 16, 0.012, t + 0.5, 0.2, 0.4, -pan, 0.8);
      this.nextExtra = t + 1.5;
    }
  }

  /** Paused: the air holds its breath. */
  hush(on: boolean) {
    if (this.bed && this.ctx) this.bed.out.gain.setTargetAtTime(on ? 0.12 : 1, this.ctx.currentTime, 0.12);
  }

  stopFall(fade = 0.03) {
    const b = this.bed;
    if (!b || !this.ctx) return;
    this.bed = null;
    const n = this.ctx.currentTime;
    b.out.gain.cancelScheduledValues(n);
    b.out.gain.setTargetAtTime(0, n, fade);
    b.parts.forEach((p) => { try { p.stop(n + fade * 8 + 0.05); } catch { /* ok */ } });
    window.setTimeout(() => b.out.disconnect(), fade * 8000 + 200);
  }

  // ─── Moments ─────────────────────────

  /** A bulkhead goes by: heavy air on the side the opening was, and struck iron a step up the scale. */
  pass(count: number, pan: number, speed: number) {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime, f = this.place.scale[(count - 1) % this.place.scale.length] * (1 + (Math.random() - 0.5) * 0.008);
    const short = 1 - speed * 0.45;
    this.gust('bandpass', 900, 150, 0.8, 0.30, t, 0.012, 0.26 * short, -pan * 0.5, 0.35);
    this.tone('sine', 96, 46, 0.30, t, 0.006, 0.24 * short, 0, 0.1);
    this.tone('sine', f, f, 0.075, t, 0.004, 0.75 * short, pan * 0.6, 0.9);
    this.tone('sine', f * 2.76, f * 2.76, 0.026, t, 0.002, 0.34 * short, pan * 0.6, 0.8);
    if (!this.lite) this.tone('sine', f * 5.4, f * 5.4, 0.010, t, 0.002, 0.14, pan * 0.6, 0.6);
  }

  /** Close enough to strike sparks. */
  scrape(pan: number) {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime, r = 1 + (Math.random() - 0.5) * 0.25;
    this.gust('bandpass', 4300 * r, 1500 * r, 6, 0.55, t, 0.006, 0.20, pan, 0.6);
    this.gust('bandpass', 6900 * r, 5200 * r, 9, 0.30, t + 0.02, 0.004, 0.10, pan, 0.5);
    for (let i = 0; i < 4; i++) this.gust('highpass', 5200, 5200, 1, 0.12, t + 0.05 + Math.random() * 0.22, 0.001, 0.015, pan, 0.3);
  }

  private bell(f: number, at: number, peak: number) {
    const partials: [number, number, number][] = [[0.5, 0.6, 2.8], [1, 1, 2.4], [1.19, 0.5, 1.7], [1.5, 0.3, 1.3], [2, 0.45, 1.1], [2.74, 0.2, 0.6]];
    for (const [m, a, d] of partials) this.tone('sine', f * m, f * m, peak * a, at, 0.005, d * (this.lite ? 0.7 : 1), 0, 0.8);
  }

  depthMark() {
    if (this.ready()) this.bell(146.83, this.ctx!.currentTime, 0.11);
  }

  newBest() {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    [293.66, 440.0, 587.33].forEach((f, i) => this.bell(f, t + i * 0.16, 0.075));
  }

  /** The air stops dead. Then the hit, the pieces, and the shaft answering. */
  shatter() {
    this.stopFall(0.008);
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    this.tone('sine', 150, 26, 0.9, t, 0.003, 0.95, 0, 0.35);
    this.tone('triangle', 92, 40, 0.35, t, 0.002, 0.30, 0, 0.5);
    this.gust('lowpass', 5200, 240, 0.6, 0.75, t, 0.002, 0.55, 0, 0.8);
    this.gust('bandpass', 2600, 900, 3, 0.40, t, 0.001, 0.16, 0, 0.6);
    for (let i = 0; i < 12; i++) {
      const at = t + 0.05 + Math.pow(Math.random(), 1.6) * 0.95, f = 1700 + Math.random() * 4600;
      this.tone('sine', f, f * 0.985, 0.045 * (1 - i / 18), at, 0.001, 0.08 + Math.random() * 0.22, Math.random() * 1.6 - 0.8, 0.9);
    }
    this.tone('sine', 55, 36.7, 0.28, t + 0.28, 0.5, 2.4, 0, 0.5);
  }

  tick() {
    if (!this.ready()) return;
    this.tone('sine', 620 * (1 + Math.random() * 0.03), 560, 0.05, this.ctx!.currentTime, 0.002, 0.05, 0, 0.25);
  }

  press() {
    if (!this.ready()) return;
    const t = this.ctx!.currentTime;
    this.tone('sine', 190, 90, 0.28, t, 0.002, 0.11, 0, 0.3);
    this.gust('bandpass', 1900, 1200, 2, 0.16, t, 0.001, 0.035, 0, 0.4);
  }
}
