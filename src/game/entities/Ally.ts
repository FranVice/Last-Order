import * as Phaser from 'phaser';
import { project } from '../systems/perspective';

/** Altura de una persona (m), igual que la de los infectados (Bear/Foreman). */
const BODY_METERS = 1.74;
const GREEN = 0x5fe0a0;

export interface AllyLook {
  /** Nombre en pantalla («SANITARIO»). */
  name: string;
  /** Textura quieto y textura caminando (puede ser la misma). */
  idle: string;
  walk: string;
  /** 0.16 · altura relativa a un adulto (el niño, menos). */
  heightK?: number;
}

/**
 * 0.15 · Superviviente aliado (sanitarios de la ambulancia). Nunca recibe disparos: el toque
 * sobre él no dispara (rescata, en el interior, o se ignora, en la escolta). Se distingue de los
 * infectados por el anillo verde a los pies, la cruz verde y su nombre.
 *
 * Dos usos:
 *  - `place`: quieto en un punto del lienzo (interior de la ambulancia), se rescata tocándolo.
 *  - `escort`: camina por el suelo de la escena (distancia en m, carril −1..1) hacia el jugador,
 *    con barra de vida; se detiene si un infectado lo alcanza.
 */
export class Ally {
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Ellipse;
  private readonly badge: Phaser.GameObjects.Text;
  private readonly bar: Phaser.GameObjects.Rectangle;
  private readonly barBg: Phaser.GameObjects.Rectangle;
  private rescued = false;
  private gone = false;
  hp: number;
  /** Escolta: distancia (m) y carril actuales. */
  distance = 0;
  lane = 0;
  private phase = Math.random() * 6;
  private hitFlashUntil = 0;
  /** Escolta: parado (un infectado encima) o andando. */
  stopped = false;

