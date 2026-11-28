import * as Phaser from 'phaser';

export type Reward = 'smg' | 'damage' | 'ammo';

export class RewardBalloon {
  private readonly graphic: Phaser.GameObjects.Container;
  private readonly startX: number;
  private age = 0;

  constructor(scene: Phaser.Scene, readonly reward: Reward, lane: number) {
    this.startX = lane;
    const color = reward === 'smg' ? 0xf5bc58 : reward === 'damage' ? 0xff986a : 0x8ac5dd;
    const body = scene.add.graphics();
    body.fillStyle(0x14181c, 0.94).fillRoundedRect(-78, 23, 156, 39, 7);
    body.lineStyle(3, color, 0.95)
      .strokeLineShape(new Phaser.Geom.Line(0, 16, 0, 23))
      .strokeRoundedRect(-78, 23, 156, 39, 7);
    body.fillStyle(color, 1).fillEllipse(0, -12, 65, 67);
    body.fillStyle(0xffffff, 0.42).fillEllipse(-12, -25, 13, 20);
    const label = scene.add.text(0, 42, { smg: 'METRALLETA', damage: '+ POTENCIA', ammo: 'MUNICIÓN' }[reward], {
      fontFamily: 'sans-serif', fontSize: '21px', fontStyle: 'bold', color: '#ffffff',
    }).setOrigin(0.5);
    this.graphic = scene.add.container(lane, 250, [body, label]).setDepth(1540);
  }

  /** Cae hacia el suelo del patio. El reloj de la partida lo congela en pausa. */
  update(ms: number): boolean {
    this.age = Math.min(6000, this.age + ms);
    this.graphic.setPosition(this.startX + Math.sin(this.age / 620) * 32, 250 + this.age / 6000 * 605);
    return this.age >= 6000;
  }

  contains(x: number, y: number): boolean {
    return Math.abs(x - this.graphic.x) <= 80 && y >= this.graphic.y - 55 && y <= this.graphic.y + 68;
  }

  destroy(): void {
    this.graphic.destroy();
  }

  get position() {
    return { x: this.graphic.x, y: this.graphic.y, reward: this.reward };
  }
}
