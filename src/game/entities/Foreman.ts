import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import { FOREMAN_FRAMES } from '../data/fase1/foremanFrames';
import type { FrameBox } from '../data/comun/enemyFrames';
import type { EnemyCtx, EnemyStep } from './types';
import { Infected } from './Infected';
import { foremanNext, type ForemanPhase } from '../systems/foreman';

const F = GAME_CONFIG.foreman;
const FR = FOREMAN_FRAMES.foreman;
type Pose = keyof typeof FR.poses;
const BODY_METERS = 1.74;
/** Herramientas que lanza, por turno. */
export const FOREMAN_TOOLS = ['wrench', 'hammer', 'socket'] as const;
export type ForemanTool = (typeof FOREMAN_TOOLS)[number];

/** Pose de cada fase del ciclo. */
const POSE_OF: Record<ForemanPhase, Pose> = {
  intro: 'alert',
  hidden: 'crouch',
  peek: 'peek',
  rise: 'rise',
  prep: 'prep',
  release: 'release',
  follow: 'follow',
  crouch: 'crouch',
};

export interface ForemanStep extends EnemyStep {
  /** Pide un empleado por un pasillo lateral (la escena limita cuántos hay a la vez). */
  summon?: boolean;
  /** Herramienta que suelta (con `release`). */
  tool?: ForemanTool;
  /** Se ha agachado tras el cajón (sonido). */
  duck?: boolean;
}

/**
 * Jefe del almacén (0.10): «El Encargado», almacenero mayor con chaleco naranja.
 * Se parapeta tras su cajón a media distancia (a un lado, el centro queda despejado) y
 * encadena: asomarse → incorporarse → preparar el gesto (aviso) → soltar (la herramienta
 * sale una sola vez, en ese instante) → completar el gesto → agacharse. Solo recibe daño
 * a la vista; oculto, el cajón (dibujado delante) lo tapa y salen empleados por los
 * pasillos. Todo por tiempo (ms del juego), sin temporizadores propios: al reiniciar
 * no queda nada pendiente.
 */
export class Foreman {
  readonly id = 400000;
  readonly kind = 'foreman' as const;
  readonly stats: InfectedStats = GAME_CONFIG.infected.foreman;
  readonly maxHp: number = GAME_CONFIG.infected.foreman.hp;
  readonly elite = false;
  readonly sprite: Phaser.GameObjects.Image;
  private readonly ghost: Phaser.GameObjects.Image;
  readonly crate: Phaser.GameObjects.Image;
  private readonly ground: Phaser.GameObjects.Graphics;
  /** Aviso de lanzamiento (por encima del cajón). */
  private readonly marker: Phaser.GameObjects.Graphics;
  hp: number = GAME_CONFIG.infected.foreman.hp;
  distance: number;
  lane: number;
  phase: ForemanPhase = 'intro';
  state: 'active' | 'dying' | 'dead' = 'active';
  private phaseAt: number | null = null;
  private phaseMs: number = F.introMs;
  private pose: Pose = 'alert';
  private poseAt = 0;
  private hitUntil = 0;
  private flashUntil = 0;
  private peekK = 0;
  /** Lanzamientos hechos (alterna herramientas) y ciclos completos. */
  throws = 0;
  cycles = 0;
  markUntil = 0;
  /** 0.14 · distraído por Rex hasta este momento (su ciclo se congela). */
  private distractUntil = 0;

  constructor(private scene: Phaser.Scene, distance: number = F.distance, lane: number = F.lane) {
    this.distance = distance;
    this.lane = lane;
    this.ground = scene.add.graphics();
    this.marker = scene.add.graphics().setDepth(1460);
    this.ghost = scene.add.image(0, 0, 'v10-foreman-alert').setOrigin(0.5, 1).setAlpha(0);
    this.sprite = scene.add.image(0, 0, 'v10-foreman-alert').setOrigin(FR.poses.alert.foot, 1);
    this.crate = scene.add.image(0, 0, 'v10-foreman-crate').setOrigin(0.5, 0.97);
    this.layout(0);
  }

  get alive(): boolean {
    return this.state === 'active';
  }

  get enraged(): boolean {
    return this.hp <= this.maxHp * F.enrageAt;
  }

  /** Preparando el gesto: momento de cubrirse (o de castigarle). */
  get windingUp(): boolean {
    return this.phase === 'prep';
  }

  /** A la vista: se le puede dañar. Oculto tras el cajón (o agachándose del todo), no. */
  get exposed(): boolean {
    return this.alive && this.phase !== 'hidden';
  }

  get inKnifeRange(): boolean {
    return false;
  }

  meleePrep(_now: number): number | null {
    return null;
  }

  /** Progreso 0..1 del aviso de lanzamiento, o null. */
  prepProgress(now: number): number | null {
    if (this.phase !== 'prep' || this.phaseAt === null) return null;
    return Phaser.Math.Clamp((now - this.phaseAt) / this.phaseMs, 0, 1);
  }

