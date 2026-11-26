import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { Emitter, GameEvents } from '../bridge';
import type { Sfx } from '../audio/Sfx';

const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;

interface FrameDef {
  key: string;
  ms: number;
  caption: string;
  speaker?: string;
  /** Escala inicial y final (empuje lento de cámara). */
  from: number;
  to: number;
  /** Sonido al entrar en el fotograma. */
  sound: (sfx: Sfx, ms: number) => void;
}

/** Guion de la introducción (4 paneles de la lámina del helicóptero). */
export const INTRO_FRAMES: FrameDef[] = [
  {
    key: 'intro-approach',
    ms: 5200,
    caption: 'Anochece. El helicóptero baja entre la niebla hacia la carretera de servicio de la montaña.',
    from: 1.0,
    to: 1.07,
    sound: (sfx) => {
      sfx.introRotor(1);
      sfx.introWind();
    },
  },
  {
    key: 'intro-descent',
    ms: 4600,
    caption: 'Asfalto mojado. El rotor pierde fuerza y vuelve el ruido del bosque.',
    from: 1.06,
    to: 1.0,
    sound: (sfx) => {
      sfx.introRotorFade(0.3, 2);
      sfx.introSteps();
    },
  },
  {
    key: 'intro-radio',
    ms: 6800,
    speaker: 'CONTROL',
    caption: '«Control a unidad en tierra… perdimos contacto con el puesto de la montaña. Si ves a alguien en la carretera… [estática]»',
    from: 1.0,
    to: 1.05,
    sound: (sfx, ms) => {
      sfx.introRotorFade(0, 1.5);
      sfx.introRadio(ms / 1000 - 0.4);
    },
  },
  {
    key: 'intro-first',
    ms: 4200,
    caption: 'Alguien junto a la caseta. No responde.',
    // Termina exactamente en el encuadre jugable (escala 1).
    from: 1.06,
    to: 1.0,
    sound: (sfx) => sfx.introSting(),
  },
];

const FADE_MS = 520;

/**
 * Introducción con imágenes fijas. Un toque o clic avanza; «Saltar» (interfaz)
 * termina en cualquier momento. Al terminar o saltar emite `introEnd` una sola
 * vez, corta su audio y se detiene (sus temporizadores mueren con la escena).
 */
export class IntroScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private images: Phaser.GameObjects.Image[] = [];
  private index = -1;
  private ending = false;
  private advanceTimer: Phaser.Time.TimerEvent | null = null;
  private pushTween: Phaser.Tweens.Tween | null = null;
  private lastAdvanceAt = 0;

  constructor() {
    super('Intro');
  }

  init(): void {
    this.images = [];
    this.index = -1;
    this.ending = false;
    this.advanceTimer = null;
    this.pushTween = null;
    this.lastAdvanceAt = 0;
  }

  create(): void {
    this.events$ = this.registry.get('events');
    this.sfx = this.registry.get('sfx');
    this.cameras.main.setBackgroundColor('#000000');
    this.images = INTRO_FRAMES.map((f) => this.add.image(W / 2, H / 2, f.key).setDisplaySize(W, H).setAlpha(0));

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onTap, this);
    const keys = ['SPACE', 'ENTER', 'RIGHT'].map((k) => this.input.keyboard?.addKey(k)).filter((k): k is Phaser.Input.Keyboard.Key => !!k);
    for (const k of keys) k.on('down', () => this.next());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onTap, this);
      for (const k of keys) {
        k.removeAllListeners();
        this.input.keyboard?.removeKey(k, true);
      }
      this.advanceTimer?.remove();
      this.sfx.stopIntro();
    });

    this.show(0);
  }

  private onTap(): void {
    // Evita dobles toques accidentales que se coman un fotograma.
    if (this.time.now - this.lastAdvanceAt < 250) return;
    this.next();
  }

  /** Pasa al siguiente fotograma (o termina en el último). */
  next(): void {
    if (this.ending) return;
    this.lastAdvanceAt = this.time.now;
    if (this.index >= INTRO_FRAMES.length - 1) this.finish();
    else this.show(this.index + 1);
  }

  private show(i: number): void {
    const prev = this.images[this.index];
    this.index = i;
    const f = INTRO_FRAMES[i];
    const img = this.images[i];
    const base = { x: W / img.width, y: H / img.height };
    this.pushTween?.stop();
    img.setDepth(i + 1).setScale(base.x * f.from, base.y * f.from);
    this.tweens.add({ targets: img, alpha: 1, duration: i === 0 ? 700 : FADE_MS, ease: 'Sine.easeInOut' });
    if (prev) this.tweens.add({ targets: prev, alpha: 0, delay: FADE_MS * 0.6, duration: FADE_MS, onComplete: () => prev.setScale(base.x, base.y) });
    this.pushTween = this.tweens.add({
      targets: img,
      scaleX: base.x * f.to,
      scaleY: base.y * f.to,
      duration: f.ms,
      ease: 'Sine.easeInOut',
    });
    f.sound(this.sfx, f.ms);
    this.events$.emit('intro', { index: i, total: INTRO_FRAMES.length, caption: f.caption, speaker: f.speaker });
    this.advanceTimer?.remove();
    this.advanceTimer = this.time.delayedCall(f.ms, () => this.next());
  }

  /**
   * Termina (completada o saltada). El último fotograma se funde con la vista
   * jugable, que ya tiene el mismo encuadre.
   */
  finish(): void {
    if (this.ending) return;
    this.ending = true;
    this.advanceTimer?.remove();
    this.advanceTimer = null;
    this.sfx.stopIntro();
    this.events$.emit('introEnd');
    const img = this.images[this.index];
    this.pushTween?.stop();
    if (img) {
      // El último fotograma acaba exactamente en el encuadre del juego.
      if (this.index === INTRO_FRAMES.length - 1) img.setScale(W / img.width, H / img.height);
      this.tweens.add({ targets: this.images, alpha: 0, duration: 420, onComplete: () => this.scene.stop() });
    } else this.scene.stop();
  }

  /** Para pruebas. */
  get frameIndex(): number {
    return this.index;
  }
}
