import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';

const SP = GAME_CONFIG.spitter;
const LN = GAME_CONFIG.lanes;
const W = GAME_CONFIG.width;
/** Altura del suelo junto a la cobertura donde cae la bola (y del lienzo). */
export const LOB_GROUND_Y = 1075;

/** X en pantalla del suelo de una cobertura lateral vista desde la cobertura actual. */
export function laneScreenX(lane: number, current: number): number {
  return W / 2 + (lane - current) * LN.screenPx;
}

/**
 * Bola de ácido en arco: sale de la boca del escupidor y cae en la posición
 * que ocupaba el jugador al lanzarla. La marca verde del suelo indica dónde
 * caerá; la cobertura no protege, hay que deslizarse a otra posición.
 */
export class AcidLob {
  private readonly ball: Phaser.GameObjects.Image;
  private readonly mark: Phaser.GameObjects.Graphics;
  private t = 0;
  done = false;

  constructor(private scene: Phaser.Scene, private readonly x0: number, private readonly y0: number, readonly lane: number) {
    this.ball = scene.add.image(x0, y0, 'acid').setDepth(1460).setScale(0.5);
    this.mark = scene.add.graphics().setDepth(1530).setScrollFactor(0);
  }

  get progress(): number {
    return this.t;
  }

  /** Avanza; devuelve true al caer. */
  update(dtMs: number, currentLane: number, now: number): boolean {
    if (this.done) return false;
    this.t = Math.min(1, this.t + dtMs / SP.lobFlightMs);
    const tx = laneScreenX(this.lane, currentLane);
    const k = this.t;
    const x = Phaser.Math.Linear(this.x0, tx, k);
    const y = Phaser.Math.Linear(this.y0, LOB_GROUND_Y, k) - Math.sin(Math.PI * k) * 420;
    this.ball.setPosition(x, y).setScale(0.45 + k * 1.6).setAngle(k * 540);
    const g = this.mark;
    g.clear();
    const pulse = 0.55 + 0.45 * Math.sin(now / 60);
    const r = 70 + k * 40;
    g.fillStyle(0x9be84f, 0.12 + 0.18 * k).fillEllipse(tx, LOB_GROUND_Y, r * 2.2, r * 0.7);
    g.lineStyle(5, 0xd8ff6a, (0.5 + 0.5 * k) * pulse).strokeEllipse(tx, LOB_GROUND_Y, r * 2.2, r * 0.7);
    g.lineStyle(3, 0xd8ff6a, 0.6 * pulse).strokeEllipse(tx, LOB_GROUND_Y, r * 1.2, r * 0.38);
    return this.t >= 1;
  }

  destroy(): void {
    if (this.done) return;
    this.done = true;
    this.ball.destroy();
    this.mark.destroy();
  }
}

/** Charco de ácido que queda unos segundos en una cobertura. */
export class AcidPuddle {
  private readonly g: Phaser.GameObjects.Graphics;
  readonly until: number;

  constructor(scene: Phaser.Scene, readonly lane: number, now: number) {
    this.until = now + SP.puddleMs;
    this.g = scene.add.graphics().setDepth(1529).setScrollFactor(0);
  }

  get active(): boolean {
    return this.g.active;
  }

  update(now: number, currentLane: number): boolean {
    if (now >= this.until) {
      this.destroy();
      return false;
    }
    const left = (this.until - now) / SP.puddleMs;
    const x = laneScreenX(this.lane, currentLane);
    const g = this.g;
    g.clear();
    g.fillStyle(0x5e9a24, 0.45 * Math.min(1, left * 2)).fillEllipse(x, LOB_GROUND_Y + 8, 300, 90);
    g.fillStyle(0xb7f158, 0.35 * Math.min(1, left * 2)).fillEllipse(x - 30, LOB_GROUND_Y, 160, 40);
    for (let i = 0; i < 5; i++) {
      const bx = x - 110 + i * 55 + Math.sin(now / 300 + i) * 8;
      const r = 6 + 5 * Math.abs(Math.sin(now / 220 + i * 1.7));
      g.lineStyle(2, 0xd8ff6a, 0.6 * Math.min(1, left * 2)).strokeCircle(bx, LOB_GROUND_Y + Math.sin(i) * 10, r);
    }
    return true;
  }

  destroy(): void {
    if (this.g.active) this.g.destroy();
  }
}
