import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import type { EnemyCtx, EnemyStep } from './types';

const C = GAME_CONFIG.crow;
/** Caja de impacto normalizada sobre el sprite (alas alzadas) y holgura extra en móvil (px del lienzo). */
const BODY: Box = { x: 0.06, y: 0.04, w: 0.9, h: 0.86 };
const HEAD: Box = { x: 0.62, y: 0.38, w: 0.28, h: 0.16 };
const EXTRA_SLOP = 14;
/** Envergadura real aproximada (m) usada para el tamaño en pantalla. */
const SIZE_M = 1.15;

export type CrowState = 'entering' | 'circling' | 'announcing' | 'diving' | 'retreating' | 'dying' | 'dead';

let nextId = 100000;

/**
 * Cuervo contaminado: entra por un lateral, vuela en círculos por encima de los
 * infectados de suelo y, cuando la escena le da turno (uno cada vez dentro de
 * la bandada), grazna (aviso) y se lanza en picado hacia el jugador.
 * Un disparo durante el aviso o el picado lo aparta; el cuchillo lo corta de
 * cerca y la cobertura hace que se estrelle contra el muro sin dañar.
 */
export class Crow {
  readonly id = nextId++;
  readonly kind = 'crow' as const;
  readonly stats: InfectedStats = GAME_CONFIG.infected.crow;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly ring: Phaser.GameObjects.Graphics;
  hp: number;
  distance: number;
  lane: number;
  height: number = C.height;
  state: CrowState = 'entering';
  private t0 = 0;
  private phase = Math.random() * Math.PI * 2;
  private from = { d: 0, lane: 0, h: 0 };
  private to = { d: 0, lane: 0, h: 0 };
  private stateStart = 0;
  private stateMs = 0;
  private circleUntil = 0;
  private homeLane: number;
  private homeD: number;
  private flashUntil = 0;
  private dir = 1;
  private started = false;
  private holdsTurn = false;
  markUntil = 0;

  constructor(private scene: Phaser.Scene, readonly side: -1 | 1, speedMultiplier = 1, texture?: string) {
    this.hp = this.stats.hp;
    this.homeLane = -side * (0.15 + Math.random() * 0.4);
    this.homeD = 10 + Math.random() * 4;
    this.distance = this.homeD + 2;
    this.lane = side * 2.2;
    this.stateMs = 1500 / speedMultiplier;
    this.from = { d: this.distance, lane: this.lane, h: C.height + 0.6 };
    this.to = { d: this.homeD, lane: this.homeLane, h: C.height };
    // 0.16 · el búnker usa murciélagos de conducto: misma IA de ave, otra figura.
    this.sprite = scene.add.image(0, 0, texture && scene.textures.exists(texture) ? texture : 'infected-crow').setOrigin(0.5, 0.5);
    this.shadow = scene.add.ellipse(0, 0, 10, 4, 0x000000, 0.3);
    this.ring = scene.add.graphics();
    this.layout(0);
  }

  get alive(): boolean {
    return this.state !== 'dying' && this.state !== 'dead';
  }

  /** Los cuervos no lanzan objetos. */
  get windingUp(): boolean {
    return false;
  }

  /** Avisando o en picado: ocupa el turno de la bandada. */
  get attacking(): boolean {
    return this.state === 'announcing' || this.state === 'diving';
  }

  get inKnifeRange(): boolean {
    return this.alive && this.distance <= GAME_CONFIG.weapons.knife.range;
  }

