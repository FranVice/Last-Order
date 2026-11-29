import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import { fallProgress, type Reward } from '../systems/rewards';

export type { Reward } from '../systems/rewards';

const B = GAME_CONFIG.balloon;
const TEXTURE: Record<Reward, string> = { capacity: 'balloon-smg', explosive: 'balloon-damage', supply: 'balloon-ammo' };
const TOP_Y = 150;
/** Altura (del lienzo) a la que la caja toca el suelo del patio. */
const GROUND_Y = 900;
const HEIGHT = 230;
const LABEL: Record<Reward, string> = { capacity: '+ CARGADOR', explosive: 'EXPLOSIVA', supply: 'SUMINISTROS' };
export const REWARD_COLOR: Record<Reward, number> = { capacity: 0xf5bc58, explosive: 0xff7a4a, supply: 0x7fb8e0 };

/**
 * Globo de suministro (lámina «Tres globos»): amarillo = cargador ampliado,
 * rojo = disparos explosivos, azul = botiquín y munición. Solo es la vista: el estado (edad, cobro
 * único) vive en `systems/rewards.ts`; la escena lo sincroniza cada fotograma.
 */
export class RewardBalloon {
  private readonly img: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly startX: number;

  constructor(private scene: Phaser.Scene, readonly reward: Reward, x: number) {
    this.startX = x;
    this.glow = scene.add.image(x, TOP_Y, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(REWARD_COLOR[reward]).setAlpha(0.35).setScale(1.4).setDepth(1538);
    this.img = scene.add.image(x, TOP_Y, TEXTURE[reward]).setOrigin(0.5, 0.1).setDepth(1540);
    this.img.setScale(HEIGHT / this.img.height);
    this.tag = scene.add
      .text(x, TOP_Y, LABEL[reward], {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b0d10',
        strokeThickness: 6,
      })
      .setOrigin(0.5, 0)
      .setDepth(1541);
    this.layout(0);
  }

  /** Coloca el globo según su edad (ms): cae despacio con un leve vaivén. */
  layout(ageMs: number): void {
    const k = fallProgress(ageMs);
    const x = this.startX + Math.sin(ageMs / 650) * 30;
    const y = Phaser.Math.Linear(TOP_Y, GROUND_Y - this.img.displayHeight * 0.9, k);
    this.img.setPosition(x, y).setAngle(Math.sin(ageMs / 520) * 6);
    this.glow.setPosition(x, y + this.img.displayHeight * 0.25).setAlpha(0.28 + 0.12 * Math.sin(ageMs / 180));
    this.tag.setPosition(x, y + this.img.displayHeight * 0.92);
    // Últimos 1,5 s: parpadea para avisar de que se va a perder.
    const left = B.fallMs - ageMs;
    const blink = left < 1500 ? 0.55 + 0.45 * Math.abs(Math.sin(ageMs / 90)) : 1;
    this.img.setAlpha(blink);
    this.tag.setAlpha(blink);
  }

  /** Zona táctil generosa: globo y caja, con holgura extra para el dedo. */
  contains(x: number, y: number): boolean {
    const b = this.img.getBounds();
    const slop = B.slopPx;
    return x >= b.left - slop && x <= b.right + slop && y >= b.top - slop && y <= b.bottom + slop * 0.5;
  }

  get position() {
    return { x: this.img.x, y: this.img.y + this.img.displayHeight * 0.3, reward: this.reward, w: this.img.displayWidth, h: this.img.displayHeight };
  }

  /** Reventado de un disparo: confeti de su color y mensaje flotante. */
  pop(text: string): void {
    const { x, y } = this.position;
    const color = REWARD_COLOR[this.reward];
    const burst = this.scene.add.particles(x, y, 'dot', {
      lifespan: { min: 380, max: 760 },
      speed: { min: 160, max: 520 },
      angle: { min: 0, max: 360 },
      gravityY: 900,
      scale: { start: 0.9, end: 0.1 },
      tint: [color, 0xffffff, color],
      emitting: false,
    }).setDepth(1545);
    burst.explode(36);
    this.scene.time.delayedCall(900, () => burst.destroy());
    const ring = this.scene.add.circle(x, y, 30, color, 0).setStrokeStyle(8, color, 0.9).setDepth(1546);
    this.scene.tweens.add({ targets: ring, radius: 140, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
    const label = this.scene.add
      .text(x, y, text, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '34px', fontStyle: 'bold', color: '#ffe2a8', stroke: '#0b0d10', strokeThickness: 8, align: 'center' })
      .setOrigin(0.5)
      .setDepth(1547);
    this.scene.tweens.add({ targets: label, y: y - 140, alpha: 0, duration: 1500, delay: 400, ease: 'Quad.easeIn', onComplete: () => label.destroy() });
    this.destroy();
  }

  /** Toca el suelo: se aplasta y desaparece sin recompensa. */
  land(): void {
    const { x } = this.position;
    const puff = this.scene.add.particles(x, GROUND_Y - 20, 'dot', {
      lifespan: 500, speed: { min: 40, max: 160 }, angle: { min: 190, max: 350 }, scale: { start: 0.8, end: 1.6 }, alpha: { start: 0.4, end: 0 }, tint: 0x8a8f96, emitting: false,
    }).setDepth(1539);
    puff.explode(14);
    this.scene.time.delayedCall(700, () => puff.destroy());
    this.scene.tweens.add({ targets: [this.img, this.tag, this.glow], alpha: 0, scaleY: '*=0.7', duration: 320, onComplete: () => this.destroy() });
  }

  destroy(): void {
    if (!this.img.active) return;
    this.img.destroy();
    this.glow.destroy();
    this.tag.destroy();
  }
}
