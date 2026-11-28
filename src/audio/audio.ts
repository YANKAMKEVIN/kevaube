import type { SfxName } from '../game/types';

/** Gamme pentatonique mineure (la), pour une harpe nordique discrète. */
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];

/** Son entièrement synthétisé : vent, oiseaux, harpe et effets d'interface. Aucun fichier audio. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private nextNote = 0;
  private nextBird = 0;
  private phrase = 0;
  music = 0.5;
  sfxVol = 0.7;

  /** À appeler depuis un geste utilisateur (politique des navigateurs). */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(c.destination);
    this.musicBus = c.createGain();
    this.sfxBus = c.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.setVolumes(this.music, this.sfxVol);
    // Vent : bruit rose filtré, modulé lentement.
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < len; i++) {
      b0 = 0.98 * b0 + 0.02 * (Math.random() * 2 - 1);
      d[i] = b0 * 6;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.6;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0.05;
    src.connect(this.windFilter).connect(this.windGain).connect(this.musicBus);
    src.start();
  }

  /** Coupe le son quand l'onglet est caché (le vent bouclé tournerait sinon dans le vide). */
  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  /** Rend le son au retour sur l'onglet, s'il avait déjà été débloqué par un geste. */
  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(music: number, sfx: number): void {
    this.music = music;
    this.sfxVol = sfx;
    if (!this.ctx) return;
    this.musicBus.gain.value = music;
    this.sfxBus.gain.value = sfx;
  }

  /** Ambiance selon l'heure, la saison et le froid. Appelé à chaque image. */
  ambient(hour: number, season: number, temp: number, running: boolean): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    const cold = Math.max(0, Math.min(1, (4 - temp) / 16));
    this.windGain.gain.setTargetAtTime(0.03 + cold * 0.09, now, 1.5);
    this.windFilter.frequency.setTargetAtTime(380 + cold * 500 + Math.sin(now * 0.21) * 120, now, 0.8);
    if (!running) return;
    const day = hour > 6 && hour < 20;
    if (now >= this.nextNote) this.harp(now, day, season);
    if (day && season < 3 && now >= this.nextBird) {
      this.bird(now);
      this.nextBird = now + 3 + Math.random() * 9;
    }
  }

  private harp(now: number, day: boolean, season: number): void {
    // Phrases lentes, plus rares la nuit, plus graves l'hiver.
    this.phrase++;
    const base = season === 3 ? 0 : 2;
    const len = 3 + (this.phrase % 3);
    for (let k = 0; k < len; k++) {
      const idx = Math.min(SCALE.length - 1, base + Math.floor(Math.abs(Math.sin(this.phrase * 1.7 + k * 2.3)) * 6));
      this.pluck(SCALE[idx]! * (day ? 1 : 0.5), now + k * 0.55, 0.12, this.musicBus);
    }
    this.nextNote = now + len * 0.55 + (day ? 4 : 7) + Math.random() * 5;
  }

  private pluck(f: number, t: number, vol: number, bus: GainNode, dur = 2.2): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const o2 = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o2.type = 'sine';
    o.frequency.value = f;
    o2.frequency.value = f * 2.005;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const g2 = c.createGain();
    g2.gain.value = 0.3;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(bus);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }

  private bird(now: number): void {
    const c = this.ctx!;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      const t = now + k * 0.13;
      const o = c.createOscillator();
      const g = c.createGain();
      const f = 2400 + Math.random() * 1600;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (0.7 + Math.random() * 0.6), t + 0.09);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.025, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
      o.connect(g).connect(this.musicBus);
      o.start(t);
      o.stop(t + 0.12);
    }
  }

  sfx(name: SfxName): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const bus = this.sfxBus;
    switch (name) {
      case 'click':
        this.tone(660, t, 0.05, 0.08, 'triangle');
        break;
      case 'open':
        this.tone(440, t, 0.08, 0.07, 'triangle');
        this.tone(660, t + 0.05, 0.08, 0.06, 'triangle');
        break;
      case 'place':
        this.thud(t);
        this.pluck(330, t + 0.02, 0.1, bus, 0.6);
        break;
      case 'deny':
        this.tone(180, t, 0.16, 0.12, 'square', 120);
        break;
      case 'good':
        this.pluck(523, t, 0.12, bus, 1);
        this.pluck(784, t + 0.08, 0.1, bus, 1.2);
        break;
      case 'bad':
        this.tone(147, t, 0.9, 0.09, 'sawtooth', 110);
        break;
      case 'chapter':
        [0, 2, 4, 5, 7].forEach((i, k) => this.pluck(SCALE[i]! * 2, t + k * 0.14, 0.13, bus, 2.4));
        break;
    }
  }

  private tone(f: number, t: number, dur: number, vol: number, type: OscillatorType, to?: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private thud(t: number): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.15);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + 0.2);
  }
}