  constructor(
    private scene: Phaser.Scene,
    readonly id: string,
    private look: AllyLook,
    readonly maxHp: number,
    private mode: 'place' | 'escort',
    at: { x?: number; y?: number; h?: number; distance?: number; lane?: number },
  ) {
    this.hp = maxHp;
    this.ring = scene.add.ellipse(0, 0, 100, 26).setStrokeStyle(4, GREEN, 0.95).setFillStyle(GREEN, 0.16);
    this.sprite = scene.add.image(0, 0, mode === 'escort' ? look.walk : look.idle).setOrigin(0.5, 1);
    this.badge = scene.add
      .text(0, 0, `✚ ${look.name}`, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '22px', color: '#c9ffe2', stroke: '#06130d', strokeThickness: 6 })
      .setOrigin(0.5, 1);
    this.barBg = scene.add.rectangle(0, 0, 90, 9, 0x06130d, 0.85).setOrigin(0.5, 0.5);
    this.bar = scene.add.rectangle(0, 0, 86, 5, GREEN, 1).setOrigin(0, 0.5);
    this.barBg.setVisible(mode === 'escort');
    this.bar.setVisible(mode === 'escort');
    if (mode === 'place') {
      const h = at.h ?? 520;
      this.sprite.setScale(h / this.sprite.height).setPosition(at.x ?? 360, at.y ?? 1000).setDepth(1441);
      this.layoutDecor(h);
      this.sprite.setAlpha(0);
      scene.tweens.add({ targets: this.sprite, alpha: 1, duration: 500 });
    } else {
      this.distance = at.distance ?? 12;
      this.lane = at.lane ?? 0;
    }
  }

  get active(): boolean {
    return !this.rescued && !this.gone;
  }

  get down(): boolean {
    return this.hp <= 0;
  }

  get position(): { x: number; y: number } {
    return { x: this.sprite.x, y: this.sprite.y - this.sprite.displayHeight * 0.5 };
  }

  /** Zona táctil: el cuerpo entero, con margen. */
  contains(x: number, y: number): boolean {
    if (!this.active || !this.sprite.visible) return false;
    const b = this.sprite.getBounds();
    return x >= b.left - 30 && x <= b.right + 30 && y >= b.top - 40 && y <= b.bottom + 30;
  }

  /** Rescate (modo `place`): marca, gira hacia la puerta y sale. False si ya estaba rescatado. */
  collect(): boolean {
    if (!this.active) return false;
    this.rescued = true;
    this.badge.setText(`✔ ${this.look.name}`);
    this.sprite.setTexture(this.look.walk);
    this.scene.tweens.add({ targets: this.sprite, y: this.sprite.y + 140, scale: this.sprite.scale * 1.35, alpha: 0, duration: 900, ease: 'Quad.easeIn' });
    this.scene.tweens.add({ targets: [this.ring, this.badge], alpha: 0, duration: 700 });
    this.scene.time.delayedCall(950, () => this.destroy());
    return true;
  }

  /** Daño (escolta). Devuelve true si cae. */
  hurt(n: number, now: number): boolean {
    if (!this.active || this.down) return false;
    this.hp = Math.max(0, this.hp - n);
    this.hitFlashUntil = now + 140;
    return this.hp <= 0;
  }

  /** Escolta: avanza `meters` hacia la cámara (si no está parado). */
  walk(meters: number): void {
    if (this.stopped || !this.active) return;
    this.distance = Math.max(0, this.distance - meters);
    this.phase += meters * 5.5;
  }

  /** Escolta: llegó al punto seguro; se aparta y desaparece. */
  arrive(): void {
    if (this.gone) return;
    this.gone = true;
    this.scene.tweens.add({ targets: [this.sprite, this.ring, this.badge, this.bar, this.barBg], alpha: 0, duration: 600 });
    this.scene.time.delayedCall(650, () => this.destroy());
  }

  update(now: number): void {
    if (!this.sprite.active) return;
    if (this.mode === 'escort' && !this.gone) {
      const p = project(this.distance, this.lane);
      const h = BODY_METERS * (this.look.heightK ?? 1) * p.pxPerMeter;
      const bob = this.stopped ? 0 : Math.abs(Math.sin(this.phase)) * h * 0.014;
      this.sprite.setScale(h / this.sprite.height).setPosition(p.x, p.y - bob);
      this.sprite.setAngle(this.stopped ? Math.sin(now / 90) * 2 : Math.sin(this.phase) * 1.6);
      this.sprite.setDepth(1000 - this.distance * 10 + 0.2);
      this.layoutDecor(h);
      this.bar.setScale(Math.max(0, this.hp / this.maxHp), 1).setFillStyle(this.hp / this.maxHp > 0.4 ? GREEN : 0xff7060);
    } else if (this.mode === 'place' && !this.rescued) {
      this.badge.setAlpha(0.8 + 0.2 * Math.sin(now / 260));
    }
    if (now < this.hitFlashUntil) this.sprite.setTint(0xff8070);
    else this.sprite.clearTint();
    this.ring.setAlpha(0.7 + 0.3 * Math.sin(now / 240));
  }

  private layoutDecor(h: number): void {
    const s = this.sprite;
    const d = s.depth;
    this.ring.setPosition(s.x, s.y - 2).setSize(Math.max(50, s.displayWidth * 0.9), Math.max(14, h * 0.07)).setDepth(d - 0.1);
    this.ring.setDisplaySize(Math.max(50, s.displayWidth * 0.9), Math.max(14, h * 0.07));
    const top = s.y - s.displayHeight - 8;
    this.badge.setPosition(s.x, top).setScale(Phaser.Math.Clamp(h / 360, 0.55, 1.1)).setDepth(Math.max(d + 0.2, 1443));
    this.barBg.setPosition(s.x, top - this.badge.displayHeight - 8).setDepth(this.badge.depth);
    this.bar.setPosition(s.x - 43, this.barBg.y).setDepth(this.badge.depth + 0.01);
  }

  destroy(): void {
    this.gone = true;
    for (const o of [this.sprite, this.ring, this.badge, this.bar, this.barBg]) if (o.active) o.destroy();
  }
}