  /** Progreso del ataque: 0..0.5 durante el aviso y 0.5..1 durante el picado. */
  meleePrep(now: number): number | null {
    if (!this.attacking) return null;
    const k = Phaser.Math.Clamp((now - this.stateStart) / this.stateMs, 0, 1);
    return this.state === 'announcing' ? k * 0.5 : 0.5 + k * 0.5;
  }

  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w / 2;
    const top = s.y - h / 2;
    const flip = s.flipX;
    const box = (b: Box, slop: number): Box => ({
      x: left + (flip ? 1 - b.x - b.w : b.x) * w - slop,
      y: top + b.y * h - slop,
      w: b.w * w + slop * 2,
      h: b.h * h + slop * 2,
    });
    return { id: this.id, distance: this.distance, alive: this.alive, body: box(BODY, EXTRA_SLOP), head: box(HEAD, 0) };
  }

  private go(state: CrowState, now: number, ms: number, to: { d: number; lane: number; h: number }): void {
    this.state = state;
    this.stateStart = now;
    this.stateMs = ms;
    this.from = { d: this.distance, lane: this.lane, h: this.height };
    this.to = to;
  }

  update(dtMs: number, ctx: EnemyCtx): EnemyStep & { announce?: boolean; dive?: boolean } {
    const now = ctx.now;
    const step: EnemyStep & { announce?: boolean; dive?: boolean } = { damage: 0 };
    if (!this.alive) return step;
    if (!this.started) {
      this.started = true;
      this.stateStart = now;
      this.t0 = now;
    }
    // Picado cortado por un disparo: devuelve el turno.
    if (this.holdsTurn && !this.attacking) {
      this.holdsTurn = false;
      ctx.done(this.id);
    }
    const flapRate = this.state === 'announcing' ? 28 : this.state === 'diving' ? 6 : 14;
    this.phase += dtMs * 0.001 * flapRate;
    const k = Phaser.Math.Clamp((now - this.stateStart) / this.stateMs, 0, 1);

    if (this.state === 'entering' || this.state === 'retreating') {
      const e = Phaser.Math.Easing.Sine.InOut(k);
      this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
      this.lane = Phaser.Math.Linear(this.from.lane, this.to.lane, e);
      this.height = Phaser.Math.Linear(this.from.h, this.to.h, e) + Math.sin(Math.PI * e) * 0.5;
      if (k >= 1) {
        this.state = 'circling';
        this.circleUntil = now + C.circleMinMs + Math.random() * (C.circleMaxMs - C.circleMinMs);
      }
    } else if (this.state === 'circling') {
      const t = (now - this.t0) / 1000;
      this.lane += ((this.homeLane + Math.sin(t * 0.9 + this.phase * 0.01) * 0.35) - this.lane) * Math.min(1, dtMs / 400);
      this.distance += ((this.homeD + Math.sin(t * 0.6) * 1.2) - this.distance) * Math.min(1, dtMs / 500);
      this.height = C.height + Math.sin(t * 2.2) * 0.25;
      if (now >= this.circleUntil && ctx.turn(this.id)) {
        this.holdsTurn = true;
        this.go('announcing', now, C.announceMs, { d: this.distance, lane: this.lane, h: this.height + 0.35 });
        step.announce = true;
      }
    } else if (this.state === 'announcing') {
      // Se eleva un poco y bate las alas con fuerza: el aviso.
      this.height = Phaser.Math.Linear(this.from.h, this.to.h, Phaser.Math.Easing.Quadratic.Out(k));
      if (k >= 1) {
        this.go('diving', now, C.diveMs, { d: 1.5, lane: Phaser.Math.Clamp(this.lane * 0.25, -0.2, 0.2), h: 1.5 });
        step.dive = true;
      }
    } else if (this.state === 'diving') {
      const e = Phaser.Math.Easing.Quadratic.In(k);
      this.distance = Phaser.Math.Linear(this.from.d, this.to.d, e);
      this.lane = Phaser.Math.Linear(this.from.lane, this.to.lane, e);
      this.height = Phaser.Math.Linear(this.from.h, this.to.h, e);
      if (k >= 1) {
        if (ctx.covered) step.blocked = true;
        else if (ctx.canStrike) {
          step.damage = this.stats.damage;
          this.markUntil = now + 600;
        }
        this.holdsTurn = false;
        ctx.done(this.id);
        this.retreat(now);
      }
    }
    this.dir = Math.sign(this.to.lane - this.from.lane) || this.dir;
    this.layout(now);
    return step;
  }

  private retreat(now: number): void {
    this.homeLane = Phaser.Math.Clamp(-this.homeLane + (Math.random() - 0.5) * 0.4, -0.7, 0.7);
    this.homeD = 10 + Math.random() * 4;
    this.go('retreating', now, 1100, { d: this.homeD, lane: this.homeLane, h: C.height });
  }

  /** Recibe un impacto. Un golpe durante el aviso o el picado lo aparta. */
  hit(damage: number, now: number, _knockback?: number): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 80;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    if (this.attacking) this.retreat(now);
    return false;
  }

  knifeHit(now: number): boolean {
    return this.hit(GAME_CONFIG.weapons.knife.damage, now);
  }

  meleeHit(now: number, damage: number, _knockback: number, _staggerMs: number): boolean {
    return this.hit(damage, now);
  }

  private die(): void {
    this.state = 'dying';
    this.ring.clear();
    this.shadow.setVisible(false);
    const s = this.sprite;
    s.setTint(0x7a2a24).setTintMode(Phaser.TintModes.MULTIPLY);
    this.scene.tweens.add({
      targets: s,
      angle: this.dir * 160,
      y: s.y + 260,
      scaleX: s.scaleX * 0.8,
      scaleY: s.scaleY * 0.8,
      alpha: 0,
      duration: 700,
      ease: 'Quad.easeIn',
      onComplete: () => this.destroy(),
    });
  }

  private layout(now: number): void {
    if (!this.alive) return;
    const p = project(this.distance, this.lane);
    const s = this.sprite;
    const size = SIZE_M * p.pxPerMeter;
    // Por la mayor de alto y ancho (el murciélago es apaisado; el cuervo no cambia).
    const scale = size / Math.max(s.height, s.width * 0.89);
    const flap = 0.74 + Math.abs(Math.sin(this.phase)) * 0.26;
    s.setScale(scale, scale * flap);
    s.setFlipX(this.dir < 0);
    // Nunca dentro de la franja del HUD (barra del jefe): siempre visible y pulsable.
    const y = Math.max(p.y - this.height * p.pxPerMeter, GAME_CONFIG.hud.reserveTop + s.displayHeight * 0.55);
    s.setPosition(p.x, y);
    const prep = this.meleePrep(now);
    s.setAngle(this.state === 'diving' ? this.dir * 8 : Math.sin(this.phase * 0.3) * 6);
    // Siempre por encima de los infectados de suelo y por debajo de la lluvia.
    s.setDepth(1200 + (20 - this.distance) * 5);
    const far = Phaser.Math.Clamp((this.distance - 4) / 12, 0, 1);
    s.setAlpha(1 - far * 0.25);
    if (now < this.flashUntil) s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    else if (prep !== null) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 45);
      s.setTint(Phaser.Display.Color.GetColor(255, Math.round(150 + 60 * (1 - pulse)), Math.round(140 + 60 * (1 - pulse)))).setTintMode(Phaser.TintModes.MULTIPLY);
    } else s.setTint(0xd8dde6).setTintMode(Phaser.TintModes.MULTIPLY);

    this.shadow.setPosition(p.x, p.y).setSize(size * 0.5, size * 0.1).setDepth(1000 - this.distance * 10 - 1).setAlpha(0.25 * (1 - far));

    // Aviso: anillo que se llena (rojo) sobre el cuervo; durante el picado, contorno de peligro.
    const g = this.ring;
    g.clear().setDepth(s.depth + 1);
    if (this.state === 'announcing' && prep !== null) {
      const r = Phaser.Math.Clamp(size * 0.32, 18, 40);
      const cy = Math.max(GAME_CONFIG.hud.reserveTop + r * 1.2, y - s.displayHeight * 0.55 - r * 0.8);
      const pulse = 0.6 + 0.4 * Math.sin(now / 50);
      g.lineStyle(Math.max(4, r * 0.24), 0x1a0606, 0.75).strokeCircle(p.x, cy, r);
      g.lineStyle(Math.max(4, r * 0.24), 0xff4b3e, pulse);
      g.beginPath();
      g.arc(p.x, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (prep * 2), false);
      g.strokePath();
      // «v» de picado dentro del anillo.
      g.lineStyle(Math.max(3, r * 0.16), 0xff4b3e, pulse);
      g.lineBetween(p.x - r * 0.42, cy - r * 0.25, p.x, cy + r * 0.3);
      g.lineBetween(p.x + r * 0.42, cy - r * 0.25, p.x, cy + r * 0.3);
    } else if (this.state === 'diving') {
      const pulse = 0.5 + 0.5 * Math.sin(now / 40);
      g.lineStyle(Math.max(3, size * 0.02), 0xff4b3e, 0.5 + 0.4 * pulse).strokeEllipse(p.x, y, s.displayWidth * 1.05, s.displayHeight * 1.05);
    }
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.shadow.destroy();
    this.ring.destroy();
  }
}
