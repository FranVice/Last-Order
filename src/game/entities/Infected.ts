import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';

/** Cajas de impacto normalizadas sobre cada sprite (0..1 desde la esquina superior izquierda). */
const HITBOXES: Record<InfectedKind, { body: Box; head: Box }> = {
  walker: { body: { x: 0.12, y: 0.13, w: 0.78, h: 0.87 }, head: { x: 0.46, y: 0.0, w: 0.33, h: 0.15 } },
  runner: { body: { x: 0.08, y: 0.14, w: 0.82, h: 0.86 }, head: { x: 0.6, y: 0.0, w: 0.27, h: 0.17 } },
  brute: { body: { x: 0.12, y: 0.12, w: 0.8, h: 0.88 }, head: { x: 0.66, y: 0.0, w: 0.32, h: 0.15 } },
};

/** Altura real aproximada de una persona (m). */
const BODY_METERS = 1.74;
const FOG = Phaser.Display.Color.ValueToColor(0x6f7880);

export type InfectedState = 'walking' | 'attacking' | 'dying' | 'dead';

let nextId = 1;

export class Infected {
  readonly id = nextId++;
  readonly kind: InfectedKind;
  readonly stats: InfectedStats;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ground: Phaser.GameObjects.Graphics;
  hp: number;
  distance: number;
  lane: number;
  state: InfectedState = 'walking';
  private speed: number;
  private phase = Math.random() * Math.PI * 2;
  private staggerUntil = 0;
  private nextAttackAt = 0;
  private flashUntil = 0;
  private lunge = 0;

  constructor(
    private scene: Phaser.Scene,
    kind: InfectedKind,
    lane: number,
    speedMultiplier: number,
  ) {
    this.kind = kind;
    this.stats = GAME_CONFIG.infected[kind];
    this.hp = this.stats.hp;
    this.lane = lane;
    this.distance = GAME_CONFIG.spawn.farDistance;
    this.speed = this.stats.speed * speedMultiplier * (0.9 + Math.random() * 0.2);
    this.ground = scene.add.graphics();
    this.sprite = scene.add.image(0, 0, `infected-${kind}`).setOrigin(0.5, 1);
    if (Math.random() < 0.5) this.sprite.setFlipX(false);
    this.layout(0);
  }

  get alive(): boolean {
    return this.state === 'walking' || this.state === 'attacking';
  }

  /** Datos para la resolución del disparo (en coordenadas del lienzo). */
  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h;
    const hb = HITBOXES[this.kind];
    const flip = s.flipX;
    const box = (b: Box): Box => ({
      x: left + (flip ? 1 - b.x - b.w : b.x) * w,
      y: top + b.y * h,
      w: b.w * w,
      h: b.h * h,
    });
    return { id: this.id, distance: this.distance, alive: this.alive, body: box(hb.body), head: box(hb.head) };
  }

  /** Avanza la simulación. Devuelve el daño a aplicar al jugador en este paso (0 si ninguno). */
  update(dtMs: number, now: number): number {
    if (this.state === 'dead') return 0;
    this.phase += dtMs * 0.001 * (this.kind === 'runner' ? 9 : this.kind === 'brute' ? 3.4 : 4.6);
    let damage = 0;
    const atk = GAME_CONFIG.spawn.attackDistance;

    if (this.state === 'walking') {
      if (now >= this.staggerUntil) this.distance -= (this.speed * dtMs) / 1000;
      if (this.distance <= atk) {
        this.distance = atk;
        this.state = 'attacking';
        // Breve preparación antes del primer golpe: última oportunidad para reaccionar.
        this.nextAttackAt = now + 380;
      }
    } else if (this.state === 'attacking') {
      if (now >= this.nextAttackAt && now >= this.staggerUntil) {
        damage = this.stats.damage;
        this.nextAttackAt = now + this.stats.attackEvery * 1000;
        this.lunge = 1;
      }
    }
    this.lunge = Math.max(0, this.lunge - dtMs / 260);
    this.layout(now);
    return damage;
  }

  /** Recibe un impacto. Devuelve true si muere. */
  hit(damage: number, now: number): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 70;
    this.staggerUntil = now + (this.kind === 'brute' ? 120 : 260);
    if (this.state === 'attacking') {
      // Un impacto le hace retroceder y retrasa su siguiente golpe.
      this.state = 'walking';
    }
    this.distance = Math.min(GAME_CONFIG.spawn.farDistance, this.distance + this.stats.knockback);
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    this.layout(now);
    return false;
  }

  private die(): void {
    this.state = 'dying';
    this.ground.clear();
    const s = this.sprite;
    s.setTint(0x7a2a24);
    const dir = this.lane >= 0 ? 1 : -1;
    this.scene.tweens.add({
      targets: s,
      angle: dir * (70 + Math.random() * 20),
      y: s.y + s.displayHeight * 0.08,
      alpha: 0,
      duration: 620,
      ease: 'Quad.easeIn',
      onComplete: () => this.destroy(),
    });
  }

  private layout(now: number): void {
    if (this.state === 'dying' || this.state === 'dead') return;
    const st = this.stats;
    const sway = Math.sin(this.phase * 0.5) * st.sway;
    const p = project(this.distance, this.lane + sway);
    const s = this.sprite;
    const h = BODY_METERS * st.height * p.pxPerMeter;
    const scale = h / s.height;
    const bob = Math.abs(Math.sin(this.phase)) * h * 0.012;
    const lungeScale = 1 + this.lunge * 0.09;
    s.setScale(scale * lungeScale * (1 + Math.sin(this.phase * 2) * 0.008), scale * lungeScale);
    s.setPosition(p.x, p.y - bob + this.lunge * h * 0.04);
    s.setAngle(Math.sin(this.phase) * (this.kind === 'runner' ? 4 : 2.5));
    s.setDepth(1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);

    // Niebla: lejos se funden con el fondo; cerca, nítidos.
    const far = Phaser.Math.Clamp((this.distance - 4) / (GAME_CONFIG.spawn.farDistance - 4), 0, 1);
    s.setAlpha(1 - far * 0.45);
    if (now < this.flashUntil) {
      s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    } else {
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(232, 228, 222), FOG, 100, far * 100);
      s.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    // Sombra en el suelo y aviso rojo cuando está a punto de golpear.
    const g = this.ground;
    g.clear();
    const shadowW = h * 0.42;
    g.fillStyle(0x000000, 0.45 * (1 - far));
    g.fillEllipse(p.x, p.y, shadowW, shadowW * 0.22);
    if (this.distance < 7) {
      const danger = 1 - (this.distance - GAME_CONFIG.spawn.attackDistance) / (7 - GAME_CONFIG.spawn.attackDistance);
      const pulse = 0.55 + 0.45 * Math.sin(now / 90);
      g.lineStyle(Math.max(2, h * 0.008), 0xd6342b, Phaser.Math.Clamp(danger, 0, 1) * pulse * 0.85);
      g.strokeEllipse(p.x, p.y, shadowW * 1.25, shadowW * 0.3);
    }
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.ground.destroy();
  }
}
