import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import type { EnemyCtx, EnemyStep } from './types';

const L = GAME_CONFIG.leaper;
/** Caja del cuerpo y centro de la cabeza sobre el sprite del saltador (0..1). */
const BODY: Box = { x: 0.18, y: 0.13, w: 0.66, h: 0.85 };
const HEAD = { x: 0.71, y: 0.1, r: 0.11 };
const BODY_METERS = 1.74;

export type LeaperState = 'sleeping' | 'waking' | 'approach' | 'scuttle' | 'crouch' | 'leap' | 'stunned' | 'recover' | 'dying' | 'dead';

let nextId = 200000;

/**
 * Saltador. Corre de lado a lado a media distancia, se agacha (aviso: postura
 * baja, temblor y anillo rojo) y salta hacia el jugador. Si el jugador está a
 * cubierto en el momento del impacto, se estrella contra la cobertura y queda
 * aturdido en el suelo (ventana para castigarlo); si no, golpea con el
 * fotograma de embestida.
 *
 * `sleeper`: el cadáver de la cama del dormitorio. Empieza tumbado y despierta
 * al cabo de un momento (o al recibir un disparo).
 */
export class Leaper {
  readonly id = nextId++;
  readonly kind: 'leaper' | 'sleeper';
  readonly stats: InfectedStats;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ground: Phaser.GameObjects.Graphics;
  hp: number;
  distance: number;
  lane: number;
  height = 0;
  state: LeaperState;
  private stateStart = 0;
  private stateMs = 0;
  private from = { d: 0, lane: 0 };
  private to = { d: 0, lane: 0 };
  private phase = Math.random() * Math.PI * 2;
  private flashUntil = 0;
  private holdsTurn = false;
  private started = false;
  private dir: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
  private speed: number;
  /** Instante en que despierta el cadáver (lo fija la escena). */
  wakeAt = Infinity;
  markUntil = 0;
  leaps = 0;

  constructor(private scene: Phaser.Scene, kind: 'leaper' | 'sleeper', lane: number, speedMultiplier: number, spawnDistance: number) {
    this.kind = kind;
    this.stats = GAME_CONFIG.infected[kind];
    this.hp = this.stats.hp;
    this.lane = lane;
    this.distance = spawnDistance;
    this.speed = this.stats.speed * speedMultiplier;
    this.state = kind === 'sleeper' ? 'sleeping' : 'approach';
    this.ground = scene.add.graphics();
    this.sprite = scene.add.image(0, 0, 'infected-hopper').setOrigin(0.5, 1);
    this.layout(0);
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'dead';
  }

  get windingUp(): boolean {
    return this.state === 'crouch';
  }

  /** Agachado o en el aire: el momento de cubrirse. */
  get threatening(): boolean {
    return this.state === 'crouch' || this.state === 'leap';
  }

  get stunned(): boolean {
    return this.state === 'stunned';
  }

  get inKnifeRange(): boolean {
    return this.alive && this.state !== 'sleeping' && this.distance <= GAME_CONFIG.weapons.knife.range;
  }

  /** Progreso del ataque (aviso y salto) para el aviso de embestida, o null. */
  meleePrep(now: number): number | null {
    const k = Phaser.Math.Clamp((now - this.stateStart) / Math.max(1, this.stateMs), 0, 1);
    if (this.state === 'crouch') return k * 0.7;
    if (this.state === 'leap') return 0.7 + k * 0.3;
    return null;
  }

  /** Despierta ya (el cadáver de la cama). */
  wake(now: number): void {
    if (this.state !== 'sleeping') return;
    this.go('waking', now, 1100, { d: this.distance - 0.4, lane: 0.2 });
  }

  private go(state: LeaperState, now: number, ms: number, to: { d: number; lane: number }): void {
    this.state = state;
    this.stateStart = now;
    this.stateMs = ms;
    this.from = { d: this.distance, lane: this.lane };
    this.to = to;
  }

  target(): Target {
    const s = this.sprite;
    const b = s.getBounds();
    // Cuerpo: el rectángulo del sprite (sigue a la rotación); cabeza: punto girado.
    const head = this.headPoint();
    const r = HEAD.r * s.displayHeight;
    const body: Box = s.angle === 0
      ? { x: s.x - s.displayWidth * 0.5 + BODY.x * s.displayWidth, y: s.y - s.displayHeight + BODY.y * s.displayHeight, w: BODY.w * s.displayWidth, h: BODY.h * s.displayHeight }
      : { x: b.x + b.width * 0.08, y: b.y + b.height * 0.08, w: b.width * 0.84, h: b.height * 0.84 };
    return { id: this.id, distance: this.distance, alive: this.alive, body, head: { x: head.x - r, y: head.y - r, w: r * 2, h: r * 2 } };
  }

