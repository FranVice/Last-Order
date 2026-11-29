import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import type { EnemyCtx, EnemyStep } from './types';

const B = GAME_CONFIG.boss;
const BODY: Box = { x: 0.1, y: 0.12, w: 0.8, h: 0.88 };
const HEAD: Box = { x: 0.38, y: 0.0, w: 0.34, h: 0.15 };
const BODY_METERS = 1.74;

export type BossState = 'enter' | 'idle' | 'prep' | 'charge' | 'stunned' | 'recoil' | 'retreat' | 'dying' | 'dead';

/**
 * Primer jefe: «El Defensa», jugador de fútbol americano infectado.
 * Avanza, baja el hombro (aviso), embiste a gran velocidad y retrocede para
 * volver a cargar. Si la cobertura está puesta en el impacto, choca contra ella
 * y queda aturdido (más daño). La retirada es la ventana para disparar o
 * recargar. Con poca vida acelera, pero el aviso nunca baja de `prepEnragedMs`.
 */
export class Boss {
  readonly id = 300000;
  readonly kind = 'boss' as const;
  readonly stats: InfectedStats = GAME_CONFIG.infected.boss;
  readonly maxHp: number = B.hp;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly ghosts: Phaser.GameObjects.Image[] = [];
  hp: number = B.hp;
  distance: number;
  lane = 0;
  state: BossState = 'enter';
  private stateStart = 0;
  private stateMs = 0;
  private from = { d: 0, lane: 0 };
  private to = { d: 0, lane: 0 };
  private phase = 0;
  private flashUntil = 0;
  private holdsTurn = false;
  private started = false;
  /** Embestidas completadas y si la última golpeó (el jugador aún aprende el gesto). */
  charges = 0;
  blocks = 0;
  private lastHit = false;
  markUntil = 0;

  constructor(private scene: Phaser.Scene, spawnDistance: number) {
    this.distance = spawnDistance;
    this.ground = scene.add.graphics();
    this.sprite = scene.add.image(0, 0, 'boss-linebacker').setOrigin(0.5, 1);
    for (let i = 0; i < 3; i++) this.ghosts.push(scene.add.image(0, 0, 'boss-linebacker').setOrigin(0.5, 1).setAlpha(0).setTint(0xff8a3a).setTintMode(Phaser.TintModes.FILL));
    this.layout(0);
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'dead';
  }

  get enraged(): boolean {
    return this.hp <= this.maxHp * B.enrageAt;
  }

  get windingUp(): boolean {
    return this.state === 'prep';
  }

  /** Bajando el hombro o en plena carrera: hay que cubrirse. */
  get threatening(): boolean {
    return this.state === 'prep' || this.state === 'charge';
  }

  get stunned(): boolean {
    return this.state === 'stunned';
  }

  /** Retirándose: ventana para disparar y recargar. */
  get retreating(): boolean {
    return this.state === 'retreat' || this.state === 'recoil';
  }

  get inKnifeRange(): boolean {
    return this.alive && this.distance <= GAME_CONFIG.weapons.knife.range;
  }

  /** La embestida del jefe no se corta con el cuchillo: no cuenta como embestida normal. */
  meleePrep(_now: number): number | null {
    return null;
  }

  /** Progreso 0..1 del aviso + carrera (para el aviso de cobertura). */
  chargeProgress(now: number): number | null {
    const k = Phaser.Math.Clamp((now - this.stateStart) / Math.max(1, this.stateMs), 0, 1);
    if (this.state === 'prep') return k * 0.75;
    if (this.state === 'charge') return 0.75 + k * 0.25;
    return null;
  }

  /** Embestida «de aprendizaje»: avisos largos mientras aprende a cubrirse. */
  get learning(): boolean {
    return this.charges < B.learnCharges || (this.lastHit && this.blocks === 0);
  }

