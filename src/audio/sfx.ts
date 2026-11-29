const MUTE_KEY = 'bos_muted';

/**
 * All sounds are synthesised at runtime: zero audio assets to download.
 * No continuous ambience / wind / crowd-drone bed — silence between shots,
 * with crisp basketball SFX and reactive crowd only on outcomes.
 * SFX paths are identical for control and near_miss (miss_feedback A/B).
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = localStorage.getItem(MUTE_KEY) === '1';

  /** Must run inside a user gesture (iOS). */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.18;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(comp).connect(this.ctx.destination);
      this.noise = this.makeNoise(2);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  private makeNoise(seconds: number): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private noiseSource(loop = false): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = loop;
    return src;
  }

  private get ready(): boolean {
    return !!this.ctx && !!this.master && this.ctx.state === 'running';
  }

  private env(gain: GainNode, t: number, peak: number, attack: number, decay: number): void {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + Math.max(0.001, attack));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /** Soft UI tick while the meter fills. */
  tick(progress: number): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const gn = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 640 + progress * 720;
    this.env(gn, t, 0.035, 0.002, 0.04);
    o.connect(gn).connect(this.master!);
    o.start(t);
    o.stop(t + 0.06);
  }

  /** Warm chime when the meter enters the make zone. */
  zone(): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const gn = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      this.env(gn, t + i * 0.028, 0.045, 0.004, 0.14);
      o.connect(gn).connect(this.master!);
      o.start(t + i * 0.028);
      o.stop(t + 0.22);
    });
  }

  /** Subtle soft upward air puff on ball release. */
  release(): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.85;
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(2400, t + 0.16);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(0.12, t + 0.018);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(bp).connect(gn).connect(this.master!);
    src.start(t);
    src.stop(t + 0.22);
  }

  /** Crisp nylon-net swish: high-bandpass noise sweep + light bright sparkle. */
  swish(): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    // Silk nylon sweep
    const src = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.15;
    bp.frequency.setValueAtTime(9200, t);
    bp.frequency.exponentialRampToValueAtTime(2800, t + 0.22);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(0.48, t + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    src.connect(bp).connect(hp).connect(gn).connect(this.master!);
    src.start(t);
    src.stop(t + 0.32);

    // Soft secondary rustle (net settle)
    const rustle = this.noiseSource();
    const rp = ctx.createBiquadFilter();
    rp.type = 'bandpass';
    rp.Q.value = 0.7;
    rp.frequency.setValueAtTime(4200, t + 0.04);
    rp.frequency.exponentialRampToValueAtTime(1600, t + 0.26);
    const rg = ctx.createGain();
    this.env(rg, t + 0.04, 0.14, 0.02, 0.22);
    rustle.connect(rp).connect(rg).connect(this.master!);
    rustle.start(t + 0.04);
    rustle.stop(t + 0.32);

    // Light bright sparkle chime (clean make accent)
    [2637, 3136].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      this.env(g, t + 0.02 + i * 0.035, 0.028, 0.004, 0.18);
      o.connect(g).connect(this.master!);
      o.start(t + 0.02 + i * 0.035);
      o.stop(t + 0.28);
    });
  }

  /** Hollow metallic rim clang + quick damped body thud. */
  clang(strength: number): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    // Inharmonic metallic partials (rim)
    const base = 455;
    [1, 2.41, 3.87, 5.52, 7.1].forEach((ratio, i) => {
      const o = ctx.createOscillator();
      const gn = ctx.createGain();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(base * ratio, t);
      o.frequency.exponentialRampToValueAtTime(base * ratio * 0.97, t + 0.18);
      this.env(gn, t, (0.28 * s) / (1 + i * 0.85), 0.0015, 0.18 + s * 0.22 - i * 0.025);
      o.connect(gn).connect(this.master!);
      o.start(t);
      o.stop(t + 0.55);
    });
    // Transient metal click
    const click = this.noiseSource();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const cg = ctx.createGain();
    this.env(cg, t, 0.22 * s, 0.001, 0.035);
    click.connect(hp).connect(cg).connect(this.master!);
    click.start(t);
    click.stop(t + 0.06);
    // Quick damped thud into the rim
    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(110, t);
    thud.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    this.env(tg, t, 0.28 * s, 0.002, 0.1);
    thud.connect(tg).connect(this.master!);
    thud.start(t);
    thud.stop(t + 0.14);
    // Believable short bounce that follows a brick
    this.bounce(0.55 * s);
  }

  /** Crisp wooden / acrylic backboard tap + light rim rattle. */
  board(strength: number): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));

    // Wooden / acrylic tap body
    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(210, t);
    body.frequency.exponentialRampToValueAtTime(95, t + 0.09);
    this.env(bg, t, 0.42 * s, 0.002, 0.11);
    body.connect(bg).connect(this.master!);
    body.start(t);
    body.stop(t + 0.16);

    // Sharp surface slap (acrylic edge)
    const slap = this.noiseSource();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const sg = ctx.createGain();
    this.env(sg, t, 0.28 * s, 0.001, 0.055);
    slap.connect(lp).connect(sg).connect(this.master!);
    slap.start(t);
    slap.stop(t + 0.08);

    // Light rim rattle after the bank
    const rattleAt = t + 0.045;
    [620, 980, 1480].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      this.env(g, rattleAt + i * 0.012, (0.07 * s) / (i + 1), 0.002, 0.08);
      o.connect(g).connect(this.master!);
      o.start(rattleAt + i * 0.012);
      o.stop(rattleAt + 0.16);
    });
  }

  /** Pitched membrane basketball bounce thump. */
  bounce(strength: number): void {
    if (!this.ready || strength < 0.05) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const s = Math.min(1, strength);

    const o = ctx.createOscillator();
    const gn = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155 + s * 25, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.1);
    this.env(gn, t, 0.42 * s, 0.0015, 0.11);
    o.connect(gn).connect(this.master!);
    o.start(t);
    o.stop(t + 0.16);

    // Brief leather / membrane slap noise
    const src = this.noiseSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.value = 280;
    const ng = ctx.createGain();
    this.env(ng, t, 0.16 * s, 0.001, 0.05);
    src.connect(bp).connect(ng).connect(this.master!);
    src.start(t);
    src.stop(t + 0.08);
  }

  /**
   * Reactive crowd only (no continuous bed).
   * cheer/roar on makes; ooh/aww on misses — formant-shaped noise.
   */
  crowd(kind: 'cheer' | 'roar' | 'ooh' | 'aww'): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;

    const dur = kind === 'roar' ? 1.55 : kind === 'cheer' ? 1.05 : 0.85;
    const peak = kind === 'roar' ? 0.42 : kind === 'cheer' ? 0.28 : 0.2;
    const attack = kind === 'ooh' || kind === 'aww' ? 0.08 : 0.06;

    const formants: [number, number][] =
      kind === 'ooh'
        ? [
            [380, 7],
            [780, 9],
            [1200, 6],
          ]
        : kind === 'aww'
          ? [
              [520, 6],
              [900, 8],
              [1400, 5],
            ]
          : [
              [580, 2.2],
              [1450, 2.8],
              [2450, 3.4],
            ];

    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(peak, t + attack);
    if (kind === 'ooh' || kind === 'aww') {
      // Brief collective sigh — swell then fade quickly
      out.gain.exponentialRampToValueAtTime(peak * 0.55, t + 0.28);
      out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      out.gain.setValueAtTime(peak, t + attack + 0.2);
      out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    out.connect(this.master!);

    for (const [freq, q] of formants) {
      const src = this.noiseSource(true);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = q;
      if (kind === 'ooh') {
        bp.frequency.setValueAtTime(freq * 1.05, t);
        bp.frequency.linearRampToValueAtTime(freq * 1.2, t + 0.22);
        bp.frequency.exponentialRampToValueAtTime(freq * 0.72, t + dur);
      } else if (kind === 'aww') {
        bp.frequency.setValueAtTime(freq * 1.08, t);
        bp.frequency.exponentialRampToValueAtTime(freq * 0.58, t + dur);
      } else {
        bp.frequency.setValueAtTime(freq * 0.92, t);
        bp.frequency.linearRampToValueAtTime(freq * 1.08, t + dur * 0.45);
      }
      const g2 = ctx.createGain();
      g2.gain.value = 1 / formants.length;
      src.connect(bp).connect(g2).connect(out);
      src.start(t, Math.random() * 0.8);
      src.stop(t + dur + 0.05);
    }

    // Soft murmur underlayer for sighs
    if (kind === 'ooh' || kind === 'aww') {
      const mur = this.noiseSource(true);
      const mlp = ctx.createBiquadFilter();
      mlp.type = 'lowpass';
      mlp.frequency.value = 650;
      const mg = ctx.createGain();
      mg.gain.setValueAtTime(0.0001, t);
      mg.gain.exponentialRampToValueAtTime(0.08, t + 0.1);
      mg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9);
      mur.connect(mlp).connect(mg).connect(this.master!);
      mur.start(t);
      mur.stop(t + dur);
    }

    // Bright crowd sparkles / whistles on cheer & roar (bigger on streaks)
    if (kind === 'roar' || kind === 'cheer') {
      const count = kind === 'roar' ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const o = ctx.createOscillator();
        const gw = ctx.createGain();
        const start = t + 0.08 + i * 0.12 + Math.random() * 0.08;
        o.type = 'sine';
        o.frequency.setValueAtTime(1900 + Math.random() * 500, start);
        o.frequency.linearRampToValueAtTime(2650 + Math.random() * 350, start + 0.14);
        o.frequency.linearRampToValueAtTime(2100, start + 0.26);
        this.env(gw, start, kind === 'roar' ? 0.032 : 0.022, 0.02, 0.22);
        o.connect(gw).connect(this.master!);
        o.start(start);
        o.stop(start + 0.32);
      }
    }
  }

  /** Clean, warm end-of-round buzzer (not harsh). */
  buzzer(): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gn = ctx.createGain();
    o.type = 'square';
    o2.type = 'sine';
    o.frequency.value = 196;
    o2.frequency.value = 392;
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
    gn.gain.setValueAtTime(0.14, t + 0.42);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
    o.connect(lp);
    o2.connect(lp);
    lp.connect(gn).connect(this.master!);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.62);
    o2.stop(t + 0.62);
  }

  fanfare(good: boolean): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + 0.05;
    const notes = good ? [523.25, 659.25, 783.99, 1046.5] : [392, 466.16, 523.25];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const gn = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      this.env(gn, t + i * 0.09, 0.11, 0.01, 0.45);
      o.connect(gn).connect(this.master!);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 0.55);
    });
    // Bigger reactive cheer on a strong round finish
    if (good) this.crowd('roar');
  }

  /** Soft, warm UI click. */
  click(): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const gn = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(920, t);
    o.frequency.exponentialRampToValueAtTime(480, t + 0.045);
    this.env(gn, t, 0.05, 0.002, 0.055);
    o.connect(gn).connect(this.master!);
    o.start(t);
    o.stop(t + 0.08);
  }

  /**
   * Formerly lifted a continuous crowd bed during slow-mo.
   * Kept as a no-op so call sites stay stable — no bridge-like drone.
   */
  swell(_on: boolean): void {
    /* intentional: silence between shots; no continuous ambience */
  }
}

export const sfx = new Sfx();

export function haptic(pattern: number | number[]): void {
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* unsupported */
    }
  }
}