  private headPoint(): { x: number; y: number } {
    const s = this.sprite;
    const flip = s.flipX ? -1 : 1;
    const lx = (HEAD.x - 0.5) * s.displayWidth * flip;
    const ly = (HEAD.y - 1) * s.displayHeight;
    const a = Phaser.Math.DegToRad(s.angle);
    return { x: s.x + lx * Math.cos(a) - ly * Math.sin(a), y: s.y + lx * Math.sin(a) + ly * Math.cos(a) };
  }

  update(dtMs: number, ctx: EnemyCtx): EnemyStep {
    const now = ctx.now;
    const step: EnemyStep = { damage: 0 };
    if (!this.alive) return step;
    if (!this.started) {
      this.started = true;
      this.stateStart = now;
    }
    // Aviso interrumpido por un disparo: devuelve el turno.
    if (this.holdsTurn && this.state !== 'crouch' && this.state !== 'leap') {
      this.holdsTurn = false;
      ctx.done(this.id);
    }
    this.phase += dtMs * 0.001 * (this.state === 'scuttle' ? 11 : this.state === 'crouch' ? 30 : 5);
    const k = Phaser.Math.Clamp((now - this.stateStart) / Math.max(1, this.stateMs), 0, 1);

    switch (this.state) {
      case 'sleeping':
        if (now >= this.wakeAt) this.wake(now);
        break;
      case 'waking': {
        const e = Phaser.Math.Easing.Sine.InOut(k);
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
        this.lane = Phaser.Math.Linear(this.from.lane, this.to.lane, e);
        this.height = Math.sin(Math.PI * Math.max(0, (k - 0.55) / 0.45)) * 0.6 + (k < 0.55 ? 0.55 : 0);
        if (k >= 1) this.startScuttle(now);
        break;
      }
      case 'approach':
        this.distance -= (this.speed * dtMs) / 1000;
        this.height = Math.max(0, Math.sin(this.phase)) * 0.5;
        if (this.distance <= L.leapFrom + 1.5) this.startScuttle(now);
        break;
      case 'scuttle': {
        // Corre de lado a lado; al terminar pide turno y se agacha.
        this.lane = Phaser.Math.Clamp(this.lane + this.dir * (dtMs / 1000) * 1.1, -0.85, 0.85);
        if (Math.abs(this.lane) >= 0.85) this.dir = this.lane > 0 ? -1 : 1;
        this.distance += ((L.leapFrom + Math.sin(now / 700) * 0.6) - this.distance) * Math.min(1, dtMs / 500);
        this.height = Math.abs(Math.sin(this.phase)) * 0.12;
        if (k >= 1 && ctx.turn(this.id)) {
          this.holdsTurn = true;
          this.go('crouch', now, L.crouchMs, { d: this.distance, lane: this.lane });
          step.windup = 'leap';
        }
        break;
      }
      case 'crouch':
        this.height = 0;
        if (k >= 1) {
          this.go('leap', now, L.leapMs, { d: 1.35, lane: Phaser.Math.Clamp(this.lane * 0.2, -0.15, 0.15) });
          step.launch = true;
        }
        break;
      case 'leap': {
        const e = Phaser.Math.Easing.Quadratic.In(k);
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
        this.lane = Phaser.Math.Linear(this.from.lane, this.to.lane, e);
        this.height = Math.sin(Math.PI * k) * 1.1;
        if (k >= 1) {
          this.leaps += 1;
          this.holdsTurn = false;
          if (ctx.covered) {
            // Se estrella contra la cobertura: aturdido en el suelo, al alcance.
            step.blocked = true;
            ctx.done(this.id, L.stunMs * 0.5);
            this.distance = 2.4;
            this.go('stunned', now, L.stunMs, { d: 2.4, lane: this.lane });
          } else {
            step.damage = this.stats.damage;
            this.markUntil = now + 800;
            ctx.done(this.id);
            this.go('recover', now, 750, { d: L.leapFrom + 1, lane: -this.lane * 2 || 0.5 });
          }
        }
        break;
      }
      case 'stunned':
        this.height = 0;
        if (k >= 1) this.go('recover', now, 750, { d: L.leapFrom + 1, lane: Phaser.Math.Clamp(-this.lane * 2, -0.7, 0.7) || 0.5 });
        break;
      case 'recover': {
        const e = Phaser.Math.Easing.Sine.Out(k);
        this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
        this.lane = Phaser.Math.Linear(this.from.lane, this.to.lane, e);
        this.height = Math.sin(Math.PI * k) * 0.7;
        if (k >= 1) this.startScuttle(now);
        break;
      }
    }
    this.layout(now);
    return step;
  }

  private startScuttle(now: number): void {
    this.go('scuttle', now, L.scuttleMinMs + Math.random() * (L.scuttleMaxMs - L.scuttleMinMs), { d: L.leapFrom, lane: this.lane });
  }

