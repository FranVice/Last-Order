import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind, type InfectedStats } from '../config';
import { appearAlpha } from '../systems/appear';
import { keepHeadInView, project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';
import type { EnemyCtx, EnemyStep } from './types';
import { ANIMS, poseKey, walkPose, type AnimDef, type AnimKind } from '../data/animations';
import { ENEMY_FRAMES as V08_FRAMES, type FrameBox } from '../data/enemyFrames';
import { FOREMAN_FRAMES } from '../data/foremanFrames';
import { FOREST_FRAMES } from '../data/forestFrames';
import { createMissPlan, nextShotMisses, type MissPlan } from '../systems/forest';

/** Poses de la 0.8, empleados del almacén (0.10) y bosque (0.11). */
const ENEMY_FRAMES = { ...V08_FRAMES, worker: FOREMAN_FRAMES.worker, clerk: FOREMAN_FRAMES.clerk, wolf: FOREST_FRAMES.wolf, hunter: FOREST_FRAMES.hunter };

export type { EnemyStep as InfectedStep } from './types';

type GroundKind = 'walker' | 'runner' | 'brute' | 'thrower' | 'elder' | 'spitter' | 'worker' | 'clerk' | 'wolf' | 'hunter';

/** Cajas de impacto normalizadas sobre cada sprite (0..1 desde la esquina superior izquierda). */
const HITBOXES: Record<'walker' | 'runner' | 'brute' | 'elder' | 'spitter', { body: Box; head: Box }> = {
  // Medidas sobre la silueta recortada de las láminas (tools/make_*.py).
  elder: { body: { x: 0.1, y: 0.1, w: 0.8, h: 0.9 }, head: { x: 0.52, y: 0.0, w: 0.32, h: 0.13 } },
  walker: { body: { x: 0.12, y: 0.13, w: 0.78, h: 0.87 }, head: { x: 0.46, y: 0.0, w: 0.33, h: 0.15 } },
  runner: { body: { x: 0.08, y: 0.14, w: 0.82, h: 0.86 }, head: { x: 0.6, y: 0.0, w: 0.27, h: 0.17 } },
  spitter: { body: { x: 0.08, y: 0.14, w: 0.82, h: 0.86 }, head: { x: 0.6, y: 0.0, w: 0.27, h: 0.17 } },
  brute: { body: { x: 0.12, y: 0.12, w: 0.8, h: 0.88 }, head: { x: 0.66, y: 0.0, w: 0.32, h: 0.15 } },
};

/**
 * Aspecto de cada tipo. El lanzador reutiliza la figura del caminante en espejo,
 * con un tono frío y un objeto en la mano: se distingue por silueta y por lo que hace.
 */
const LOOK: Record<GroundKind, { texture: string; box: keyof typeof HITBOXES; flip: boolean; color: [number, number, number] }> = {
  elder: { texture: 'infected-elder', box: 'elder', flip: false, color: [236, 226, 214] },
  spitter: { texture: 'infected-spitter', box: 'spitter', flip: true, color: [226, 236, 214] },
  walker: { texture: 'infected-walker', box: 'walker', flip: false, color: [232, 228, 222] },
  runner: { texture: 'infected-runner', box: 'runner', flip: false, color: [232, 228, 222] },
  brute: { texture: 'infected-brute', box: 'brute', flip: false, color: [232, 228, 222] },
  thrower: { texture: 'infected-walker', box: 'walker', flip: true, color: [178, 196, 204] },
  worker: { texture: 'infected-walker', box: 'walker', flip: false, color: [232, 228, 222] },
  clerk: { texture: 'infected-walker', box: 'walker', flip: false, color: [232, 228, 222] },
  wolf: { texture: 'infected-runner', box: 'runner', flip: false, color: [232, 228, 222] },
  hunter: { texture: 'infected-walker', box: 'walker', flip: false, color: [232, 228, 222] },
};

/** Altura real aproximada de una persona (m). */
const BODY_METERS = 1.74;
const P = GAME_CONFIG.projectile;
const SP = GAME_CONFIG.spitter;
const EL = GAME_CONFIG.elder;
const HU = GAME_CONFIG.hunter;
const WO = GAME_CONFIG.wolf;
/** Boca del cañón en la pose «disparo» del cazador (normalizado sobre el lienzo). */
const MUZZLE = { x: 0.95, y: 0.13 };

export type InfectedState = 'walking' | 'attacking' | 'holding' | 'dying' | 'dead';

/** Punto de la mano con el objeto en la pose «preparar» del lanzador (normalizado sobre el lienzo). */
const THROW_HAND = { x: 0.14, y: 0.06 };
/** Aturdimiento del Coloso jefe cuando su golpe se estrella contra la cobertura (ms). */
export const COLOSSUS_STUN_MS = 1500;
/** Luz base de las figuras animadas (se funden con la niebla de cada punto). */
const ANIM_TINT: [number, number, number] = [238, 234, 230];

let nextId = 1;

export class Infected {
  /** Color de la niebla en la que se funden de lejos (la escena lo cambia por escena). */
  static fog = Phaser.Display.Color.ValueToColor(0x6f7880);
  /** Distancia a la que la niebla es total (la escena la ajusta: en interiores es corta). */
  static fogFar: number = GAME_CONFIG.spawn.farDistance;
  readonly id = nextId++;
  readonly kind: GroundKind;
  readonly stats: InfectedStats;
  /** Jefe final (Coloso): más vida, más grande, barra de jefe. */
  readonly elite: boolean;
  /** Vida inicial (para la barra y el daño cuerpo a cuerpo). */
  readonly maxHp: number;
  /** Media anchura del cuerpo (m) para rodear el objeto de cobertura. */
  readonly bodyHalf: number;
  readonly sprite: Phaser.GameObjects.Image;
  /** Animación por poses (0.8): `null` = figura fija de la 0.7 (respaldo). */
  private readonly anim: AnimDef | null = null;
  /** Pose anterior que se funde al cambiar (suaviza sin deformar). */
  private readonly ghost: Phaser.GameObjects.Image | null = null;
  private pose = '';
  private poseAt = 0;
  private walkT = Math.random() * 1000;
  private hitUntil = 0;
  private strikeUntil = 0;
  private pickupUntil = 0;
  private recoil = 0;
  private dieAt = 0;
  private readonly ground: Phaser.GameObjects.Graphics;
  private readonly rock: Phaser.GameObjects.Image | null = null;
  hp: number;
  distance: number;
  lane: number;
  state: InfectedState = 'walking';
  private speed: number;
  private phase = Math.random() * Math.PI * 2;
  private staggerUntil = 0;
  /** Embestida: preparación (con su inicio) o recuperación hasta un instante. */
  private meleePhase: 'prep' | 'recover' = 'prep';
  private prepStart = 0;
  private recoverUntil = 0;
  private flashUntil = 0;
  private lunge = 0;
  private holdDistance: number;
  private windupStart: number | null = null;
  private windupKind: 'rock' | 'spit' | 'lob' | 'shot' = 'rock';
  /** Cazador: cuenta de disparos y fallo deliberado por bloque (por instancia). */
  readonly missPlan: MissPlan | null = null;
  private windupMs: number = P.windupMs;
  private holdsTurn = false;
  private nextThrowAt = 0;
  private handEmptyUntil = 0;
  /** Infectado mayor: retrocede tras un impacto (o tras golpear) hasta este instante. */
  private retreatUntil = 0;
  private attacks = 0;
  /** Golpes del Coloso jefe detenidos con la cobertura. */
  blocks = 0;
  /** Manada a la que pertenece (lobos), 0 si va solo. */
  pack = 0;
  /** 0.11.1 · furia del coloso: calma → aviso (ruge) → rápido. */
  rage: 'calm' | 'tell' | 'fast' = 'calm';
  private rageUntil = 0;
  /** Momento de la aparición (para el fundido de entrada). */
  private bornAt: number | null = null;
  /** Aturdido tras estrellarse contra la cobertura hasta este instante. */
  stunUntil = 0;
  /** Último golpe recibido (para el resaltado de quién golpea). */
  markUntil = 0;

  constructor(
    private scene: Phaser.Scene,
    kind: InfectedKind,
    lane: number,
    speedMultiplier: number,
    spawnDistance: number = GAME_CONFIG.spawn.farDistance,
    elite = false,
  ) {
    this.kind = (kind in LOOK ? kind : 'walker') as GroundKind;
    const base = GAME_CONFIG.infected[this.kind];
    const E = GAME_CONFIG.colossus;
    this.elite = elite;
    this.stats = elite ? { ...base, hp: base.hp * E.hpMult, height: base.height * E.sizeMult, damage: Math.round(base.damage * E.damageMult) } : base;
    this.maxHp = this.stats.hp;
    this.hp = this.stats.hp;
    this.bodyHalf = (this.kind === 'brute' ? 0.55 : this.kind === 'wolf' ? 0.35 : 0.4) * (elite ? E.sizeMult : 1);
    if (this.kind === 'hunter') this.missPlan = createMissPlan(HU.block);
    this.lane = lane;
    this.distance = spawnDistance;
    this.speed = this.stats.speed * speedMultiplier * (0.9 + Math.random() * 0.2);
    // Se planta a media distancia, siempre por delante de donde aparece.
    this.holdDistance = this.kind === 'spitter'
      ? Math.min(spawnDistance * 0.75, SP.holdMin + Math.random() * (SP.holdMax - SP.holdMin))
      : this.kind === 'hunter'
        ? Math.min(spawnDistance * 0.8, HU.holdMin + Math.random() * (HU.holdMax - HU.holdMin))
      : Math.min(spawnDistance * 0.55, P.holdMin + Math.random() * (P.holdMax - P.holdMin));
    const look = LOOK[this.kind];
    this.ground = scene.add.graphics();
    const def = (ANIMS as Record<string, AnimDef | undefined>)[this.kind];
    if (def && scene.textures.exists(poseKey(this.kind as AnimKind, def.ready))) {
      // 0.8: poses recortadas de la lámina, mismo lienzo por tipo y pies anclados.
      this.anim = def;
      this.ghost = scene.add.image(0, 0, poseKey(this.kind as AnimKind, def.ready)).setOrigin(0.5, 1).setAlpha(0);
      this.sprite = scene.add.image(0, 0, poseKey(this.kind as AnimKind, def.ready)).setOrigin(0.5, 1);
      this.pose = def.ready;
    } else {
      this.sprite = scene.add.image(0, 0, look.texture).setOrigin(0.5, 1).setFlipX(look.flip);
      if (this.kind === 'thrower') this.rock = scene.add.image(0, 0, 'rock').setOrigin(0.5);
    }
    this.layout(0);
  }

  get alive(): boolean {
    return this.state === 'walking' || this.state === 'attacking' || this.state === 'holding';
  }

  /** Preparando un lanzamiento: el momento de cubrirse, apartarse (o abatirlo). */
  get windingUp(): boolean {
    return this.windupStart !== null;
  }

  /** Tipo del ataque a distancia en preparación. */
  get windup(): 'rock' | 'spit' | 'lob' | 'shot' | null {
    return this.windupStart === null ? null : this.windupKind;
  }

  /** Progreso 0..1 de la embestida en preparación, o null si no está preparando. */
  meleePrep(now: number): number | null {
    if (this.state !== 'attacking' || this.meleePhase !== 'prep') return null;
    return Phaser.Math.Clamp((now - this.prepStart) / this.stats.prepMs, 0, 1);
  }

  /** Dentro del alcance del cuerpo a cuerpo. */
  get inKnifeRange(): boolean {
    return this.alive && this.distance <= GAME_CONFIG.weapons.knife.range;
  }

  /** Datos para la resolución del disparo (en coordenadas del lienzo). */
  target(): Target {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w * s.originX;
    const top = s.y - h;
    if (this.anim) {
      // Cajas medidas sobre la silueta de la pose que se ve en este momento.
      const f = ENEMY_FRAMES[this.kind as AnimKind].poses[this.pose as 'idle'] ?? ENEMY_FRAMES[this.kind as AnimKind].poses.idle;
      const fb = (b: FrameBox): Box => ({ x: left + b[0] * w, y: top + b[1] * h, w: b[2] * w, h: b[3] * h });
      return { id: this.id, distance: this.distance, alive: this.alive, body: fb(f.body), head: fb(f.head) };
    }
    const hb = HITBOXES[LOOK[this.kind].box];
    const flip = s.flipX;
    const box = (b: Box): Box => ({
      x: left + (flip ? 1 - b.x - b.w : b.x) * w,
      y: top + b.y * h,
      w: b.w * w,
      h: b.h * h,
    });
    return { id: this.id, distance: this.distance, alive: this.alive, body: box(hb.body), head: box(hb.head) };
  }

  update(dtMs: number, ctx: EnemyCtx): EnemyStep {
    const now = ctx.now;
    const step: EnemyStep = { damage: 0 };
    if (this.state === 'dead') return step;
    // Ataque a distancia cancelado por un impacto: devuelve el turno.
    if (this.holdsTurn && this.windupStart === null) {
      this.holdsTurn = false;
      ctx.done(this.id);
    }
    this.phase += dtMs * 0.001 * (this.kind === 'runner' || this.kind === 'wolf' ? 9 : this.kind === 'worker' || this.kind === 'clerk' ? 5.4 : this.kind === 'brute' ? 3.4 : this.kind === 'elder' ? 3.0 : 4.6);
    const atk = this.kind === 'wolf' ? WO.attackDistance : GAME_CONFIG.spawn.attackDistance;

    if (this.kind === 'brute' && this.bornAt !== null) {
      const RG = GAME_CONFIG.colossus;
      if (this.rage === 'calm' && now - this.bornAt >= RG.rageAfterMs) {
        this.rage = 'tell';
        this.rageUntil = now + RG.rageTellMs;
        step.rage = true;
      } else if (this.rage === 'tell' && now >= this.rageUntil) {
        this.rage = 'fast';
      }
    }
    const pace = this.rage === 'fast' ? GAME_CONFIG.colossus.rageSpeedMult : 1;

    if (this.state === 'walking') {
      if (this.rage === 'tell') {
        // Se planta a rugir: el aviso de que viene más rápido.
      } else if (now < this.retreatUntil) {
        // Infectado mayor: retrocede tambaleándose y vuelve a presionar.
        this.distance = Math.min(Infected.fogFar, this.distance + (EL.retreatSpeed * dtMs) / 1000);
      } else if (now >= this.staggerUntil) {
        // La animación de paso acelera a la par que el avance (los pies no patinan).
        this.distance -= (this.speed * pace * dtMs) / 1000;
        this.walkT += dtMs * pace;
      }
      if ((this.kind === 'thrower' || this.kind === 'spitter' || this.kind === 'hunter') && this.distance <= this.holdDistance && !ctx.hidden?.(this.target(), this.distance)) {
        // El lanzador se planta a media distancia y lanza desde ahí, nunca tapado por la cobertura.
        this.state = 'holding';
        this.nextThrowAt = Math.max(this.nextThrowAt, now + 450);
      } else if (this.distance <= atk) {
        this.distance = atk;
        this.state = 'attacking';
        this.startPrep(now);
        step.prep = true;
      }
    } else if (this.state === 'attacking') {
      const prep = (now - this.prepStart) / this.stats.prepMs;
      if (now < this.staggerUntil) {
        // Tambaleándose: la preparación se reinicia al recuperarse.
        this.prepStart = Math.max(this.prepStart, now);
      } else if (this.meleePhase === 'prep' && prep >= 1) {
        if (this.elite && ctx.covered) {
          // Golpe anunciado del Coloso contra la cobertura: se estrella y queda aturdido (momento de dispararle).
          step.blocked = true;
          this.blocks += 1;
          this.meleePhase = 'recover';
          this.staggerUntil = now + COLOSSUS_STUN_MS;
          this.stunUntil = this.staggerUntil;
          this.recoverUntil = now + COLOSSUS_STUN_MS + this.stats.attackEvery * 500;
          this.lunge = 1;
        } else if (ctx.canStrike) {
          // Embestida completada: un golpe y a recuperarse.
          step.damage = this.stats.damage;
          this.markUntil = now + 700;
          // Pose de golpe: el daño se aplica una sola vez, al entrar en ella.
          if (this.anim) this.strikeUntil = now + this.anim.attackMs;
          this.meleePhase = 'recover';
          this.recoverUntil = now + this.stats.attackEvery * 1000;
          this.lunge = 1;
          this.attacks += 1;
          if (this.kind === 'elder') {
            // El mayor se aparta tras golpear y vuelve: ritmo legible con dos a la vez.
            this.state = 'walking';
            this.retreatUntil = now + EL.backoffMs;
          }
        } else {
          // Otro golpe acaba de caer: espera en tensión (aviso lleno) un instante. El lobo
          // espera agazapado, antes del salto (el contacto de la manada queda escalonado).
          this.prepStart = now - this.stats.prepMs * (this.kind === 'wolf' ? WO.leapAt * 0.8 : 0.92);
        }
      } else if (this.meleePhase === 'recover' && now >= this.recoverUntil) {
        this.startPrep(now);
        step.prep = true;
      }
    } else if (this.state === 'holding' && this.windupStart === null && ctx.hidden?.(this.target(), this.distance)) {
      // Plantado pero tapado (le ha empujado un impacto o asoma a medias): avanza hasta quedar a la vista.
      this.state = 'walking';
    } else if (this.state === 'holding') {
      if (this.windupStart === null && now >= this.nextThrowAt && now >= this.staggerUntil && ctx.turn(this.id)) {
        this.holdsTurn = true;
        this.windupStart = now;
        if (this.kind === 'spitter') {
          // Alterna escupitajo directo (cubrirse) y bola en arco (cambiar de posición).
          this.windupKind = ctx.lanes > 1 && this.attacks % 2 === 1 ? 'lob' : 'spit';
          this.windupMs = this.windupKind === 'lob' ? SP.lobWindupMs : SP.spitWindupMs;
        } else if (this.kind === 'hunter') {
          // Alza el arma y apunta: el aviso para cubrirse.
          this.windupKind = 'shot';
          this.windupMs = HU.aimMs;
        } else {
          this.windupKind = 'rock';
          this.windupMs = P.windupMs;
        }
        step.windup = this.windupKind;
      } else if (this.windupStart !== null && now - this.windupStart >= this.windupMs) {
        const kind = this.windupKind;
        this.windupStart = null;
        this.holdsTurn = false;
        const flight = kind === 'lob' ? SP.lobFlightMs : kind === 'spit' ? SP.spitFlightMs : kind === 'shot' ? HU.flightMs : P.flightMs;
        ctx.done(this.id, flight * 0.6 + GAME_CONFIG.director.gapMs);
        this.attacks += 1;
        this.nextThrowAt = now + (this.kind === 'spitter' ? SP.cooldownMs : this.kind === 'hunter' ? HU.cooldownMs : P.cooldownMs);
        this.handEmptyUntil = now + 700;
        this.lunge = this.kind === 'hunter' ? 0.3 : 0.7;
        if (this.anim) {
          // Lanza (el objeto ya va separado del cuerpo) y recoge el siguiente. El cazador:
          // la pose de disparo (fogonazo) y la de recuperación.
          this.strikeUntil = now + (this.anim.throwMs ?? 400);
          this.pickupUntil = this.strikeUntil + (this.anim.pickupMs ?? 600);
          this.nextThrowAt = Math.max(this.nextThrowAt, this.pickupUntil + 300);
        }
        // La posición de salida se toma con la pose que corresponde (boca del cañón al disparar).
        if (this.anim) this.setPose(this.currentPose(now), now);
        const hand = this.kind === 'spitter' ? this.mouthPoint() : this.kind === 'hunter' ? this.muzzle() : this.anim ? this.throwHand() : this.handPoint(1);
        step.release = { x: hand.x, y: hand.y, distance: this.distance, lane: this.lane, kind };
        // Un fallo deliberado por cada bloque de tres disparos del mismo cazador.
        if (kind === 'shot' && this.missPlan) step.release.miss = nextShotMisses(this.missPlan, HU.block);
      }
    }
    this.lunge = Math.max(0, this.lunge - dtMs / 260);
    this.layout(now);
    return step;
  }

  private startPrep(now: number): void {
    this.meleePhase = 'prep';
    this.prepStart = now;
  }

  /**
   * Golpe cuerpo a cuerpo (cuchillo o hacha): daño, retroceso y tambaleo.
   * Interrumpe la embestida en preparación (el golpe se cancela). Devuelve true si muere.
   */
  meleeHit(now: number, damage: number, knockback: number, staggerMs: number): boolean {
    if (!this.alive) return false;
    const died = this.hit(damage, now, knockback);
    if (!died) this.staggerUntil = now + staggerMs;
    return died;
  }

  knifeHit(now: number): boolean {
    const k = GAME_CONFIG.weapons.knife;
    return this.meleeHit(now, k.damage, k.knockback, k.staggerMs);
  }

  /** Recibe un impacto. Devuelve true si muere. Interrumpe un lanzamiento en preparación. */
  hit(damage: number, now: number, knockback: number = this.stats.knockback): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 70;
    if (this.anim) {
      this.hitUntil = now + this.anim.hitMs;
      this.strikeUntil = 0;
      // Lanzador sin pose de impacto: reacción procedural breve (retroceso).
      if (!this.anim.hit) this.recoil = 1;
    }
    // Un impacto no acorta un aturdimiento más largo (el del Coloso tras estrellarse).
    this.staggerUntil = Math.max(this.staggerUntil, now + (this.kind === 'brute' ? 120 : 260));
    if (this.state === 'attacking' && knockback > 0.05) {
      // Un impacto le hace retroceder: la embestida en curso se pierde.
      this.state = 'walking';
    }
    if (this.windupStart !== null) {
      this.windupStart = null;
      this.nextThrowAt = now + 900;
    }
    this.distance = Math.min(Infected.fogFar + 6, this.distance + knockback);
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    if (this.kind === 'elder') {
      this.retreatUntil = now + EL.retreatMs;
      if (this.state === 'holding' || this.state === 'attacking') this.state = 'walking';
    }
    this.layout(now);
    return false;
  }

  /** Posición de la mano con el objeto: 0 = abajo, 1 = alzado sobre la cabeza. */
  private handPoint(raise: number): { x: number; y: number } {
    const s = this.sprite;
    const w = s.displayWidth;
    const h = s.displayHeight;
    const left = s.x - w / 2;
    const top = s.y - h;
    const nx = Phaser.Math.Linear(0.1, 0.3, raise);
    const ny = Phaser.Math.Linear(0.56, -0.04, raise);
    return { x: left + nx * w, y: top + ny * h };
  }

  /** Boca del cañón del cazador (pose «disparo»). */
  private muzzle(): { x: number; y: number } {
    const s = this.sprite;
    const left = s.x - s.displayWidth * s.originX;
    const top = s.y - s.displayHeight;
    return { x: left + MUZZLE.x * s.displayWidth, y: top + MUZZLE.y * s.displayHeight };
  }

  private mouthPoint(): { x: number; y: number } {
    const t = this.target().head;
    return { x: t.x + t.w / 2, y: t.y + t.h * 0.75 };
  }

  private die(): void {
    this.state = 'dying';
    this.windupStart = null;
    if (this.anim) {
      // Impacto breve y caída: queda en el suelo un momento antes de retirarlo.
      this.dieAt = this.scene.time.now;
      this.hitUntil = 0;
      this.setPose(this.anim.hit ?? this.anim.ready, this.dieAt);
      this.scene.time.delayedCall(110, () => {
        if (this.state !== 'dying') return;
        this.setPose(this.anim!.fall, this.scene.time.now);
        this.sprite.setTint(0x8a6a62).setTintMode(Phaser.TintModes.MULTIPLY);
        this.layoutDying();
      });
      this.scene.time.delayedCall(110 + this.anim.fallHoldMs, () => {
        if (this.state !== 'dying') return;
        this.scene.tweens.add({ targets: [this.sprite, this.ground], alpha: 0, duration: this.anim!.fadeMs, onComplete: () => this.destroy() });
      });
      this.layoutDying();
      return;
    }
    this.ground.clear();
    this.rock?.setVisible(false);
    const s = this.sprite;
    s.setTint(0x7a2a24).setTintMode(Phaser.TintModes.MULTIPLY);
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

  /** Cambia de pose con un fundido cruzado corto (la pose anterior se desvanece encima). */
  private setPose(pose: string, now: number): void {
    if (!this.anim || pose === this.pose) return;
    const key = poseKey(this.kind as AnimKind, pose);
    if (!this.scene.textures.exists(key)) return;
    if (this.ghost && this.pose) {
      this.ghost.setTexture(poseKey(this.kind as AnimKind, this.pose));
      this.ghost.setData('from', now);
    }
    this.pose = pose;
    this.poseAt = now;
    const f = ENEMY_FRAMES[this.kind as AnimKind].poses[pose as 'idle'];
    this.sprite.setTexture(key).setOrigin(f?.foot ?? 0.5, 1);
  }

  /** Pose que toca ahora según el estado (todo por tiempo, independiente de los FPS). */
  private currentPose(now: number): string {
    const a = this.anim!;
    if (now < this.hitUntil && a.hit) return a.hit;
    if (now < this.strikeUntil) return this.kind === 'thrower' || (this.kind === 'hunter' && this.state === 'holding') ? a.throw ?? a.attack : a.attack;
    if (this.state === 'holding') {
      if (this.windupStart !== null) {
        // Preparar: primero se agacha a por el objeto si no lo tiene, después echa el brazo atrás.
        return a.windup ?? a.ready;
      }
      if (now < this.pickupUntil) return a.pickup ?? a.ready;
      return a.ready;
    }
    if (this.state === 'attacking') {
      // Lobo: agazapado y, en el tramo final de la preparación, el salto.
      const prep = this.meleePrep(now);
      if (a.leap && prep !== null && prep >= (a.leapAt ?? 1)) return a.leap;
      return a.ready;
    }
    if (now < this.staggerUntil || now < this.retreatUntil || this.rage === 'tell') return a.ready;
    return walkPose(a, this.walkT);
  }

  /** Mano del lanzador al soltar (pose «preparar»), en el lienzo. */
  private throwHand(): { x: number; y: number } {
    const s = this.sprite;
    const left = s.x - s.displayWidth * s.originX;
    const top = s.y - s.displayHeight;
    return { x: left + THROW_HAND.x * s.displayWidth, y: top + THROW_HAND.y * s.displayHeight };
  }

  /** Escala por profundidad: la altura de pie de la figura (de la cabeza a los pies) mide `BODY_METERS`. */
  private animScale(pxPerMeter: number): number {
    const fr = ENEMY_FRAMES[this.kind as AnimKind];
    const upright = (1 - fr.poses.idle.head[1]) * fr.h;
    return (BODY_METERS * this.stats.height * pxPerMeter) / upright;
  }

  private layoutDying(): void {
    if (!this.anim) return;
    const p = project(this.distance, this.lane, this.bodyHalf);
    const s = this.sprite;
    s.setScale(this.animScale(p.pxPerMeter)).setAngle(0).setPosition(p.x, p.y);
    s.setDepth(1000 - this.distance * 10);
    this.ghost?.setAlpha(0);
    const gr = this.ground;
    gr.clear();
    gr.fillStyle(0x000000, 0.4).fillEllipse(p.x, p.y, s.displayWidth * 0.8, s.displayWidth * 0.12);
    gr.setDepth(s.depth - 0.5);
  }

  private layoutAnim(now: number): { p: { x: number; y: number }; h: number } {
    const st = this.stats;
    const holding = this.state === 'holding';
    this.setPose(this.currentPose(now), now);
    const sway = Math.sin(this.phase * 0.5) * st.sway * (holding ? 0.3 : 1);
    // Salto del lobo: en el tramo final de la preparación se echa encima de la cámara.
    const a = this.anim!;
    const prep0 = this.meleePrep(now);
    const leapK = a.leap && prep0 !== null && prep0 >= (a.leapAt ?? 1) ? (prep0 - (a.leapAt ?? 1)) / (1 - (a.leapAt ?? 1)) : 0;
    const visD = leapK > 0 ? Phaser.Math.Linear(this.distance, WO.leapTo, Math.sin(leapK * Math.PI * 0.5)) : this.distance;
    const p = project(visD, this.lane + sway, this.bodyHalf);
    const s = this.sprite;
    const scale = this.animScale(p.pxPerMeter);
    const h = BODY_METERS * st.height * p.pxPerMeter;
    // Leve subida y bajada en cada paso (los pasos los dan las poses, no la escala).
    const moving = this.state === 'walking' && now >= this.staggerUntil;
    const stepPhase = (this.walkT / this.anim!.walk.cycleMs) * Math.PI * 2 * (this.anim!.walk.poses.length / 2);
    const bob = moving ? Math.abs(Math.sin(stepPhase)) * h * 0.008 : 0;
    const prep = this.meleePrep(now);
    this.recoil = Math.max(0, this.recoil - 16 / 180);
    s.setScale(scale * (1 + this.lunge * 0.04));
    // La cabeza siempre dentro del encuadre (al rodear el objeto, los grandes se salían por un lado).
    const f = ENEMY_FRAMES[this.kind as AnimKind].poses[this.pose as 'idle'] ?? ENEMY_FRAMES[this.kind as AnimKind].poses.idle;
    const headOffset = (f.head[0] + f.head[2] / 2 - f.foot) * s.displayWidth;
    const px = keepHeadInView(p.x, headOffset);
    // Salto: arco por encima del suelo.
    const lift = leapK > 0 ? Math.sin(leapK * Math.PI * 0.9) * h * 0.45 : 0;
    // Rugido de furia: temblor corto de todo el cuerpo.
    const shake = this.rage === 'tell' ? Math.sin(now / 18) * h * 0.012 : 0;
    s.setPosition(px + shake + this.recoil * h * 0.04 * (this.lane >= 0 ? 1 : -1), p.y - bob - lift);
    // Anticipación: se echa atrás; impacto procedural del lanzador: sacudida.
    s.setAngle((this.kind === 'wolf' ? 0 : (prep ?? 0) * -4) + this.recoil * 7 + (now < this.retreatUntil ? -6 : 0));
    s.setDepth(1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);
    if (this.ghost) {
      const from = (this.ghost.getData('from') as number | undefined) ?? -Infinity;
      const k = (now - from) / this.anim!.blendMs;
      this.ghost.setVisible(k < 1).setAlpha(Math.max(0, 1 - k) * s.alpha * 0.8);
      const gf = ENEMY_FRAMES[this.kind as AnimKind].poses[this.ghost.texture.key.split('-').pop() as 'idle'];
      this.ghost.setOrigin(gf?.foot ?? 0.5, 1).setScale(s.scaleX).setPosition(s.x, s.y).setAngle(s.angle).setDepth(s.depth + 0.1);
      this.ghost.tint = s.tint;
    }
    return { p: { x: s.x, y: p.y }, h };
  }

  private layout(now: number): void {
    if (this.state === 'dying' || this.state === 'dead') return;
    if (this.anim) {
      const { p, h } = this.layoutAnim(now);
      this.decorate(now, p, h);
      return;
    }
    const st = this.stats;
    const holding = this.state === 'holding';
    const sway = Math.sin(this.phase * 0.5) * st.sway * (holding ? 0.4 : 1);
    const p = project(this.distance, this.lane + sway, this.bodyHalf);
    const s = this.sprite;
    const h = BODY_METERS * st.height * p.pxPerMeter;
    const scale = h / s.height;
    const bob = Math.abs(Math.sin(this.phase)) * h * (holding ? 0.004 : 0.012);
    const prep = this.meleePrep(now);
    const lungeScale = 1 + this.lunge * 0.09 + (prep ?? 0) * 0.07;
    // Escupidor: hincha el pecho y echa la cabeza atrás durante el aviso.
    const wind = this.windupStart === null ? 0 : Math.min(1, (now - this.windupStart) / this.windupMs);
    const swell = this.kind === 'spitter' ? 1 + wind * 0.08 : 1;
    s.setScale(scale * lungeScale * swell * (1 + Math.sin(this.phase * 2) * 0.008), scale * lungeScale);
    s.setPosition(p.x, p.y - bob + this.lunge * h * 0.04);
    const retreating = now < this.retreatUntil;
    s.setAngle(Math.sin(this.phase) * (this.kind === 'runner' ? 4 : this.kind === 'elder' ? 3.5 : holding ? 1.2 : 2.5) + (this.windingUp ? (this.kind === 'spitter' ? 6 * wind : -4) : 0) + (prep ?? 0) * 5 + (retreating ? -9 : 0));
    s.setDepth(1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);

    this.decorate(now, p, h);
  }

  /** Niebla, tintes de aviso, objeto en la mano, sombra e indicadores (común a ambas figuras). */
  private decorate(now: number, p: { x: number; y: number }, h: number): void {
    const s = this.sprite;
    const prep = this.meleePrep(now);
    const wind = this.windupStart === null ? 0 : Math.min(1, (now - this.windupStart) / this.windupMs);
    // Aparición (0.9.1): salen de la niebla ya casi opacos (80 %) y llegan al 100 % en un
    // momento, mientras caminan. La lejanía la da el tinte de niebla, no la transparencia:
    // así no parecen fantasmas. Lejos solo conservan un leve fundido (≤ 8 %).
    if (this.bornAt === null) this.bornAt = now;
    const far = Phaser.Math.Clamp((this.distance - 4) / (Infected.fogFar - 4), 0, 1);
    s.setAlpha(appearAlpha(now - this.bornAt, far));
    if (now < this.flashUntil) {
      s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    } else {
      let [r, g, b] = this.anim ? ANIM_TINT : LOOK[this.kind].color;
      if (prep !== null) {
        // Preparando la embestida: se tiñe de rojo y late cada vez más rápido.
        const k = 0.5 + 0.5 * Math.sin(now / (90 - prep * 50));
        g = Phaser.Math.Linear(g, 120, 0.5 * k * (0.4 + prep));
        b = Phaser.Math.Linear(b, 110, 0.5 * k * (0.4 + prep));
      }
      if (this.rage !== 'calm') {
        // Furia: rojo que late mientras ruge; después queda encendido mientras corre.
        const k = this.rage === 'tell' ? 0.5 + 0.5 * Math.sin(now / 45) : 0.45;
        g = Phaser.Math.Linear(g, 95, k);
        b = Phaser.Math.Linear(b, 85, k);
      }
      if (now < this.markUntil) {
        // Acaba de golpear: se marca en rojo intenso (queda claro quién ha sido).
        g = 90;
        b = 80;
      }
      if (this.windupStart !== null) {
        // Preparando un lanzamiento: la figura se tiñe y late (ámbar piedra, verde ácido).
        const k = 0.5 + 0.5 * Math.sin(now / 70);
        const [tr, tg, tb] = this.kind === 'spitter' ? (this.windupKind === 'lob' ? [230, 255, 60] : [150, 255, 90]) : [255, 190, 90];
        r = Phaser.Math.Linear(r, tr, 0.55 * k);
        g = Phaser.Math.Linear(g, tg, 0.45 * k);
        b = Phaser.Math.Linear(b, tb, 0.6 * k);
      }
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(new Phaser.Display.Color(r, g, b), Infected.fog, 100, far * 100 * (this.windupStart !== null ? 0.4 : 1));
      s.setTint(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).setTintMode(Phaser.TintModes.MULTIPLY);
    }

    // Objeto en la mano del lanzador: se alza durante la preparación.
    if (this.rock) {
      const raise = this.windupStart === null ? 0 : Phaser.Math.Easing.Back.Out(Math.min(1, (now - this.windupStart) / (P.windupMs * 0.55)));
      const hand = this.handPoint(raise);
      this.rock
        .setVisible(now >= this.handEmptyUntil)
        .setPosition(hand.x, hand.y)
        .setScale(Math.max((h / 520) * 0.9, 0.5))
        .setAngle(this.phase * 20)
        .setAlpha(s.alpha)
        .setDepth(s.depth + 0.2);
    }

    // Sombra en el suelo, aviso rojo cuando va a golpear y ámbar/verde cuando va a lanzar.
    const gr = this.ground;
    gr.clear();
    const shadowW = h * 0.42;
    gr.fillStyle(0x000000, 0.45 * (1 - far));
    gr.fillEllipse(p.x, p.y, shadowW, shadowW * 0.22);
    if (this.distance < 7) {
      const danger = 1 - (this.distance - GAME_CONFIG.spawn.attackDistance) / (7 - GAME_CONFIG.spawn.attackDistance);
      const pulse = 0.55 + 0.45 * Math.sin(now / 90);
      gr.lineStyle(Math.max(2, h * 0.008), 0xd6342b, Phaser.Math.Clamp(danger, 0, 1) * pulse * 0.85);
      gr.strokeEllipse(p.x, p.y, shadowW * 1.25, shadowW * 0.3);
    }
    if (prep !== null) this.drawIndicator(gr, prep, 0xe03a2f, h, now);
    if (this.windupStart !== null) {
      const k = wind;
      const pulse = 0.6 + 0.4 * Math.sin(now / 60);
      const top = s.y - s.displayHeight;
      const cx = s.x;
      const r = Math.max(19, h * 0.07);
      const cy = Math.max(r * 2.2, top - r * 1.8);
      // Indicador sobre la cabeza que se llena: cuando se cierra, el objeto sale.
      gr.lineStyle(Math.max(4, r * 0.22), 0x0d0a04, 0.75);
      gr.strokeCircle(cx, cy, r);
      const warn = this.kind === 'spitter' ? (this.windupKind === 'lob' ? 0xe6ff3a : 0x9be84f) : 0xf2a33a;
      gr.lineStyle(Math.max(4, r * 0.22), warn, pulse);
      gr.beginPath();
      gr.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
      gr.strokePath();
      if (this.windupKind === 'lob') {
        // Bola en arco: flecha curva hacia abajo (va a caer en tu posición).
        gr.lineStyle(Math.max(3, r * 0.16), warn, pulse);
        gr.beginPath();
        gr.arc(cx, cy + r * 0.2, r * 0.45, Math.PI * 1.1, Math.PI * 1.9, false);
        gr.strokePath();
        gr.fillStyle(warn, pulse).fillTriangle(cx + r * 0.38, cy + r * 0.05, cx + r * 0.58, cy + r * 0.45, cx + r * 0.18, cy + r * 0.38);
      } else {
        gr.fillStyle(warn, pulse);
        gr.fillRect(cx - r * 0.12, cy - r * 0.55, r * 0.24, r * 0.7);
        gr.fillCircle(cx, cy + r * 0.42, r * 0.13);
      }
    }
  }

  /** Indicador circular sobre la cabeza que se llena: al cerrarse llega el golpe. */
  private drawIndicator(gr: Phaser.GameObjects.Graphics, k: number, color: number, h: number, now: number): void {
    const s = this.sprite;
    const pulse = 0.6 + 0.4 * Math.sin(now / 55);
    const r = Phaser.Math.Clamp(h * 0.05, 18, 34);
    const cx = s.x;
    const cy = Math.max(r * 2.2, s.y - s.displayHeight - r * 1.8);
    gr.lineStyle(Math.max(4, r * 0.24), 0x1a0606, 0.7);
    gr.strokeCircle(cx, cy, r);
    gr.lineStyle(Math.max(4, r * 0.24), color, pulse);
    gr.beginPath();
    gr.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
    gr.strokePath();
    gr.fillStyle(color, pulse);
    gr.fillRect(cx - r * 0.12, cy - r * 0.55, r * 0.24, r * 0.7);
    gr.fillCircle(cx, cy + r * 0.42, r * 0.13);
  }

  destroy(): void {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.sprite.destroy();
    this.ghost?.destroy();
    this.ground.destroy();
    this.rock?.destroy();
  }
}
