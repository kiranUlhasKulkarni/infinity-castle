import { BIWA } from '../config.js';

/**
 * Sound effects, all synthesised with WebAudio (no files needed):
 *  • the Biwa strum — Karplus-Strong plucked strings tuned like a biwa
 *    (B-E-F#-B), struck in a fast rake, with the buzzy "sawari" grit and a
 *    bachi (plectrum) slap, through a long hall reverb,
 *  • wooden footsteps, landing thuds, crow caws, the wind of freefall.
 * Set BIWA.sampleUrl in config.js to use a real recording instead.
 * The AudioContext is created/resumed on the first click (autoplay policy).
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.build();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    // a brick-wall limiter after the glue compressor (loud strikes never clip), then the mute stage
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.0005;
    limiter.release.value = 0.12;
    // and a soft-knee safety clipper for whatever slips past the limiter's attack (linear below 0.7)
    const safety = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, a = Math.abs(x); // (the shaper clamps its input to ±1: tops out at ~0.92)
      curve[i] = a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
    }
    safety.curve = curve;
    safety.oversample = '2x';
    this.out = ctx.createGain();
    this.out.gain.value = this.muted ? 0 : 1;
    this.master.connect(comp).connect(limiter).connect(safety).connect(this.out).connect(ctx.destination);
    this.limiter = limiter;
    // hall reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.2, 2.6);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.5;
    this.reverb.connect(this.wet).connect(this.master);
    this.strumBuffer = this.renderStrum();
    if (BIWA.sampleUrl) {
      fetch(BIWA.sampleUrl)
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => (this.strumBuffer = buf))
        .catch((e) => console.warn('[audio] biwa sample failed, using the synthesized strum', e));
    }
    // continuous wind (gain follows fall speed)
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(2);
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.015;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    noise.start();
    this.ready = true;
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  impulse(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  /** Karplus-Strong rake across four biwa strings, rendered once into a buffer. */
  renderStrum() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 3.2);
    const out = new Float32Array(len);
    const notes = [61.74, 82.41, 92.5, 123.47]; // B1 E2 F#2 B2
    notes.forEach((f, s) => {
      const start = Math.floor(sr * (0.004 + s * 0.022));
      const N = Math.round(sr / f);
      const buf = new Float32Array(N);
      let prev = 0;
      for (let i = 0; i < N; i++) {
        const w = Math.random() * 2 - 1;
        prev = prev * 0.35 + w * 0.65; // slightly darker pluck
        buf[i] = prev;
      }
      let idx = 0;
      const decay = 0.9965 - s * 0.0004;
      for (let n = start; n < len; n++) {
        const a = buf[idx];
        const b = buf[(idx + 1) % N];
        const y = 0.5 * (a + b) * decay;
        buf[idx] = y;
        idx = (idx + 1) % N;
        out[n] += a * (0.9 - s * 0.08);
      }
    });
    // bachi slap: a short bright noise transient
    for (let i = 0; i < sr * 0.03; i++) out[i] += (Math.random() * 2 - 1) * Math.pow(1 - i / (sr * 0.03), 3) * 0.9;
    // sawari: the biwa's buzzing bridge → asymmetric soft clipping
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const x = out[i] * 1.6;
      out[i] = Math.tanh(x + 0.25 * x * x) - Math.tanh(0.0);
      peak = Math.max(peak, Math.abs(out[i]));
    }
    const b = ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (out[i] / (peak || 1)) * 0.95;
    return b;
  }

  strum() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.strumBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 45;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2400;
    presence.gain.value = 5;
    const g = ctx.createGain();
    g.gain.value = 1.0;
    src.connect(hp).connect(presence).connect(g);
    g.connect(this.master);
    g.connect(this.reverb);
    src.start();
    // a sub "boom" under the strum: the castle shifting
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(70, ctx.currentTime + 0.05);
    o.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 2.2);
    og.gain.setValueAtTime(0.0001, ctx.currentTime);
    og.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.12);
    og.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2.4);
    o.connect(og).connect(this.master);
    o.start();
    o.stop(ctx.currentTime + 2.5);
  }

  /** A soft, warm wind-chime shimmer (the 'K' moment): a few sine bells into the hall. */
  chime() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    [659.25, 987.77, 1318.5, 1479.98].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = t0 + i * 0.11;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07 / (1 + i * 0.4), t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
      o.connect(g);
      g.connect(this.master);
      g.connect(this.reverb);
      o.start(t);
      o.stop(t + 2.7);
    });
  }

  step(speed) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const v = Math.min(1, 0.25 + speed / 12);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(150 + Math.random() * 60, t);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(g).connect(this.master);
    g.connect(this.reverb);
    o.start(t);
    o.stop(t + 0.13);
    const n = ctx.createBufferSource();
    n.buffer = this.noiseShort ??= this.noiseBuffer(0.05);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1800 + Math.random() * 800;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.06 * v, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    n.connect(f).connect(ng).connect(this.master);
    n.start(t);
  }

  /** A wading step / splash in shallow water: a filtered slosh plus a small bubble "plip". */
  splash(strength = 0.3) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseSplash ??= this.noiseBuffer(0.4);
    n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900 + Math.random() * 500, t);
    f.frequency.exponentialRampToValueAtTime(420, t + 0.25);
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * strength, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18 + strength * 0.3);
    n.connect(f).connect(g).connect(this.master);
    g.connect(this.reverb);
    n.start(t);
    n.stop(t + 0.5);
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f0 = 500 + Math.random() * 400;
    o.frequency.setValueAtTime(f0, t + 0.03);
    o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.09);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t + 0.03);
    og.gain.exponentialRampToValueAtTime(0.05 * strength, t + 0.04);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(this.master);
    o.start(t + 0.03);
    o.stop(t + 0.12);
  }

  /** The Icicle Breath: a long frozen exhale (hiss falling through a band) over a low groan. */
  iceBreath() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseLong ??= this.noiseBuffer(2);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.7;
    f.frequency.setValueAtTime(5200, t);
    f.frequency.exponentialRampToValueAtTime(900, t + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    n.connect(f).connect(g).connect(this.master);
    g.connect(this.reverb);
    n.start(t);
    n.stop(t + 1.7);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(55, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 1.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.18, t + 0.2);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(lp).connect(og).connect(this.master);
    og.connect(this.reverb);
    o.start(t);
    o.stop(t + 1.5);
  }

  /** Moon Breathing: a blade's hiss through the air and a ringing cut. */
  /**
   * Moon Breathing — a layered, cinematic slash. power 1 = the hall-wide strike,
   * ~0.6 = one of the cascade crescents after it; pan = the side it sweeps toward.
   *  • a razor-sharp metallic whoosh (high-passed noise, a band sweeping 9 k → 1.2 kHz,
   *    panned across the stereo field) and the bright "shing" of the cut,
   *  • an inharmonic ring off the blade (bell-like partials, slightly detuned pairs beating),
   *  • a deep sub-bass air-cleave boom (74 → 28 Hz) with a low thump under it,
   *  • an eerie shimmer of crescent harmonics with tremolo, and a crackle of sparks.
   * It all goes through the master compressor and the brick-wall limiter, so it is loud without clipping.
   */
  slash(power = 1, pan = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const P = Math.max(0.2, Math.min(1.2, power));
    const t = ctx.currentTime + 0.005;
    const rnd = Math.random;
    const env = (param, at, attack, peak, end) => {
      param.setValueAtTime(0.0001, at);
      param.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
      param.exponentialRampToValueAtTime(0.0001, at + end);
    };
    const panner = (from, to, dur) => {
      if (!ctx.createStereoPanner) return ctx.createGain();
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(from, t);
      p.pan.linearRampToValueAtTime(to, t + dur);
      return p;
    };
    const bus = ctx.createGain();
    bus.gain.value = 0.5; // (the layers sum hot: the compressor and limiter carry the loudness)
    bus.connect(this.master);
    const send = ctx.createGain(); // into the hall reverb
    send.gain.value = 0.6;
    send.connect(this.reverb);
    const noise = (this.slashNoise ??= this.noiseBuffer(1.5));
    const src = (dur) => {
      const n = ctx.createBufferSource();
      n.buffer = noise;
      n.start(t, rnd() * 0.3);
      n.stop(t + dur);
      return n;
    };
    const s = Math.sign(pan) || 1;
    // razor whoosh
    {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 900;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(9000, t);
      bp.frequency.exponentialRampToValueAtTime(1200, t + 0.34);
      const g = ctx.createGain();
      env(g.gain, t, 0.014, 1.1 * P, 0.48);
      src(0.6).connect(hp).connect(bp).connect(g).connect(panner(-0.85 * s, 0.85 * s, 0.32)).connect(bus);
      g.connect(send);
    }
    // the cut's "shing"
    {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5200;
      const pk = ctx.createBiquadFilter();
      pk.type = 'peaking';
      pk.frequency.value = 7400;
      pk.Q.value = 3;
      pk.gain.value = 9;
      const g = ctx.createGain();
      env(g.gain, t + 0.03, 0.002, 0.5 * P, 0.14);
      src(0.25).connect(hp).connect(pk).connect(g).connect(bus);
      g.connect(send);
    }
    // the blade rings: inharmonic partials, each with a slightly detuned twin
    {
      const f0 = 1120 * (0.95 + rnd() * 0.1);
      [[1, 0.09], [2.76, 0.06], [5.4, 0.04], [8.93, 0.026], [13.3, 0.016]].forEach(([r, a], i) => {
        for (const det of [0, 1.8 + i]) {
          const o = ctx.createOscillator();
          o.frequency.value = f0 * r + det;
          const g = ctx.createGain();
          env(g.gain, t + 0.03, 0.003, a * P, 2.4 / (1 + i * 0.45));
          o.connect(g).connect(bus);
          g.connect(send);
          o.start(t + 0.03);
          o.stop(t + 2.6);
        }
      });
    }
    // sub-bass air-cleave boom, and the thump of displaced air
    {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(74, t);
      o.frequency.exponentialRampToValueAtTime(28, t + 0.7);
      const g = ctx.createGain();
      env(g.gain, t + 0.01, 0.014, 0.95 * P * P, 1.25);
      o.connect(g).connect(bus);
      o.start(t);
      o.stop(t + 1.35);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 170;
      lp.Q.value = 0.9;
      const tg = ctx.createGain();
      env(tg.gain, t + 0.01, 0.004, 1.3 * P * P, 0.32);
      src(0.4).connect(lp).connect(tg).connect(bus);
    }
    // the eerie shimmer: crescent harmonics with a tremolo, mostly in the reverb
    {
      const trem = ctx.createGain();
      trem.gain.value = 0.55;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 9 + rnd() * 3;
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      lfo.connect(depth).connect(trem.gain);
      lfo.start(t);
      lfo.stop(t + 3.1);
      const g = ctx.createGain();
      env(g.gain, t + 0.08, 0.22, 0.05 * P, 2.9);
      trem.connect(g);
      g.connect(bus);
      const wet = ctx.createGain();
      wet.gain.value = 1.4;
      g.connect(wet).connect(this.reverb);
      for (const f of [1567.98, 2349.32, 3135.96, 3729.31]) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 1.012, t + 0.08);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.9); // settling into tune, slightly sour
        o.connect(trem);
        o.start(t + 0.08);
        o.stop(t + 3.1);
      }
    }
    // crackle: sparse sparks off the crescents
    {
      const c = ctx.createBufferSource();
      c.buffer = this.crackleBuffer ??= this.renderCrackle();
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3400;
      bp.Q.value = 0.8;
      const g = ctx.createGain();
      g.gain.value = 0.55 * P;
      c.connect(bp).connect(g).connect(panner(0.6 * s, -0.6 * s, 1.2)).connect(bus);
      g.connect(send);
      c.start(t + 0.06);
    }
  }

  /** 1.4 s of crackle: sharp ticks, dense at first and thinning out. */
  renderCrackle() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate, len = Math.floor(sr * 1.4);
    const b = ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const k = i / len;
      if (Math.random() < 0.004 * (1 - k) * (1 - k)) {
        const amp = (0.4 + Math.random() * 0.6) * (1 - k), sgn = Math.random() < 0.5 ? -1 : 1;
        for (let j = 0; j < 40 && i + j < len; j++) d[i + j] += sgn * amp * Math.exp(-j / 6) * (j % 2 ? -0.6 : 1);
      }
    }
    return b;
  }

  /** Sound on / off (the music toggle). Ramped, so there's no click. */
  setMuted(m) {
    m = !!m;
    if (m === this.muted) return;
    this.muted = m;
    if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.04);
  }

  /** An icicle striking: a glassy ping (kind 1 wood, 2 water, 3 wall). */
  iceHit(vol = 0.5, kind = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = kind === 2 ? 1400 : 2400 + Math.random() * 1800;
    for (const [mul, a] of [[1, 1], [2.76, 0.4]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = base * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06 * vol * a, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 2 ? 0.12 : 0.35));
      o.connect(g).connect(this.master);
      g.connect(this.reverb);
      o.start(t);
      o.stop(t + 0.4);
    }
    if (kind === 2) this.splash(0.25 * vol);
    else this.step(4 * vol); // the thunk into wood / paper
  }

  thud(strength = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7 * strength, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(this.master);
    g.connect(this.reverb);
    o.start(t);
    o.stop(t + 0.55);
    this.step(10);
  }

  caw(distance = 5) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const vol = Math.min(0.22, 1.2 / (1 + distance));
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    for (let k = 0; k < 2; k++) {
      const t = ctx.currentTime + k * 0.32;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(560 + Math.random() * 60, t);
      o.frequency.linearRampToValueAtTime(390, t + 0.22);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1350;
      f.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(f).connect(g);
      if (pan) g.connect(pan);
      else g.connect(this.master);
      o.start(t);
      o.stop(t + 0.3);
    }
    if (pan) {
      pan.connect(this.master);
      pan.connect(this.reverb);
    }
  }

  /** The castle's ambient wind bed: 1 normal, 0 silent (Koyuki's memory). */
  ambient(k) {
    if (!this.ready) return;
    this.ambientK = k;
    this.windGain.gain.setTargetAtTime(0.015 * k, this.ctx.currentTime, 0.25);
  }

  /** Wind roar follows fall speed (0..1). */
  setWind(amount) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.015 * (this.ambientK ?? 1) + amount * 0.32, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(500 + amount * 1400, t, 0.2);
  }
}
