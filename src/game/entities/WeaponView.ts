import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { GunId, MeleeId } from '../systems/weapons';

const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;

/**
 * Arma en primera persona, abajo y desplazada a la derecha (mano derecha):
 * deja libre el centro para la mirilla, el enemigo y los avisos. Retrocede al
 * disparar, se inclina al recargar, baja a cubierto y cambia de arma bajando y
 * subiendo. El cuerpo a cuerpo muestra un barrido del cuchillo o del hacha.
 */
const SPEC: Record<GunId, { key: string; h: number; x: number; muzzle: { x: number; y: number } }> = {
  // h = altura en el lienzo; x = centro; muzzle = boca del cañón relativa al origen (abajo-centro).
  pistol: { key: 'fp-pistol', h: 330, x: W * 0.62, muzzle: { x: -40, y: -300 } },
  shotgun: { key: 'fp-shotgun', h: 400, x: W * 0.63, muzzle: { x: -66, y: -372 } },
  rifle: { key: 'fp-rifle', h: 400, x: W * 0.63, muzzle: { x: -62, y: -376 } },
};

export class WeaponView {
  private readonly gun: Phaser.GameObjects.Image;
  private readonly melee: Phaser.GameObjects.Image;
  private current: GunId = 'pistol';
  /** 0 = arriba, 1 = fuera de la pantalla (a cubierto o cambiando). */
  private lowered = 1;
  private kick = 0;
  private reloadK = 0;
  private swayX = 0;
  private swayY = 0;

  constructor(private scene: Phaser.Scene) {
    this.gun = scene.add.image(0, 0, SPEC.pistol.key).setOrigin(0.5, 1).setDepth(1560).setScrollFactor(0);
    this.melee = scene.add.image(0, 0, 'fp-knife').setOrigin(0.5, 0.9).setDepth(1562).setScrollFactor(0).setVisible(false);
    this.setGun('pistol', true);
  }

  setGun(id: GunId, instant = false): void {
    if (id === this.current && !instant) return;
    const apply = () => {
      this.current = id;
      const s = SPEC[id];
      this.gun.setTexture(s.key);
      this.gun.setScale(s.h / this.gun.height);
    };
    if (instant) apply();
    else {
      // Baja, cambia y vuelve a subir.
      this.scene.tweens.add({ targets: this, lowered: 1, duration: 120, ease: 'Quad.easeIn', onComplete: () => {
        apply();
        this.scene.tweens.add({ targets: this, lowered: 0, duration: 170, ease: 'Quad.easeOut' });
      } });
    }
  }

  /** Retroceso al disparar. */
  fire(strength = 1): void {
    this.kick = Math.min(1.4, this.kick + strength);
  }

  /** Posición de la boca del cañón en pantalla (para el fogonazo). */
  muzzle(): { x: number; y: number } {
    const s = SPEC[this.current];
    const sc = this.gun.scaleX / (s.h / this.gun.height);
    return { x: this.gun.x + s.muzzle.x * sc, y: this.gun.y + s.muzzle.y * sc };
  }

  /** Barrido cuerpo a cuerpo hacia el punto (x, y) de la pantalla. */
  swing(kind: MeleeId, x: number, y: number): void {
    const m = this.melee;
    this.scene.tweens.killTweensOf(m);
    m.setTexture(kind === 'axe' ? 'fp-axe' : 'fp-knife');
    const h = kind === 'axe' ? 420 : 300;
    m.setScale(h / m.height).setVisible(true).setAlpha(1);
    m.setPosition(W * 0.92, H * 0.78).setAngle(kind === 'axe' ? 40 : 30);
    this.scene.tweens.add({
      targets: m,
      x: Phaser.Math.Clamp(x - 40, W * 0.2, W * 0.7),
      y: Phaser.Math.Clamp(y + 160, H * 0.45, H * 0.85),
      angle: kind === 'axe' ? -70 : -55,
      duration: kind === 'axe' ? 230 : 150,
      ease: 'Cubic.easeIn',
      onComplete: () => this.scene.tweens.add({ targets: m, alpha: 0, x: W * 0.95, y: H * 0.95, duration: 180, onComplete: () => m.setVisible(false) }),
    });
    this.scene.tweens.add({ targets: this, lowered: 0.65, duration: 90, yoyo: true, hold: kind === 'axe' ? 260 : 150 });
  }

  /**
   * Paso por fotograma. `cover` 0..1, `reload` progreso de recarga (o null),
   * `sway` desplazamiento de la mirilla (el arma acompaña un poco), `tint` luz de la escena.
   */
  update(dtMs: number, cover: number, reload: number | null, sway: { x: number; y: number }, now: number): void {
    this.kick = Math.max(0, this.kick - dtMs / 110);
    const target = reload === null ? 0 : Math.sin(Math.PI * Math.min(1, reload)) ;
    this.reloadK += (target - this.reloadK) * Math.min(1, dtMs / 90);
    this.swayX += (sway.x * 0.35 - this.swayX) * Math.min(1, dtMs / 120);
    this.swayY += (sway.y * 0.25 - this.swayY) * Math.min(1, dtMs / 120);
    const s = SPEC[this.current];
    const hide = Math.max(this.lowered, Phaser.Math.Easing.Sine.In(cover));
    const breathe = Math.sin(now / 900) * 4;
    const x = s.x + this.swayX + this.kick * 8 + this.reloadK * 30;
    const y = H - 18 + breathe + this.swayY + this.kick * 34 + this.reloadK * 120 + hide * (s.h + 40);
    const base = s.h / this.gun.height;
    this.gun.setPosition(x, y).setAngle(-this.kick * 7 + this.reloadK * 24).setScale(base * (1 + this.kick * 0.04));
  }

  setTint(color: number): void {
    this.gun.setTint(color);
    this.melee.setTint(color);
  }

  get visibleNow(): boolean {
    return this.gun.y < H + 40;
  }

  get bounds(): { x: number; y: number; w: number; h: number; current: GunId } {
    const b = this.gun.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height, current: this.current };
  }

  destroy(): void {
    this.gun.destroy();
    this.melee.destroy();
  }
}
