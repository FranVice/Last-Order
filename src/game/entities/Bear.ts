import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedStats } from '../config';
import { keepHeadInView, project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import { FOREST_FRAMES } from '../data/fase2/forestFrames';
import type { FrameBox } from '../data/comun/enemyFrames';
import type { EnemyCtx, EnemyStep } from './types';
import { Infected } from './Infected';
import { bearAfterSupport, bearDamageTaken, bearNext, type BearPhase } from '../systems/forest';

const BE = GAME_CONFIG.bear;
const FR = FOREST_FRAMES.bear;
type Pose = keyof typeof FR.poses;
const BODY_METERS = 1.74;

export interface BearStep extends EnemyStep {
  /** Zarpazo: llega el contacto (la escena aplica el daño o el bloqueo una sola vez). */
  swipe?: boolean;
  /** Se retira: entra una bandada de cuervos. */
  flock?: boolean;
  /** Ruge (presentación y al volver). */
  roar?: boolean;
}

/**
 * Oso infectado (0.11): jefe de la entrada del pueblo. Enorme y muy resistente. Ciclo (0.13):
 * aproximación → pata alzada (aviso) → zarpazo 1 → apoyo corto → pata alzada (aviso) →
 * zarpazo 2 → apoyo → retirada (llegan los cuervos) → giro (recuperación) y vuelta. Cada
 * zarpazo: media vida si no estás cubierto, una sola vez; cubierto, se estrella. La
 * vida no se recupera entre retiradas: el progreso se mantiene. Todo por tiempo de juego.
 */
export class Bear {
  readonly id = 500000;
  readonly kind = 'bear' as const;
  readonly stats: InfectedStats = GAME_CONFIG.infected.bear;
  readonly maxHp: number = BE.hp;
  readonly elite = false;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ghost: Phaser.GameObjects.Image;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly marker: Phaser.GameObjects.Graphics;
  hp: number = BE.hp;
  distance: number;
  lane = 0;
  phase: BearPhase = 'intro';
  state: 'active' | 'dying' | 'dead' = 'active';
  private phaseAt: number | null = null;
  private phaseMs: number = BE.introMs;
  private pose: Pose = 'approach';
  private flashUntil = 0;
  private recoil = 0;
  private walkT = 0;
  private sway = Math.random() * Math.PI * 2;
  /** Zarpazos lanzados, conectados, bloqueados; retiradas (bandadas). */
  swipes = 0;
  landed = 0;
  blocks = 0;
  retreats = 0;
  /** Zarpazos lanzados en el acercamiento actual. */
  visitSwipes = 0;
  markUntil = 0;
  /** 0.14 · distraído por Rex hasta este momento: se queda quieto y su ciclo no avanza. */
  private distractUntil = 0;

  constructor(private scene: Phaser.Scene, distance: number = BE.enterDistance, private readonly speedMult = 1) {
    this.distance = distance;
    this.ground = scene.add.graphics();
    this.marker = scene.add.graphics().setDepth(1460);
    this.ghost = scene.add.image(0, 0, 'v11-bear-approach').setOrigin(0.5, 1).setAlpha(0);
    this.sprite = scene.add.image(0, 0, 'v11-bear-approach').setOrigin(FR.poses.approach.foot, 1);
    this.layout(0);
  }

  get alive(): boolean {
    return this.state === 'active';
  }

  get enraged(): boolean {
    return this.hp <= this.maxHp * BE.enrageAt;
  }

  get windingUp(): boolean {
    return this.phase === 'raise';
  }

  /** Pata alzada: hay que cubrirse. */
  get threatening(): boolean {
    return this.alive && this.phase === 'raise';
  }

  get inKnifeRange(): boolean {
    return this.alive && this.distance <= GAME_CONFIG.weapons.knife.range;
  }

  /** Sin el panel de embestida humano: su aviso es la pata alzada y el indicador. */
  meleePrep(_now: number): number | null {
    return null;
  }

  /** Progreso 0..1 del aviso (pata alzada), o null. */
  raiseProgress(now: number): number | null {
    if (this.phase !== 'raise' || this.phaseAt === null) return null;
    return Phaser.Math.Clamp((now - this.phaseAt) / this.phaseMs, 0, 1);
  }

  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h;
    const f = FR.poses[this.pose];
    const fb = (b: FrameBox): Box => ({ x: left + b[0] * w, y: top + b[1] * h, w: b[2] * w, h: b[3] * h });
    return { id: this.id, distance: this.distance, alive: this.alive, body: fb(f.body), head: fb(f.head) };
  }

  /** Daño real: cráneo duro y pelaje que frena los perdigones. */
  adjustDamage(damage: number, head: boolean, shotgun = false): number {
    return bearDamageTaken(damage, head, shotgun, BE);
  }

  update(dtMs: number, ctx: EnemyCtx): BearStep {
    const now = ctx.now;
    const step: BearStep = { damage: 0 };
    if (!this.alive) return step;
    if (this.phaseAt === null) {
      this.phaseAt = now;
      step.roar = true;
    }
    if (now < this.distractUntil) {
      // Distraído: el ciclo (y el zarpazo pendiente) se congela; nunca recibe daño por ello.
      this.phaseAt += dtMs;
      this.sway += dtMs * 0.004;
      this.layout(now);
      return step;
    }
    const sp = this.speedMult * (this.enraged ? 1.15 : 1);
    if (this.phase === 'approach') {
      this.distance = Math.max(BE.swipeDistance, this.distance - (BE.approachSpeed * sp * dtMs) / 1000);
      this.walkT += dtMs;
      if (this.distance <= BE.swipeDistance) this.enter('raise', now, step);
    } else if (this.phase === 'retreat') {
      this.distance = Math.min(BE.retreatTo, this.distance + (BE.retreatSpeed * sp * dtMs) / 1000);
      this.walkT += dtMs;
      if (this.distance >= BE.retreatTo) this.enter('turn', now, step);
    } else if (now - this.phaseAt >= this.phaseMs) {
      this.enter(this.phase === 'support' ? bearAfterSupport(this.visitSwipes, BE.swipesPerVisit) : bearNext(this.phase), now, step);
    }
    this.sway += dtMs * 0.0016;
    this.recoil = Math.max(0, this.recoil - dtMs / 160);
    this.layout(now);
    return step;
  }

  private enter(phase: BearPhase, now: number, step: BearStep): void {
    this.phase = phase;
    this.phaseAt = now;
    switch (phase) {
      case 'raise':
        this.phaseMs = this.enraged ? BE.raiseEnragedMs : BE.raiseMs;
        // Sin aviso (0 ms): el zarpazo sale en el mismo paso, sin «pata alzada» visible.
        if (this.phaseMs > 0) step.windup = 'charge';
        else {
          this.enter('swipe', now, step);
          return;
        }
        break;
      case 'swipe':
        // Contacto: el daño (o el bloqueo) entra una sola vez, al empezar el zarpazo.
        this.phaseMs = BE.swipeMs;
        this.swipes += 1;
        this.visitSwipes += 1;
        step.swipe = true;
        break;
      case 'support':
        // Entre el primer y el segundo zarpazo, apoyo corto; tras el último, el largo.
        this.phaseMs = this.visitSwipes < BE.swipesPerVisit ? BE.betweenSwipesMs : BE.supportMs;
        break;
      case 'retreat':
        this.phaseMs = 0;
        this.visitSwipes = 0;
        this.retreats += 1;
        step.flock = true;
        break;
      case 'turn':
        this.phaseMs = 700;
        step.roar = true;
        break;
      default:
        this.phaseMs = 0;
    }
  }

  hit(damage: number, now: number, _knockback?: number): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 70;
    this.markUntil = now + 300;
    this.recoil = 1;
    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
      return true;
    }
    return false;
  }

  /** 0.14 · Rex lo distrae: gana tiempo, nunca lo hiere ni lo elimina. */
  distract(now: number, ms: number): void {
    if (!this.alive) return;
    this.distractUntil = Math.max(this.distractUntil, now + ms);
    this.markUntil = now + 300;
  }

  meleeHit(now: number, damage: number, _knockback: number, _staggerMs: number): boolean {
    return this.hit(damage, now);
  }

  knifeHit(now: number): boolean {
    return this.hit(GAME_CONFIG.weapons.knife.damage, now);
  }

  private die(): void {
    this.state = 'dying';
    this.marker.clear();
    this.setPose('fall', this.scene.time.now);
    this.sprite.setTint(0x8a6a62).setTintMode(Phaser.TintModes.MULTIPLY);
    this.layoutPose(this.scene.time.now);
    this.scene.time.delayedCall(2800, () => {
      if (this.state !== 'dying') return;
      this.scene.tweens.add({ targets: [this.sprite, this.ground], alpha: 0, duration: 800, onComplete: () => this.destroy() });
    });
  }

  private setPose(pose: Pose, now: number): void {
    if (pose === this.pose) return;
    this.ghost.setTexture(`v11-bear-${this.pose}`).setData('from', now).setData('pose', this.pose);
    this.pose = pose;
    this.sprite.setTexture(`v11-bear-${pose}`).setOrigin(FR.poses[pose].foot, 1);
  }

  private currentPose(): Pose {
    switch (this.phase) {
      case 'raise':
        return 'raise';
      case 'swipe':
        return 'swipe';
      case 'support':
        return 'support';
      case 'retreat':
        return 'retreat';
      case 'approach':
        // Pasos pesados: alterna la aproximación con el apoyo.
        return Math.floor(this.walkT / 520) % 2 === 0 ? 'approach' : 'support';
      default:
        return 'approach';
    }
  }

  private layout(now: number): void {
    if (this.state !== 'active') return;
    this.setPose(this.currentPose(), now);
    this.layoutPose(now);
  }

  private layoutPose(now: number): void {
    const lateral = Math.sin(this.sway) * 0.12;
    const p = project(this.distance, this.lane + lateral);
    const upright = (1 - FR.poses.idle.head[1]) * FR.h;
    const h = BODY_METERS * this.stats.height * p.pxPerMeter;
    const scale = h / upright;
    const s = this.sprite;
    const f = FR.poses[this.pose];
    s.setScale(scale * (this.phase === 'swipe' ? 1.06 : 1));
    const headOffset = (f.head[0] + f.head[2] / 2 - f.foot) * s.displayWidth;
    const px = keepHeadInView(p.x, headOffset);
    const step = this.phase === 'approach' || this.phase === 'retreat' ? Math.abs(Math.sin((this.walkT / 520) * Math.PI)) * h * 0.012 : 0;
    s.setPosition(px, p.y - step + this.recoil * h * 0.01).setAngle(this.phase === 'raise' ? -2 : 0);
    s.setDepth(1000 - this.distance * 10);
    const from = (this.ghost.getData('from') as number | undefined) ?? -Infinity;
    const k = (now - from) / 120;
    const gp = this.ghost.getData('pose') as Pose | undefined;
    this.ghost
      .setVisible(k < 1 && this.state === 'active')
      .setAlpha(Math.max(0, 1 - k) * 0.8)
      .setOrigin(gp ? FR.poses[gp].foot : 0.5, 1)
      .setScale(s.scaleX)
      .setPosition(s.x, s.y)
      .setDepth(s.depth + 0.1);
    this.decorate(now, { x: s.x, y: p.y }, h);
  }

  /** Niebla, destellos, sombra y el aviso de la pata alzada (indicador que se llena). */
  private decorate(now: number, p: { x: number; y: number }, h: number): void {
    const s = this.sprite;
    const far = Phaser.Math.Clamp((this.distance - 4) / (Infected.fogFar - 4), 0, 1) * 0.5;
    const raise = this.raiseProgress(now);
    if (now < this.flashUntil) {
      s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    } else if (this.state === 'active') {
      const r = 236;
      let g = 230, b = 224;
      if (raise !== null) {
        // Pata alzada: se tiñe de rojo y late cada vez más rápido.
        const k = 0.5 + 0.5 * Math.sin(now / (90 - raise * 50));
        g = Phaser.Math.Linear(g, 120, 0.55 * k * (0.4 + raise));
        b = Phaser.Math.Linear(b, 110, 0.55 * k * (0.4 + raise));
      }
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(r, g, b), Infected.fog, 100, far * 100);
      s.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    const gr = this.ground;
    gr.clear();
    gr.setDepth(s.depth - 0.5);
    gr.fillStyle(0x000000, 0.45 * (1 - far)).fillEllipse(p.x, p.y, h * 0.9, h * 0.16);
    const mk = this.marker;
    mk.clear();
    if (raise !== null) {
      const pulse = 0.6 + 0.4 * Math.sin(now / 55);
      const r = Phaser.Math.Clamp(h * 0.05, 22, 40);
      const cx = Phaser.Math.Clamp(s.x, 80, GAME_CONFIG.width - 80);
      const cy = Math.max(GAME_CONFIG.hud.reserveTop + r * 1.4, s.y - s.displayHeight - r * 1.4);
      mk.lineStyle(Math.max(5, r * 0.24), 0x1a0606, 0.75).strokeCircle(cx, cy, r);
      mk.lineStyle(Math.max(5, r * 0.24), 0xe03a2f, pulse);
      mk.beginPath();
      mk.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * raise, false);
      mk.strokePath();
      mk.fillStyle(0xe03a2f, pulse);
      mk.fillRect(cx - r * 0.12, cy - r * 0.55, r * 0.24, r * 0.7);
      mk.fillCircle(cx, cy + r * 0.42, r * 0.13);
    }
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.ghost.destroy();
    this.ground.destroy();
    this.marker.destroy();
  }
}