  /** Cajas de impacto: solo lo que asoma por encima del cajón (o a su lado al asomarse). */
  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h;
    const f = FR.poses[this.pose];
    const fb = (b: FrameBox): Box => ({ x: left + b[0] * w, y: top + b[1] * h, w: b[2] * w, h: b[3] * h });
    const none: Box = { x: -9999, y: -9999, w: 0, h: 0 };
    if (!this.exposed) return { id: this.id, distance: this.distance, alive: this.alive, body: none, head: none };
    const body = fb(f.body);
    const head = fb(f.head);
    // Lo que queda detrás del cajón no recibe (el cajón está delante).
    const c = this.crate;
    const cTop = c.y - c.displayHeight * c.originY;
    const cL = c.x - c.displayWidth / 2;
    const cR = c.x + c.displayWidth / 2;
    const clip = (b: Box): Box => {
      const overlapX = Math.min(b.x + b.w, cR) - Math.max(b.x, cL);
      if (overlapX < b.w * 0.6) return b;
      const bottom = Math.min(b.y + b.h, cTop);
      return bottom <= b.y ? none : { ...b, h: bottom - b.y };
    };
    return { id: this.id, distance: this.distance, alive: this.alive, body: clip(body), head: clip(head) };
  }

  /** Daño: el cuerpo normal, la cabeza algo menos que un infectado (mucha vida). */
  adjustDamage(damage: number, _head: boolean): number {
    return damage;
  }

  update(dtMs: number, ctx: EnemyCtx): ForemanStep {
    const now = ctx.now;
    const step: ForemanStep = { damage: 0 };
    if (!this.alive) return step;
    if (this.phaseAt === null) this.phaseAt = now;
    if (now < this.distractUntil) {
      this.phaseAt += dtMs;
      this.layout(now);
      return step;
    }
    if (now - this.phaseAt >= this.phaseMs) {
      const next = foremanNext(this.phase);
      this.enter(next, now);
      if (next === 'prep') step.windup = 'rock';
      if (next === 'release') {
        // La herramienta sale una sola vez, al entrar en la pose de suelta.
        const tool = FOREMAN_TOOLS[this.throws % FOREMAN_TOOLS.length];
        this.throws += 1;
        const hand = this.handPoint();
        step.release = { x: hand.x, y: hand.y, distance: this.distance - 0.3, lane: this.lane, kind: 'rock' };
        step.tool = tool;
      }
      if (next === 'hidden') {
        this.cycles += 1;
        step.summon = true;
        step.duck = true;
      }
    }
    this.layout(now);
    return step;
  }

  private enter(phase: ForemanPhase, now: number): void {
    this.phase = phase;
    this.phaseAt = now;
    const rage = this.enraged;
    switch (phase) {
      case 'hidden':
        this.phaseMs = Phaser.Math.Between(F.hiddenMinMs, F.hiddenMaxMs) * (rage ? 0.8 : 1);
        break;
      case 'peek':
        this.phaseMs = F.peekMs;
        break;
      case 'rise':
        this.phaseMs = F.riseMs;
        break;
      case 'prep':
        this.phaseMs = rage ? F.prepEnragedMs : F.prepMs;
        break;
      case 'release':
        this.phaseMs = F.releaseMs;
        break;
      case 'follow':
        this.phaseMs = F.followMs;
        break;
      case 'crouch':
        this.phaseMs = F.crouchMs;
        break;
      default:
        this.phaseMs = F.introMs;
    }
  }

  /** Mano que sujeta la herramienta (pose «preparar»), en el lienzo. */
  private handPoint(): { x: number; y: number } {
    const s = this.sprite;
    const left = s.x - s.displayWidth * s.originX;
    const top = s.y - s.displayHeight;
    return { x: left + 0.3 * s.displayWidth, y: top + 0.12 * s.displayHeight };
  }

  hit(damage: number, now: number, _knockback?: number): boolean {
    if (!this.exposed) return false;
    this.hp -= damage;
    this.flashUntil = now + 70;
    this.markUntil = now + 300;
    // Pose de impacto cuando no rompe la lectura del aviso ni la suelta.
    if (this.phase !== 'prep' && this.phase !== 'release') this.hitUntil = now + F.hitMs;
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    this.layout(now);
    return false;
  }

  /** 0.14 · Rex lo distrae (retrasa el siguiente lanzamiento); nunca lo hiere. */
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

  get feet(): { x: number; y: number; distance: number } {
    return { x: this.sprite.x, y: this.sprite.y, distance: this.distance };
  }

  /** Derrota: impacto, de rodillas y fundido. El cajón se queda. */
  private die(): void {
    this.state = 'dying';
    this.marker.clear();
    const now = this.scene.time.now;
    this.setPose('hit', now);
    this.layoutPose(now);
    this.scene.time.delayedCall(260, () => {
      if (this.state !== 'dying') return;
      this.peekK = 0.6;
      this.setPose('kneel', this.scene.time.now);
      this.sprite.setTint(0x9a8478).setTintMode(Phaser.TintModes.MULTIPLY);
      this.layoutPose(this.scene.time.now);
    });
    this.scene.time.delayedCall(2600, () => {
      if (this.state !== 'dying') return;
      this.scene.tweens.add({ targets: [this.sprite, this.ground, this.crate], alpha: 0, duration: 700, onComplete: () => this.destroy() });
    });
  }

  private setPose(pose: Pose, now: number): void {
    if (pose === this.pose) return;
    this.ghost.setTexture(`v10-foreman-${this.pose}`).setData('from', now).setData('pose', this.pose);
    this.pose = pose;
    this.poseAt = now;
    this.sprite.setTexture(`v10-foreman-${pose}`).setOrigin(FR.poses[pose].foot, 1);
  }

  private currentPose(now: number): Pose {
    if (now < this.hitUntil) return 'hit';
    return POSE_OF[this.phase];
  }

  private layout(now: number): void {
    if (this.state !== 'active') return;
    this.setPose(this.currentPose(now), now);
    // Al asomarse (y mientras está de pie) se aparta del cajón hacia el centro.
    const out = this.phase === 'peek' || this.phase === 'rise' || this.phase === 'prep' || this.phase === 'release' || this.phase === 'follow' || this.phase === 'intro';
    const target = out ? 1 : 0;
    this.peekK += (target - this.peekK) * 0.25;
    this.layoutPose(now);
  }

  private layoutPose(now: number): void {
    const toCenter = this.lane >= 0 ? -1 : 1;
    const half = GAME_CONFIG.view.laneHalfWidth;
    const lateral = this.lane + (toCenter * F.peekOffsetM * this.peekK) / half;
    const p = project(this.distance, lateral);
    const pc = project(this.distance - 0.35, this.lane);
    const upright = (1 - FR.poses.alert.head[1]) * FR.h;
    const scale = (BODY_METERS * this.stats.height * p.pxPerMeter) / upright;
    const s = this.sprite;
    s.setScale(scale).setPosition(p.x, p.y).setAngle(0);
    s.setDepth(1000 - this.distance * 10);
    // Cajón delante del jefe (siempre: tapa piernas de pie y todo el cuerpo agachado).
    const c = this.crate;
    c.setDisplaySize(F.crateW * pc.pxPerMeter, F.crateH * pc.pxPerMeter);
    c.setPosition(pc.x, pc.y).setDepth(s.depth + 1);
    // Fundido cruzado corto entre poses.
    const from = (this.ghost.getData('from') as number | undefined) ?? -Infinity;
    const k = (now - from) / 110;
    const gp = this.ghost.getData('pose') as Pose | undefined;
    this.ghost
      .setVisible(k < 1 && this.state === 'active')
      .setAlpha(Math.max(0, 1 - k) * 0.8)
      .setOrigin(gp ? FR.poses[gp].foot : 0.5, 1)
      .setScale(scale)
      .setPosition(s.x, s.y)
      .setDepth(s.depth + 0.1);
    this.decorate(now, p, BODY_METERS * this.stats.height * p.pxPerMeter);
  }

  /** Niebla, destellos, aviso de lanzamiento y sombra. */
  private decorate(now: number, p: { x: number; y: number }, h: number): void {
    const s = this.sprite;
    const far = Phaser.Math.Clamp((this.distance - 4) / (Infected.fogFar - 4), 0, 1) * 0.6;
    const prep = this.prepProgress(now);
    if (now < this.flashUntil) {
      s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    } else if (this.state === 'active') {
      let r = 238, g = 232, b = 226;
      if (prep !== null) {
        const k = 0.5 + 0.5 * Math.sin(now / 70);
        r = Phaser.Math.Linear(r, 255, 0.55 * k);
        g = Phaser.Math.Linear(g, 190, 0.45 * k);
        b = Phaser.Math.Linear(b, 90, 0.6 * k);
      }
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(r, g, b), Infected.fog, 100, far * 100);
      s.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    const cf = Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(236, 230, 222), Infected.fog, 100, far * 100);
    this.crate.setTint(Phaser.Display.Color.GetColor(cf.r, cf.g, cf.b));
    const gr = this.ground;
    gr.clear();
    this.marker.clear();
    gr.setDepth(s.depth - 0.5);
    const cw = this.crate.displayWidth;
    gr.fillStyle(0x000000, 0.45).fillEllipse(this.crate.x, this.crate.y, cw * 1.15, cw * 0.2);
    gr.fillStyle(0x000000, 0.35).fillEllipse(p.x, p.y, h * 0.42, h * 0.09);
    if (prep !== null) {
      // Indicador sobre la cabeza que se llena: al cerrarse, la herramienta sale.
      const pulse = 0.6 + 0.4 * Math.sin(now / 60);
      const r = Math.max(20, h * 0.08);
      const cx = s.x;
      const cy = Math.max(r * 2.2, s.y - s.displayHeight - r * 1.6);
      const mk = this.marker;
      mk.lineStyle(Math.max(4, r * 0.22), 0x0d0a04, 0.75).strokeCircle(cx, cy, r);
      mk.lineStyle(Math.max(4, r * 0.22), 0xf2a33a, pulse);
      mk.beginPath();
      mk.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prep, false);
      mk.strokePath();
      mk.fillStyle(0xf2a33a, pulse);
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
    this.crate.destroy();
  }
}
