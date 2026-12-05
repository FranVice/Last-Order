/**
 * Efectos de sonido sintetizados con Web Audio: no hay archivos que descargar
 * ni licencias de terceros. Cada efecto es corto y discreto.
 * El contexto se crea al primer gesto del jugador (requisito de iOS/Chrome).
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambient: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private muted = false;
  /** Canal propio de la introducción: se corta entero al salir de ella. */
  private introBus: GainNode | null = null;
  private introSources: AudioScheduledSourceNode[] = [];

  /** Debe llamarse dentro de un gesto (pulsar «Empezar»). */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  suspend(): void {
    if (this.ctx?.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  private nodes(): { ctx: AudioContext; master: GainNode; noise: AudioBuffer } | null {
    if (!this.ctx || !this.master || !this.noise || this.ctx.state === 'closed') return null;
    return { ctx: this.ctx, master: this.master, noise: this.noise };
  }

  private noiseBurst(opts: { at?: number; dur: number; gain: number; type: BiquadFilterType; freq: number; q?: number; freqEnd?: number; pan?: number; dest?: AudioNode }) {
    const n = this.nodes();
    if (!n) return;
    const t = (opts.at ?? 0) + n.ctx.currentTime;
    const src = n.ctx.createBufferSource();
    src.buffer = n.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = n.ctx.createBiquadFilter();
    f.type = opts.type;
    f.frequency.setValueAtTime(opts.freq, t);
    if (opts.freqEnd) f.frequency.exponentialRampToValueAtTime(opts.freqEnd, t + opts.dur);
    f.Q.value = opts.q ?? 0.8;
    const g = n.ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + opts.dur);
    const p = n.ctx.createStereoPanner();
    p.pan.value = opts.pan ?? 0;
    src.connect(f).connect(g).connect(p).connect(opts.dest ?? n.master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + opts.dur + 0.05);
    if (opts.dest && opts.dest === this.introBus) this.introSources.push(src);
  }

  private tone(opts: { at?: number; dur: number; gain: number; type: OscillatorType; freq: number; freqEnd?: number; pan?: number; lowpass?: number; dest?: AudioNode }) {
    const n = this.nodes();
    if (!n) return;
    const t = (opts.at ?? 0) + n.ctx.currentTime;
    const o = n.ctx.createOscillator();
    o.type = opts.type;
    o.frequency.setValueAtTime(opts.freq, t);
    if (opts.freqEnd) o.frequency.exponentialRampToValueAtTime(opts.freqEnd, t + opts.dur);
    const g = n.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + opts.dur);
    const f = n.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = opts.lowpass ?? 8000;
    const p = n.ctx.createStereoPanner();
    p.pan.value = opts.pan ?? 0;
    o.connect(f).connect(g).connect(p).connect(opts.dest ?? n.master);
    o.start(t);
    o.stop(t + opts.dur + 0.05);
    if (opts.dest && opts.dest === this.introBus) this.introSources.push(o);
  }

  /** Disparo de pistola: chasquido + golpe grave + cola. */
  shot(pan = 0): void {
    this.noiseBurst({ dur: 0.09, gain: 0.9, type: 'highpass', freq: 1800, pan });
    this.tone({ dur: 0.14, gain: 0.7, type: 'sine', freq: 140, freqEnd: 45, pan });
    this.noiseBurst({ at: 0.02, dur: 0.45, gain: 0.16, type: 'lowpass', freq: 900, freqEnd: 200, pan });
  }

  /** Impacto en carne; a la cabeza suena más seco y agudo. */
  hit(head: boolean, pan = 0): void {
    this.noiseBurst({ at: 0.03, dur: head ? 0.12 : 0.16, gain: head ? 0.55 : 0.42, type: 'bandpass', freq: head ? 1300 : 520, q: 1.4, pan });
    this.tone({ at: 0.03, dur: 0.1, gain: 0.32, type: 'triangle', freq: head ? 260 : 120, freqEnd: 60, pan, lowpass: 900 });
    if (head) this.tone({ at: 0.05, dur: 0.07, gain: 0.12, type: 'square', freq: 1900, freqEnd: 900, pan, lowpass: 3000 });
  }

  /** Fallo: rebote lejano muy suave. */
  miss(pan = 0): void {
    this.tone({ at: 0.06, dur: 0.22, gain: 0.07, type: 'sine', freq: 2400 + Math.random() * 800, freqEnd: 900, pan });
    this.noiseBurst({ at: 0.05, dur: 0.12, gain: 0.08, type: 'highpass', freq: 3000, pan });
  }

  /** Caída de un infectado. */
  kill(pan = 0): void {
    this.noiseBurst({ at: 0.12, dur: 0.35, gain: 0.3, type: 'lowpass', freq: 380, freqEnd: 120, pan });
    this.tone({ at: 0.04, dur: 0.5, gain: 0.12, type: 'sawtooth', freq: 120, freqEnd: 55, pan, lowpass: 500 });
  }

  /** Golpe recibido: impacto sordo y latido. */
  hurt(): void {
    this.tone({ dur: 0.25, gain: 0.8, type: 'sine', freq: 90, freqEnd: 38 });
    this.noiseBurst({ dur: 0.18, gain: 0.35, type: 'lowpass', freq: 700, freqEnd: 150 });
    this.heartbeat(0.32);
  }

  heartbeat(at = 0): void {
    this.tone({ at, dur: 0.12, gain: 0.45, type: 'sine', freq: 62, freqEnd: 40 });
    this.tone({ at: at + 0.2, dur: 0.14, gain: 0.32, type: 'sine', freq: 56, freqEnd: 36 });
  }

  /** Gruñido de un infectado; más bajo cuanto más lejos. */
  groan(distance01: number, pan = 0, pitch = 1): void {
    const n = this.nodes();
    if (!n) return;
    const vol = 0.16 * (1 - distance01 * 0.8);
    const base = (70 + Math.random() * 30) * pitch;
    this.tone({ dur: 0.9, gain: vol, type: 'sawtooth', freq: base * 1.3, freqEnd: base, pan, lowpass: 420 + (1 - distance01) * 500 });
    this.tone({ dur: 0.8, gain: vol * 0.6, type: 'sawtooth', freq: base * 1.95, freqEnd: base * 1.4, pan, lowpass: 600 });
    this.noiseBurst({ dur: 0.7, gain: vol * 0.7, type: 'bandpass', freq: 600 * pitch, q: 3, pan });
  }

  /** Aviso de oleada: golpe grave lejano. */
  waveStart(): void {
    this.tone({ dur: 1.6, gain: 0.32, type: 'sine', freq: 55, freqEnd: 41 });
    this.tone({ dur: 1.4, gain: 0.08, type: 'triangle', freq: 110, freqEnd: 82, lowpass: 600 });
    this.noiseBurst({ dur: 1.2, gain: 0.08, type: 'lowpass', freq: 400, freqEnd: 80 });
  }

  gameOver(): void {
    this.tone({ dur: 2.4, gain: 0.35, type: 'sine', freq: 73, freqEnd: 30 });
    this.tone({ dur: 2.2, gain: 0.1, type: 'sawtooth', freq: 146, freqEnd: 60, lowpass: 400 });
  }

  /** Escopeta: estampido grave y largo. */
  shotgun(pan = 0): void {
    this.noiseBurst({ dur: 0.16, gain: 1, type: 'lowpass', freq: 3200, freqEnd: 500, pan });
    this.tone({ dur: 0.3, gain: 0.9, type: 'sine', freq: 95, freqEnd: 32, pan });
    this.noiseBurst({ at: 0.03, dur: 0.8, gain: 0.22, type: 'lowpass', freq: 700, freqEnd: 120, pan });
    // Corredera (bombeo) tras el disparo.
    this.noiseBurst({ at: 0.42, dur: 0.07, gain: 0.3, type: 'bandpass', freq: 1300, q: 1.6 });
    this.noiseBurst({ at: 0.56, dur: 0.08, gain: 0.32, type: 'bandpass', freq: 1000, q: 1.6 });
  }

  /** Cuchillo: silbido; en acierto, golpe seco. */
  knife(hit: boolean): void {
    this.noiseBurst({ dur: 0.16, gain: 0.32, type: 'bandpass', freq: 2600, freqEnd: 900, q: 3 });
    if (hit) {
      this.noiseBurst({ at: 0.06, dur: 0.12, gain: 0.5, type: 'bandpass', freq: 600, q: 1.2 });
      this.tone({ at: 0.06, dur: 0.1, gain: 0.35, type: 'triangle', freq: 150, freqEnd: 70, lowpass: 900 });
    }
  }

  /** Empieza la recarga: cargador fuera / cartucho. */
  reloadStart(shotgun: boolean): void {
    this.noiseBurst({ dur: 0.07, gain: 0.3, type: 'bandpass', freq: shotgun ? 1100 : 1800, q: 2 });
    this.tone({ dur: 0.05, gain: 0.16, type: 'square', freq: shotgun ? 500 : 800, freqEnd: 400, lowpass: 2000 });
  }

  /** Cambio de arma. */
  switchWeapon(): void {
    this.noiseBurst({ dur: 0.1, gain: 0.2, type: 'bandpass', freq: 900, q: 1 });
    this.noiseBurst({ at: 0.12, dur: 0.06, gain: 0.25, type: 'bandpass', freq: 1700, q: 2 });
  }

  /** Un infectado prepara la embestida: gruñido corto que sube. */
  meleePrep(pan = 0): void {
    this.tone({ dur: 0.5, gain: 0.26, type: 'sawtooth', freq: 110, freqEnd: 190, pan, lowpass: 700 });
    this.noiseBurst({ dur: 0.45, gain: 0.16, type: 'bandpass', freq: 500, q: 2, pan });
  }

  /** Embestida completada: golpe pesado contra el cuerpo. */
  meleeStrike(): void {
    this.tone({ dur: 0.22, gain: 0.9, type: 'sine', freq: 75, freqEnd: 30 });
    this.noiseBurst({ dur: 0.2, gain: 0.55, type: 'lowpass', freq: 1200, freqEnd: 200 });
    this.tone({ at: 0.02, dur: 0.4, gain: 0.18, type: 'sawtooth', freq: 220, freqEnd: 90, lowpass: 900 });
  }

  // ---------- Introducción ----------

  private introDest(): GainNode | null {
    const n = this.nodes();
    if (!n) return null;
    if (!this.introBus) {
      this.introBus = n.ctx.createGain();
      this.introBus.gain.value = 1;
      this.introBus.connect(n.master);
    }
    return this.introBus;
  }

  private introLoop(make: (ctx: AudioContext, dest: AudioNode) => AudioScheduledSourceNode[]): void {
    const n = this.nodes();
    const dest = this.introDest();
    if (!n || !dest) return;
    this.introSources.push(...make(n.ctx, dest));
  }

  /** Rotor del helicóptero (bucle con palas marcadas). `presence` 0..1 lo acerca o aleja. */
  introRotor(presence = 1): void {
    this.introLoop((ctx, dest) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260 + 300 * presence;
      const chop = ctx.createGain();
      chop.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 11;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.5;
      lfo.connect(lfoGain).connect(chop.gain);
      const out = ctx.createGain();
      out.gain.value = 0;
      out.gain.setTargetAtTime(0.55 * presence, ctx.currentTime, 0.4);
      src.connect(lp).connect(chop).connect(out).connect(dest);
      const hum = ctx.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 44;
      const humLp = ctx.createBiquadFilter();
      humLp.type = 'lowpass';
      humLp.frequency.value = 160;
      const humG = ctx.createGain();
      humG.gain.value = 0.12 * presence;
      hum.connect(humLp).connect(humG).connect(out);
      src.start();
      lfo.start();
      hum.start();
      this.rotorOut = out;
      return [src, lfo, hum];
    });
  }

  private rotorOut: GainNode | null = null;

  /** Baja el rotor (el helicóptero se aleja / pierde presencia). */
  introRotorFade(to: number, seconds = 1.5): void {
    const n = this.nodes();
    if (!n || !this.rotorOut) return;
    this.rotorOut.gain.setTargetAtTime(0.55 * to, n.ctx.currentTime, seconds / 3);
  }

  /** Viento y lluvia del entorno de la intro. */
  introWind(): void {
    this.introLoop((ctx, dest) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.playbackRate.value = 0.4;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 500;
      bp.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.12, ctx.currentTime, 1);
      src.connect(bp).connect(g).connect(dest);
      const rain = ctx.createBufferSource();
      rain.buffer = this.noise;
      rain.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 4500;
      const rg = ctx.createGain();
      rg.gain.value = 0;
      rg.gain.setTargetAtTime(0.05, ctx.currentTime, 1.5);
      rain.connect(hp).connect(rg).connect(dest);
      src.start();
      rain.start();
      return [src, rain];
    });
  }

  /** Radio: chasquido de apertura, estática entrecortada y pitido de cierre. */
  introRadio(seconds: number): void {
    const dest = this.introDest();
    if (!dest) return;
    this.tone({ dur: 0.08, gain: 0.25, type: 'square', freq: 1400, dest });
    this.noiseBurst({ at: 0.08, dur: 0.12, gain: 0.3, type: 'bandpass', freq: 1800, q: 1, dest });
    for (let t = 0.3; t < seconds; t += 0.22 + Math.random() * 0.25) {
      this.noiseBurst({ at: t, dur: 0.12 + Math.random() * 0.25, gain: 0.05 + Math.random() * 0.08, type: 'bandpass', freq: 1200 + Math.random() * 1400, q: 1.5, dest });
      // «Voz» lejana sugerida: formantes entrecortados.
      if (t < seconds - 1.2 && Math.random() < 0.7) this.tone({ at: t, dur: 0.12 + Math.random() * 0.15, gain: 0.05, type: 'sawtooth', freq: 140 + Math.random() * 60, lowpass: 1500, dest });
    }
    this.noiseBurst({ at: seconds - 0.9, dur: 0.8, gain: 0.22, type: 'bandpass', freq: 2200, q: 0.8, dest });
    this.tone({ at: seconds - 0.05, dur: 0.12, gain: 0.2, type: 'square', freq: 900, dest });
  }

  /** Pisadas al bajar del helicóptero. */
  introSteps(): void {
    const dest = this.introDest();
    if (!dest) return;
    for (let i = 0; i < 3; i++) {
      this.noiseBurst({ at: 0.4 + i * 0.45, dur: 0.12, gain: 0.3, type: 'lowpass', freq: 700, freqEnd: 180, dest });
      this.noiseBurst({ at: 0.42 + i * 0.45, dur: 0.06, gain: 0.08, type: 'highpass', freq: 2500, dest });
    }
  }

  /** Nota grave de tensión al ver al primer infectado. */
  introSting(): void {
    const dest = this.introDest();
    if (!dest) return;
    this.tone({ dur: 3, gain: 0.3, type: 'sine', freq: 55, freqEnd: 49, dest });
    this.tone({ at: 0.2, dur: 2.6, gain: 0.08, type: 'sawtooth', freq: 110, freqEnd: 98, lowpass: 500, dest });
    this.tone({ at: 1.1, dur: 1.4, gain: 0.07, type: 'sawtooth', freq: 90, freqEnd: 130, lowpass: 600, dest });
  }

  /** Corta todo el audio de la introducción (salir, saltar o terminar). */
  stopIntro(): void {
    const n = this.nodes();
    for (const src of this.introSources) {
      try {
        src.stop();
      } catch {
        /* ya detenido */
      }
    }
    this.introSources = [];
    if (this.introBus && n) {
      this.introBus.gain.cancelScheduledValues(n.ctx.currentTime);
      this.introBus.gain.setValueAtTime(0, n.ctx.currentTime);
      this.introBus.disconnect();
    }
    this.introBus = null;
    this.rotorOut = null;
  }

  /** Fuentes de la intro aún activas (para pruebas). */
  get introActive(): number {
    return this.introSources.length;
  }

  /** Gatillo sin balas. */
  dryFire(): void {
    this.tone({ dur: 0.05, gain: 0.25, type: 'square', freq: 1800, freqEnd: 1200, lowpass: 4000 });
    this.noiseBurst({ dur: 0.04, gain: 0.18, type: 'highpass', freq: 3500 });
  }

  /** Recarga completada: cargador dentro y corredera. */
  reload(): void {
    this.noiseBurst({ dur: 0.06, gain: 0.35, type: 'bandpass', freq: 2200, q: 2 });
    this.tone({ dur: 0.05, gain: 0.2, type: 'square', freq: 900, freqEnd: 600, lowpass: 2500 });
    this.noiseBurst({ at: 0.16, dur: 0.09, gain: 0.4, type: 'bandpass', freq: 1500, q: 1.5 });
    this.tone({ at: 0.17, dur: 0.06, gain: 0.25, type: 'square', freq: 700, freqEnd: 420, lowpass: 2000 });
  }

  /** Agacharse tras la barrera / asomarse. */
  cover(down: boolean): void {
    this.noiseBurst({ dur: 0.16, gain: 0.12, type: 'bandpass', freq: down ? 500 : 800, q: 0.8 });
  }

  /** El lanzador prepara un objeto: gruñido corto y áspero. */
  windup(pan = 0): void {
    this.tone({ dur: 0.45, gain: 0.2, type: 'sawtooth', freq: 160, freqEnd: 240, pan, lowpass: 900 });
    this.noiseBurst({ dur: 0.35, gain: 0.12, type: 'bandpass', freq: 900, q: 2, pan });
  }

  /** Objeto en el aire. */
  whoosh(pan = 0): void {
    this.noiseBurst({ dur: 0.9, gain: 0.14, type: 'bandpass', freq: 300, freqEnd: 1400, q: 2.5, pan });
  }

  /** El objeto rebota en el hormigón. */
  block(): void {
    this.tone({ dur: 0.2, gain: 0.55, type: 'triangle', freq: 180, freqEnd: 70, lowpass: 1200 });
    this.noiseBurst({ dur: 0.25, gain: 0.45, type: 'lowpass', freq: 2500, freqEnd: 400 });
    this.noiseBurst({ at: 0.08, dur: 0.4, gain: 0.12, type: 'highpass', freq: 2500 });
  }

  /** El objeto se rompe de un disparo en el aire. */
  shatter(pan = 0): void {
    this.noiseBurst({ dur: 0.3, gain: 0.4, type: 'highpass', freq: 2000, pan });
    this.tone({ dur: 0.12, gain: 0.15, type: 'triangle', freq: 900, freqEnd: 300, pan });
  }

  /** Pisada sobre asfalto mojado (al avanzar). */
  step(at = 0): void {
    this.noiseBurst({ at, dur: 0.12, gain: 0.22, type: 'lowpass', freq: 700, freqEnd: 180 });
    this.noiseBurst({ at: at + 0.02, dur: 0.08, gain: 0.08, type: 'highpass', freq: 2500 });
  }

  /** Respiración agitada durante la carrera (inspirar / espirar). */
  breath(at = 0): void {
    this.noiseBurst({ at, dur: 0.32, gain: 0.07, type: 'bandpass', freq: 900, freqEnd: 1400, q: 1.4 });
    this.noiseBurst({ at: at + 0.36, dur: 0.42, gain: 0.09, type: 'bandpass', freq: 1300, freqEnd: 600, q: 1.2 });
  }

  /** Escaparate que revienta: estallido, cascada de cristales y tintineo. */
  glass(): void {
    this.noiseBurst({ dur: 0.18, gain: 0.8, type: 'highpass', freq: 1400 });
    this.noiseBurst({ at: 0.03, dur: 0.9, gain: 0.35, type: 'highpass', freq: 3200, freqEnd: 5200 });
    for (let i = 0; i < 7; i++) this.tone({ at: 0.08 + i * 0.07 + Math.random() * 0.05, dur: 0.18, gain: 0.08, type: 'triangle', freq: 2400 + Math.random() * 2400, freqEnd: 1800 });
  }

  /** Metal arrastrado: el Coloso desplaza el contenedor. */
  metalScrape(): void {
    this.noiseBurst({ dur: 1.1, gain: 0.45, type: 'bandpass', freq: 380, freqEnd: 160, q: 2.2 });
    this.tone({ dur: 1.0, gain: 0.16, type: 'sawtooth', freq: 70, freqEnd: 48, lowpass: 400 });
    this.noiseBurst({ at: 0.9, dur: 0.5, gain: 0.5, type: 'lowpass', freq: 300, freqEnd: 60 });
  }

  /** Suministros recogidos. */
  pickup(): void {
    this.tone({ dur: 0.18, gain: 0.18, type: 'triangle', freq: 440, freqEnd: 660 });
    this.tone({ at: 0.12, dur: 0.25, gain: 0.14, type: 'triangle', freq: 660, freqEnd: 880 });
  }

  /** Graznido ronco del cuervo contaminado (aviso de picado). */
  caw(pan = 0, urgent = false): void {
    const reps = urgent ? 2 : 1;
    for (let i = 0; i < reps; i++) {
      const at = i * 0.17;
      this.tone({ at, dur: 0.16, gain: 0.2, type: 'sawtooth', freq: 820, freqEnd: 520, pan, lowpass: 2600 });
      this.noiseBurst({ at, dur: 0.15, gain: 0.16, type: 'bandpass', freq: 1500, q: 3, pan });
    }
  }

  /** Picado del cuervo: silbido que crece hacia el jugador. */
  dive(pan = 0): void {
    this.noiseBurst({ dur: 0.8, gain: 0.16, type: 'bandpass', freq: 600, freqEnd: 2600, q: 4, pan });
  }

  /** Arcada del saltador antes de escupir ácido. */
  acidWindup(pan = 0): void {
    this.tone({ dur: 0.5, gain: 0.16, type: 'sawtooth', freq: 110, freqEnd: 70, pan, lowpass: 700 });
    this.noiseBurst({ at: 0.1, dur: 0.4, gain: 0.14, type: 'bandpass', freq: 500, freqEnd: 1100, q: 2, pan });
  }

  /** Escupitajo de ácido. */
  spit(pan = 0): void {
    this.noiseBurst({ dur: 0.22, gain: 0.3, type: 'bandpass', freq: 1800, freqEnd: 700, q: 1.5, pan });
  }

  /** Globo reventado: chasquido y cascabeleo del suministro. */
  balloonPop(): void {
    this.noiseBurst({ dur: 0.12, gain: 0.6, type: 'highpass', freq: 1200 });
    this.tone({ at: 0.05, dur: 0.2, gain: 0.16, type: 'triangle', freq: 520, freqEnd: 780 });
    this.tone({ at: 0.16, dur: 0.22, gain: 0.14, type: 'triangle', freq: 780, freqEnd: 1040 });
    this.tone({ at: 0.28, dur: 0.3, gain: 0.12, type: 'triangle', freq: 1040, freqEnd: 1320 });
  }

  /** El globo toca el suelo y se pierde. */
  balloonLost(): void {
    this.tone({ dur: 0.35, gain: 0.14, type: 'triangle', freq: 330, freqEnd: 180 });
    this.noiseBurst({ dur: 0.3, gain: 0.18, type: 'lowpass', freq: 600, freqEnd: 150 });
  }

  /** Aparece un globo de suministro. */
  balloonAppear(): void {
    this.tone({ dur: 0.14, gain: 0.12, type: 'sine', freq: 880 });
    this.tone({ at: 0.15, dur: 0.2, gain: 0.12, type: 'sine', freq: 1175 });
  }

  /** Disparo explosivo: estallido grave con cola de cascotes. */
  explosion(pan = 0): void {
    this.noiseBurst({ dur: 0.5, gain: 0.85, type: 'lowpass', freq: 1800, freqEnd: 120, pan });
    this.tone({ dur: 0.45, gain: 0.8, type: 'sine', freq: 70, freqEnd: 26, pan });
    this.noiseBurst({ at: 0.08, dur: 0.6, gain: 0.18, type: 'highpass', freq: 2200, pan });
  }

  /** Fusil de asalto: disparo seco y corto (cada bala de la ráfaga). */
  rifle(pan = 0): void {
    this.noiseBurst({ dur: 0.07, gain: 0.85, type: 'highpass', freq: 1400, pan });
    this.tone({ dur: 0.11, gain: 0.55, type: 'sine', freq: 120, freqEnd: 50, pan });
    this.noiseBurst({ at: 0.015, dur: 0.3, gain: 0.12, type: 'lowpass', freq: 1100, freqEnd: 250, pan });
  }

  /** Hacha: barrido pesado; en acierto, golpe sordo. */
  axe(hit: boolean): void {
    this.noiseBurst({ dur: 0.26, gain: 0.34, type: 'bandpass', freq: 1200, freqEnd: 380, q: 2 });
    if (hit) {
      this.tone({ at: 0.17, dur: 0.18, gain: 0.7, type: 'sine', freq: 95, freqEnd: 40 });
      this.noiseBurst({ at: 0.17, dur: 0.16, gain: 0.55, type: 'lowpass', freq: 900, freqEnd: 200 });
    }
  }

  /** Cambio de cobertura: pasos rápidos y roce de ropa. */
  laneShift(): void {
    this.noiseBurst({ dur: 0.1, gain: 0.22, type: 'lowpass', freq: 700, freqEnd: 180 });
    this.noiseBurst({ at: 0.11, dur: 0.09, gain: 0.2, type: 'lowpass', freq: 650, freqEnd: 170 });
    this.noiseBurst({ dur: 0.28, gain: 0.07, type: 'bandpass', freq: 1800, q: 0.8 });
  }

  /** El saltador se agacha: chillido que sube. */
  leapWarn(pan = 0): void {
    this.tone({ dur: 0.7, gain: 0.2, type: 'sawtooth', freq: 260, freqEnd: 620, pan, lowpass: 1800 });
    this.noiseBurst({ dur: 0.6, gain: 0.12, type: 'bandpass', freq: 1400, q: 3, pan });
  }

  /** Salto en el aire. */
  leap(pan = 0): void {
    this.noiseBurst({ dur: 0.45, gain: 0.22, type: 'bandpass', freq: 500, freqEnd: 2000, q: 2, pan });
    this.tone({ dur: 0.35, gain: 0.18, type: 'sawtooth', freq: 400, freqEnd: 220, pan, lowpass: 1500 });
  }

  /** Bola de ácido en arco: borboteo y silbido. */
  lob(pan = 0): void {
    this.noiseBurst({ dur: 1.0, gain: 0.14, type: 'bandpass', freq: 900, freqEnd: 300, q: 3, pan });
    this.tone({ dur: 0.3, gain: 0.12, type: 'sine', freq: 300, freqEnd: 150, pan });
  }

  /** Salpicadura de ácido. */
  splash(): void {
    this.noiseBurst({ dur: 0.4, gain: 0.45, type: 'bandpass', freq: 1500, freqEnd: 500, q: 0.9 });
    this.noiseBurst({ at: 0.05, dur: 0.6, gain: 0.12, type: 'highpass', freq: 3000 });
  }

  /** El jefe pisa fuerte y baja el hombro. */
  bossStomp(): void {
    this.tone({ dur: 0.35, gain: 0.75, type: 'sine', freq: 55, freqEnd: 30 });
    this.noiseBurst({ dur: 0.25, gain: 0.35, type: 'lowpass', freq: 500, freqEnd: 90 });
  }

  /** Rugido del jefe. */
  bossRoar(): void {
    this.tone({ dur: 1.1, gain: 0.34, type: 'sawtooth', freq: 95, freqEnd: 60, lowpass: 600 });
    this.tone({ dur: 0.9, gain: 0.18, type: 'sawtooth', freq: 140, freqEnd: 85, lowpass: 900 });
    this.noiseBurst({ dur: 1.0, gain: 0.2, type: 'bandpass', freq: 400, q: 1.5 });
  }

  /** Carrera del jefe: pisadas aceleradas. */
  bossCharge(): void {
    for (let i = 0; i < 5; i++) this.noiseBurst({ at: i * 0.1, dur: 0.1, gain: 0.3 + i * 0.08, type: 'lowpass', freq: 400, freqEnd: 90 });
    this.noiseBurst({ dur: 0.55, gain: 0.16, type: 'bandpass', freq: 300, freqEnd: 1600, q: 1.4 });
  }

  /** Choque del jefe contra la cobertura: golpe enorme. */
  bossBlocked(): void {
    this.tone({ dur: 0.5, gain: 0.95, type: 'sine', freq: 60, freqEnd: 24 });
    this.noiseBurst({ dur: 0.45, gain: 0.7, type: 'lowpass', freq: 2200, freqEnd: 150 });
    this.noiseBurst({ at: 0.06, dur: 0.6, gain: 0.16, type: 'highpass', freq: 2600 });
  }

  /** Arma nueva recogida. */
  weaponPickup(): void {
    this.noiseBurst({ dur: 0.08, gain: 0.35, type: 'bandpass', freq: 1500, q: 2 });
    this.tone({ at: 0.05, dur: 0.25, gain: 0.2, type: 'triangle', freq: 392, freqEnd: 523 });
    this.tone({ at: 0.22, dur: 0.3, gain: 0.2, type: 'triangle', freq: 523, freqEnd: 784 });
    this.tone({ at: 0.42, dur: 0.5, gain: 0.18, type: 'triangle', freq: 784, freqEnd: 784 });
  }

  /** Transición entre escenas: puerta / paso. */
  door(): void {
    this.noiseBurst({ dur: 0.7, gain: 0.18, type: 'bandpass', freq: 380, freqEnd: 220, q: 4 });
    this.tone({ at: 0.55, dur: 0.25, gain: 0.35, type: 'triangle', freq: 120, freqEnd: 60, lowpass: 600 });
  }

  /** Viento continuo de montaña. */
  startAmbient(): void {
    const n = this.nodes();
    if (!n || this.ambient) return;
    const src = n.ctx.createBufferSource();
    src.buffer = n.noise;
    src.loop = true;
    src.playbackRate.value = 0.35;
    const f = n.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 420;
    f.Q.value = 0.6;
    const lfo = n.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = n.ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(f.frequency);
    lfo.start();
    const gain = n.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.09, n.ctx.currentTime, 1.2);
    src.connect(f).connect(gain).connect(n.master);
    src.start();
    src.onended = () => lfo.stop();
    this.ambient = { src, gain };
  }

  stopAmbient(): void {
    if (!this.ambient || !this.ctx) return;
    const { src, gain } = this.ambient;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    src.stop(this.ctx.currentTime + 1.2);
    this.ambient = null;
  }

  dispose(): void {
    this.stopIntro();
    this.ambient = null;
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close();
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }
}
