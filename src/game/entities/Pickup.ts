import * as Phaser from 'phaser';

/**
 * Objeto recogible en el suelo (el fusil que suelta el jefe). Brilla, flota un
 * poco y lleva un rótulo. Se recoge tocándolo (una sola vez).
 */
export class Pickup {
  private readonly img: Phaser.GameObjects.Image;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly tag: Phaser.GameObjects.Text;
  private collected = false;
  private readonly baseY: number;

  constructor(private scene: Phaser.Scene, texture: string, x: number, y: number, width: number, label: string) {
    this.baseY = y;
    this.glow = scene.add.image(x, y, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setAlpha(0.6).setScale(2.2, 1.1).setDepth(1440);
    this.img = scene.add.image(x, y, texture).setDepth(1442);
    this.img.setScale(width / this.img.width).setAngle(-8);
    this.tag = scene.add
      .text(x, y + 60, label, {
        fontFamily: 'Arial Black, Arial, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffe2a8',
        stroke: '#0b0d10',
        strokeThickness: 7,
        align: 'center',
      })
      .setOrigin(0.5, 0)
      .setDepth(1443);
    // Cae desde la mano del jefe con un pequeño rebote.
    this.img.setY(y - 140).setAlpha(0);
    scene.tweens.add({ targets: this.img, y, alpha: 1, duration: 520, ease: 'Bounce.easeOut' });
  }

  get active(): boolean {
    return !this.collected;
  }

  update(now: number): void {
    if (this.collected) return;
    const bob = Math.sin(now / 380) * 6;
    if (!this.scene.tweens.isTweening(this.img)) this.img.setY(this.baseY + bob);
    this.glow.setAlpha(0.45 + 0.25 * Math.sin(now / 200));
    this.tag.setAlpha(0.75 + 0.25 * Math.sin(now / 260));
  }

  /** Zona táctil generosa. */
  contains(x: number, y: number): boolean {
    if (this.collected) return false;
    const b = this.img.getBounds();
    return x >= b.left - 60 && x <= b.right + 60 && y >= b.top - 70 && y <= b.bottom + 90;
  }

  get position(): { x: number; y: number } {
    return { x: this.img.x, y: this.img.y };
  }

  /** Recoger: vuela hacia el jugador y desaparece. Devuelve false si ya se había recogido. */
  collect(): boolean {
    if (this.collected) return false;
    this.collected = true;
    this.scene.tweens.add({ targets: this.img, x: 500, y: 1240, scale: this.img.scale * 2.2, alpha: 0, duration: 420, ease: 'Quad.easeIn' });
    this.scene.tweens.add({ targets: [this.glow, this.tag], alpha: 0, duration: 260 });
    this.scene.time.delayedCall(450, () => this.destroy());
    return true;
  }

  destroy(): void {
    if (this.img.active) this.img.destroy();
    if (this.glow.active) this.glow.destroy();
    if (this.tag.active) this.tag.destroy();
    this.collected = true;
  }
}