  private go(state: BossState, now: number, ms: number, to: { d: number; lane: number }): void {
    this.state = state;
    this.stateStart = now;
    this.stateMs = ms;
    this.from = { d: this.distance, lane: this.lane };
    this.to = to;
  }

  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w / 2;
    const top = s.y - h;
    const box = (b: Box): Box => ({ x: left + b.x * w, y: top + b.y * h, w: b.w * w, h: b.h * h });
    return { id: this.id, distance: this.distance, alive: this.alive, body: box(BODY), head: box(HEAD) };
  }

  /** Daño real de un impacto: el casco amortigua la cabeza; aturdido recibe más. */
  adjustDamage(damage: number, head: boolean): number {
    let d = head ? damage * B.helmet : damage;
    if (this.state === 'stunned') d *= B.stunBonus;
    return d;
  }

  update(dtMs: number, ctx: EnemyCtx): EnemyStep {
    const now = ctx.now;
    const step: EnemyStep = { damage: 0 };
    if (!this.alive) return step;
    if (!this.started) {
      this.started = true;
      this.go('enter', now, 1, { d: B.chargeFrom, lane: 0 });
    }
    const k = Phaser.Math.Clamp((now - this.stateStart) / Math.max(1, this.stateMs), 0, 1);
    this.phase += dtMs * 0.001 * (this.state === 'charge' ? 16 : this.state === 'retreat' ? 3 : 4);
    switch (this.state) {
      case 'enter':
        this.distance -= (this.stats.speed * dtMs) / 1000;
        if (this.distance <= B.chargeFrom) {
          this.distance = B.chargeFrom;
          this.go('idle', now, 500, { d: this.distance, lane: 0 });
        }
        break;
      case 'idle':
        this.lane = Math.sin(now / 900) * 0.15;
        if (k >= 1 && ctx.turn(this.id)) {
          this.holdsTurn = true;
          const ms = this.learning ? B.prepLearnMs : this.enraged ? B.prepEnragedMs : B.prepMs;
          this.go('prep', now, ms, { d: this.distance, lane: this.lane });
          step.windup = 'charge';
        }
        break;
      case 'prep':
        // Pisa fuerte y baja el hombro; se adelanta un poco al final del aviso.
        this.distance = this.from.d - 0.6 * Phaser.Math.Easing.Quadratic.In(k);
        if (k >= 1) {
          this.go('charge', now, B.chargeMs, { d: 1.55, lane: 0 });
          step.launch = true;
        }
        break;
      case 'charge': {
        const e = Phaser.Math.Easing.Quadratic.In(k);
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
        this.lane = Phaser.Math.Linear(this.from.lane, 0, e);
        if (k >= 1) {
          this.charges += 1;
          this.holdsTurn = false;
          if (ctx.covered) {
            this.blocks += 1;
            this.lastHit = false;
            step.blocked = true;
            ctx.done(this.id, B.stunMs);
            this.distance = 2.3;
            this.go('stunned', now, B.stunMs, { d: 2.3, lane: 0 });
          } else {
            this.lastHit = true;
            step.damage = B.damage;
            this.markUntil = now + 900;
            ctx.done(this.id, 400);
            this.go('recoil', now, 420, { d: 3.2, lane: 0 });
          }
        }
        break;
      }
      case 'stunned':
        if (k >= 1) this.startRetreat(now);
        break;
      case 'recoil': {
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, Phaser.Math.Easing.Quadratic.Out(k));
        if (k >= 1) this.startRetreat(now);
        break;
      }
      case 'retreat': {
        const e = Phaser.Math.Easing.Sine.InOut(k);
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
        this.lane = Math.sin(now / 700) * 0.2;
        if (k >= 1) this.go('idle', now, this.lastHit ? 900 : 350, { d: this.distance, lane: this.lane });
        break;
      }
    }
    this.layout(now);
    return step;
  }

  private startRetreat(now: number): void {
    const base = this.enraged ? B.retreatEnragedMs : B.retreatMs;
    // Si acaba de golpear, retirada más larga: tiempo para recuperarse y recargar.
    this.go('retreat', now, base + (this.lastHit ? 700 : 0), { d: B.retreatTo, lane: 0 });
  }

  /** Recibe un impacto. Nada le frena en plena carrera. Devuelve true si cae. */
  hit(damage: number, now: number, _knockback?: number): boolean {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - damage);
    this.flashUntil = now + 70;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  meleeHit(now: number, damage: number, _knockback: number, _staggerMs: number): boolean {
    return this.hit(damage, now);
  }

  knifeHit(now: number): boolean {
    return this.hit(GAME_CONFIG.weapons.knife.damage, now);
  }

  /** Pies en pantalla (para soltar el fusil donde cae). */
  get feet(): { x: number; y: number; distance: number } {
    return { x: this.sprite.x, y: this.sprite.y, distance: this.distance };
  }

  private die(): void {
    this.state = 'dying';
    this.ground.clear();
    for (const g of this.ghosts) g.setAlpha(0);
    const s = this.sprite;
    s.setTint(0x8a3a30).setTintMode(Phaser.TintModes.MULTIPLY);
    // Cae de rodillas y luego de bruces.
    this.scene.tweens.add({
      targets: s,
      scaleY: s.scaleY * 0.82,
      angle: 8,
      duration: 380,
      ease: 'Quad.easeOut',
      onComplete: () => {
        this.scene.tweens.add({ targets: s, angle: 84, alpha: 0.85, duration: 620, ease: 'Quad.easeIn', onComplete: () => {
          this.scene.tweens.add({ targets: s, alpha: 0, delay: 1400, duration: 800, onComplete: () => this.destroy() });
        } });
      },
    });
  }

  private layout(now: number): void {
    if (!this.alive) return;
    const p = project(this.distance, this.lane);
    const s = this.sprite;
    const h = BODY_METERS * this.stats.height * p.pxPerMeter;
    const scale = h / s.height;
    const k = Phaser.Math.Clamp((now - this.stateStart) / Math.max(1, this.stateMs), 0, 1);
    let sx = scale;
    let sy = scale;
    let angle = Math.sin(this.phase) * 2.5;
    let y = p.y;
    if (this.state === 'prep') {
      // Hombro bajado: se inclina hacia delante y se encoge, temblando.
      const e = Phaser.Math.Easing.Back.Out(Math.min(1, k * 1.8));
      angle = -16 * e + Math.sin(now / 30) * 1.5 * k;
      sy *= 1 - 0.12 * e;
      sx *= 1 + 0.06 * e;
      y += Math.abs(Math.sin(now / 160)) * h * 0.01;
    } else if (this.state === 'charge') {
      angle = -20;
      sy *= 0.9;
      sx *= 1.08;
      y -= Math.abs(Math.sin(this.phase)) * h * 0.03;
    } else if (this.state === 'stunned') {
      angle = Math.sin(now / 120) * 9;
      sy *= 0.95;
    } else if (this.state === 'retreat') {
      angle = 4 + Math.sin(this.phase) * 3;
    }
    s.setScale(sx, sy).setAngle(angle).setPosition(p.x, y);
    s.setDepth(this.state === 'charge' && this.distance < 4 ? 1300 : 1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);
    if (now < this.flashUntil) s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    else {
      let c = 0xf0e8e0;
      if (now < this.markUntil) c = 0xff6050;
      else if (this.state === 'prep' || this.state === 'charge') {
        const pulse = 0.5 + 0.5 * Math.sin(now / (this.state === 'charge' ? 30 : 60));
        c = Phaser.Display.Color.GetColor(255, Math.round(150 + 70 * (1 - pulse)), Math.round(110 + 60 * (1 - pulse)));
      } else if (this.state === 'stunned') c = 0xc8d0ff;
      s.setTint(c).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    // Estela de la carrera.
    this.ghosts.forEach((g, i) => {
      if (this.state !== 'charge') return void g.setAlpha(0);
      const back = Math.max(0, k - (i + 1) * 0.12);
      const d = Phaser.Math.Linear(this.from.d, this.to.d, Phaser.Math.Easing.Quadratic.In(back));
      const gp = project(d, this.lane);
      const gs = (BODY_METERS * this.stats.height * gp.pxPerMeter) / s.height;
      g.setPosition(gp.x, gp.y).setScale(gs * 1.08, gs * 0.9).setAngle(-20).setDepth(s.depth - 1 - i).setAlpha(0.22 - i * 0.06);
    });

    const g = this.ground;
    g.clear();
    const shadowW = h * 0.5;
    g.fillStyle(0x000000, 0.5).fillEllipse(p.x, p.y, shadowW, shadowW * 0.22);
    if (this.state === 'prep') {
      const pulse = 0.6 + 0.4 * Math.sin(now / 45);
      const r = Phaser.Math.Clamp(h * 0.06, 24, 44);
      const cx = s.x;
      const cy = Math.max(r * 2.4, y - s.displayHeight - r * 1.5);
      g.lineStyle(Math.max(5, r * 0.24), 0x1a0606, 0.8).strokeCircle(cx, cy, r);
      g.lineStyle(Math.max(5, r * 0.24), 0xffa13a, pulse);
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
      g.strokePath();
      g.fillStyle(0xffa13a, pulse).fillRect(cx - r * 0.13, cy - r * 0.55, r * 0.26, r * 0.7).fillCircle(cx, cy + r * 0.42, r * 0.14);
      // Línea de carga: del jefe hacia el jugador.
      g.lineStyle(Math.max(4, h * 0.012), 0xffa13a, 0.25 + 0.35 * k * pulse);
      g.lineBetween(p.x - shadowW * 0.35, p.y, 360 - 180, 1280);
      g.lineBetween(p.x + shadowW * 0.35, p.y, 360 + 180, 1280);
    } else if (this.state === 'stunned') {
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      g.lineStyle(5, 0xa8b8ff, 0.5 + 0.4 * pulse).strokeEllipse(p.x, p.y - h * 0.95, s.displayWidth * 0.5, h * 0.12);
    }
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.ground.destroy();
    for (const g of this.ghosts) g.destroy();
  }
}