  /** Recibe un impacto. Un disparo durante el aviso lo interrumpe; dormido, lo despierta. */
  hit(damage: number, now: number, _knockback?: number): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 80;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    if (this.state === 'sleeping') this.wake(now);
    else if (this.state === 'crouch') this.startScuttle(now);
    return false;
  }

  meleeHit(now: number, damage: number, _knockback: number, _staggerMs: number): boolean {
    const died = this.hit(damage, now);
    if (!died && this.state !== 'stunned' && this.state !== 'waking') this.go('recover', now, 650, { d: L.leapFrom + 1.5, lane: this.lane });
    return died;
  }

  knifeHit(now: number): boolean {
    return this.meleeHit(now, GAME_CONFIG.weapons.knife.damage, 0, 0);
  }

  private die(): void {
    this.state = 'dying';
    this.ground.clear();
    const s = this.sprite;
    s.setTint(0x7a2a24).setTintMode(Phaser.TintModes.MULTIPLY);
    this.scene.tweens.add({ targets: s, angle: (this.lane >= 0 ? 1 : -1) * 85, y: s.y + s.displayHeight * 0.1, alpha: 0, duration: 650, ease: 'Quad.easeIn', onComplete: () => this.destroy() });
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
    let angle = 0;
    let y = p.y - this.height * p.pxPerMeter;
    const lying = this.state === 'sleeping' || (this.state === 'waking' && k < 0.55);
    if (lying) {
      // Tumbado en la cama: girado y algo hundido en el colchón.
      angle = this.state === 'sleeping' ? -88 : Phaser.Math.Linear(-88, -20, k / 0.55);
      y = p.y - 0.62 * p.pxPerMeter + s.displayWidth * 0.12;
    } else if (this.state === 'crouch') {
      // Postura agachada y temblor creciente: el aviso del salto.
      const sq = Phaser.Math.Easing.Back.Out(Math.min(1, k * 1.6));
      sy *= 1 - 0.24 * sq;
      sx *= 1 + 0.08 * sq;
      angle = Math.sin(now / 28) * (2 + 4 * k);
    } else if (this.state === 'leap') {
      sx *= 1 + 0.12 * k;
      sy *= 1 + 0.12 * k;
      angle = -8;
    } else if (this.state === 'stunned') {
      angle = this.dir * 78;
      y = p.y;
    } else {
      angle = Math.sin(this.phase) * 4;
    }
    s.setScale(sx, sy).setAngle(angle).setPosition(p.x, y).setFlipX(this.dir < 0 && this.state === 'scuttle');
    s.setDepth(this.state === 'leap' ? 1300 : 1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);
    if (now < this.flashUntil) s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    else {
      let c = this.state === 'sleeping' ? 0x9aa2a8 : 0xe2e6dc;
      if (now < this.markUntil) c = 0xff6a5a;
      else if (this.state === 'crouch' || this.state === 'leap') {
        const pulse = 0.5 + 0.5 * Math.sin(now / 45);
        c = Phaser.Display.Color.GetColor(255, Math.round(140 + 80 * (1 - pulse)), Math.round(120 + 80 * (1 - pulse)));
      } else if (this.state === 'stunned') c = 0xc8d0ff;
      s.setTint(c).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    const g = this.ground;
    g.clear();
    const shadowW = h * 0.45;
    if (!lying) {
      g.fillStyle(0x000000, 0.45).fillEllipse(p.x, p.y, shadowW, shadowW * 0.22);
    }
    if (this.state === 'crouch') {
      // Anillo rojo que se llena y flecha hacia el jugador: «va a saltar».
      const r = Phaser.Math.Clamp(h * 0.06, 20, 38);
      const cx = s.x;
      const cy = Math.max(r * 2.2, y - s.displayHeight - r * 1.4);
      const pulse = 0.6 + 0.4 * Math.sin(now / 50);
      g.lineStyle(Math.max(4, r * 0.24), 0x1a0606, 0.75).strokeCircle(cx, cy, r);
      g.lineStyle(Math.max(4, r * 0.24), 0xff4b3e, pulse);
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
      g.strokePath();
      g.lineStyle(Math.max(3, r * 0.18), 0xff4b3e, pulse);
      g.lineBetween(cx, cy - r * 0.5, cx, cy + r * 0.35);
      g.lineBetween(cx - r * 0.35, cy + r * 0.05, cx, cy + r * 0.4);
      g.lineBetween(cx + r * 0.35, cy + r * 0.05, cx, cy + r * 0.4);
      g.lineStyle(Math.max(3, h * 0.01), 0xff4b3e, 0.5 * pulse).strokeEllipse(p.x, p.y, shadowW * 1.4, shadowW * 0.34);
    } else if (this.state === 'stunned') {
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      g.lineStyle(4, 0xa8b8ff, 0.5 + 0.4 * pulse).strokeEllipse(p.x, p.y - h * 0.2, s.displayWidth * 1.1, h * 0.5);
    }
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.ground.destroy();
  }
}
