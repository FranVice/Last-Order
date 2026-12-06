import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import { project } from '../systems/perspective';

const P = GAME_CONFIG.projectile;
const HU = GAME_CONFIG.hunter;
/** Tamaño real del objeto (m). */
const SIZE_M = 0.24;
/** Altura de la mano al soltarlo y altura de llegada (m). */
const START_H = 2.0;
const END_H = 1.25;
const ARC_H = 1.3;
/** Distancia a la que llega (la barrera / el jugador). */
const END_D = 0.9;

let nextId = 1;

/**
 * Objeto lanzado que vuela hacia la cámara describiendo un arco. 0.11: el disparo del
 * cazador (`shot`) va recto y rápido; si es el fallo deliberado (`miss`), se abre hacia un
 * lado y pasa de largo: no puede dañar.
 */
export class Projectile {
  readonly id = nextId++;
  private readonly img: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private t = 0;
  private spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 360);
  done = false;
  private aspect = 0.86;
  private missSide: 1 | -1 = 1;

  constructor(
    scene: Phaser.Scene,
    private readonly d0: number,
    private readonly lane0: number,
    readonly kind: 'rock' | 'acid' | 'shot' = 'rock',
    /** Textura propia (herramientas de El Encargado) y su tamaño real (m). */
    readonly texture?: string,
    private readonly sizeM: number = SIZE_M,
    /** Disparo del cazador: fallo deliberado (pasa de largo, nunca daña). */
    readonly miss = false,
  ) {
    this.img = scene.add.image(0, 0, texture ?? (kind === 'shot' ? 'tracer' : kind)).setDepth(1450);
    if (kind === 'shot') this.img.setBlendMode(Phaser.BlendModes.ADD);
    this.missSide = Math.random() < 0.5 ? -1 : 1;
    this.aspect = this.img.height / this.img.width;
    this.shadow = scene.add.ellipse(0, 0, 10, 4, 0x000000, 0.35).setDepth(1440);
    this.layout();
  }

  /** Progreso del vuelo 0..1. */
  get progress(): number {
    return this.t;
  }

  get x(): number {
    return this.img.x;
  }

  get y(): number {
    return this.img.y;
  }

  /** Radio en pantalla (para poder derribarlo de un disparo). */
  get radius(): number {
    return this.img.displayWidth / 2;
  }

  /** Avanza el vuelo. Devuelve true cuando llega. */
  update(dtMs: number): boolean {
    if (this.done) return false;
    this.t = Math.min(1, this.t + dtMs / (this.kind === 'acid' ? 950 : this.kind === 'shot' ? HU.flightMs : P.flightMs));
    this.layout();
    return this.t >= 1;
  }

  private layout(): void {
    // Avance en profundidad algo acelerado: al final se echa encima.
    const k = this.t;
    if (this.kind === 'shot') {
      // Disparo: recto a la altura del pecho; el fallo se abre a un lado y sale del encuadre.
      const d = Phaser.Math.Linear(this.d0, END_D, k);
      const p = project(d, this.lane0 * (1 - k));
      const size = Math.max(6, 0.09 * p.pxPerMeter);
      const off = this.miss ? this.missSide * Math.pow(k, 1.6) * 420 : 0;
      this.img.setPosition(p.x + off, p.y - 1.45 * p.pxPerMeter + (this.miss ? -Math.pow(k, 2) * 160 : 0));
      this.img.setDisplaySize(size * 2.4, size);
      this.img.setAngle(this.miss ? this.missSide * 25 * k : 0);
      this.shadow.setAlpha(0);
      return;
    }
    const d = Phaser.Math.Linear(this.d0, END_D, Math.pow(k, 1.25));
    const lane = this.lane0 * (1 - k);
    const p = project(d, lane);
    const hM = Phaser.Math.Linear(START_H, END_H, k) + ARC_H * Math.sin(Math.PI * k);
    const size = Math.max(10, this.sizeM * p.pxPerMeter);
    this.img.setPosition(p.x, p.y - hM * p.pxPerMeter);
    this.img.setDisplaySize(size, size * (this.kind === 'rock' && this.sizeM === SIZE_M ? 0.86 : this.aspect));
    this.img.setAngle(this.spin * k);
    this.shadow.setPosition(p.x, p.y);
    this.shadow.setSize(size * 0.9, size * 0.22);
    this.shadow.setAlpha(0.35 * Math.min(1, k * 2));
  }

  destroy(): void {
    if (this.done) return;
    this.done = true;
    this.img.destroy();
    this.shadow.destroy();
  }
}
