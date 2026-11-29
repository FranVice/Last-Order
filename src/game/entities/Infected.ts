import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind, type InfectedStats } from '../config';
import { project } from '../systems/perspective';
import type { Box, Target } from '../systems/combat';

/** Cajas de impacto normalizadas sobre cada sprite (0..1 desde la esquina superior izquierda). */
const HITBOXES: Record<'walker' | 'runner' | 'brute' | 'crow' | 'elder' | 'hopper', { body: Box; head: Box }> = {
  crow: { body: { x: 0.06, y: 0.04, w: 0.9, h: 0.86 }, head: { x: 0.62, y: 0.38, w: 0.28, h: 0.16 } },
  // Medidas sobre la silueta recortada de la lámina (tools/make_patio_assets.py).
  elder: { body: { x: 0.1, y: 0.1, w: 0.8, h: 0.9 }, head: { x: 0.52, y: 0.0, w: 0.32, h: 0.13 } },
  hopper: { body: { x: 0.18, y: 0.13, w: 0.66, h: 0.85 }, head: { x: 0.6, y: 0.03, w: 0.22, h: 0.13 } },
  walker: { body: { x: 0.12, y: 0.13, w: 0.78, h: 0.87 }, head: { x: 0.46, y: 0.0, w: 0.33, h: 0.15 } },
  runner: { body: { x: 0.08, y: 0.14, w: 0.82, h: 0.86 }, head: { x: 0.6, y: 0.0, w: 0.27, h: 0.17 } },
  brute: { body: { x: 0.12, y: 0.12, w: 0.8, h: 0.88 }, head: { x: 0.66, y: 0.0, w: 0.32, h: 0.15 } },
};

/**
 * Aspecto de cada tipo. El lanzador reutiliza la figura del caminante en espejo,
 * con un tono frío y un objeto en la mano: se distingue por silueta y por lo que hace.
 */
const LOOK: Record<InfectedKind, { texture: string; box: keyof typeof HITBOXES; flip: boolean; color: [number, number, number] }> = {
  crow: { texture: 'infected-crow', box: 'crow', flip: false, color: [216, 221, 230] },
  hopper: { texture: 'infected-hopper', box: 'hopper', flip: false, color: [214, 236, 196] },
  elder: { texture: 'infected-elder', box: 'elder', flip: false, color: [236, 226, 214] },
  walker: { texture: 'infected-walker', box: 'walker', flip: false, color: [232, 228, 222] },
  runner: { texture: 'infected-runner', box: 'runner', flip: false, color: [232, 228, 222] },
  brute: { texture: 'infected-brute', box: 'brute', flip: false, color: [232, 228, 222] },
  thrower: { texture: 'infected-walker', box: 'walker', flip: true, color: [178, 196, 204] },
};

/** Altura real aproximada de una persona (m). */
const BODY_METERS = 1.74;
const P = GAME_CONFIG.projectile;
const PH = GAME_CONFIG.patio;

export type InfectedState = 'walking' | 'attacking' | 'holding' | 'dying' | 'dead';

/** Lo que pide un infectado a la escena en un paso de simulación. */
export interface InfectedStep {
  /** Golpe cuerpo a cuerpo al jugador (se aplica una sola vez por embestida). */
  damage: number;
  /** Empieza a preparar una embestida (aviso visible). */
  prep?: boolean;
  /** Empieza a preparar un lanzamiento (aviso). */
  windup?: boolean;
  /** Suelta un objeto desde esta posición de pantalla. */
  release?: { x: number; y: number; distance: number; lane: number };
}

let nextId = 1;

export class Infected {
  /** Color de la niebla en la que se funden de lejos (la escena lo cambia por misión). */
  static fog = Phaser.Display.Color.ValueToColor(0x6f7880);
  readonly id = nextId++;
  readonly kind: InfectedKind;
  readonly stats: InfectedStats;
  readonly sprite: Phaser.GameObjects.Image;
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
  private nextThrowAt = 0;
  private handEmptyUntil = 0;
  /** Infectado mayor: retrocede tras un impacto hasta este instante. */
  private retreatUntil = 0;
  /** Saltador: escupitajos que le quedan antes de lanzarse al cuerpo a cuerpo. */
  private spitsLeft: number = PH.hopper.spits;

  constructor(
    private scene: Phaser.Scene,
    kind: InfectedKind,
    lane: number,
    speedMultiplier: number,
    spawnDistance: number = GAME_CONFIG.spawn.farDistance,
  ) {
    this.kind = kind;
    this.stats = GAME_CONFIG.infected[kind];
    this.hp = this.stats.hp;
    this.lane = lane;
    this.distance = spawnDistance;
    this.speed = this.stats.speed * speedMultiplier * (0.9 + Math.random() * 0.2);
    // Se planta a media distancia, siempre por delante de donde aparece.
    this.holdDistance = kind === 'hopper'
      ? Math.min(spawnDistance * 0.6, 9 + Math.random() * 4)
      : Math.min(spawnDistance * 0.55, P.holdMin + Math.random() * (P.holdMax - P.holdMin));
    const look = LOOK[kind];
    this.ground = scene.add.graphics();
    this.sprite = scene.add.image(0, 0, look.texture).setOrigin(0.5, 1).setFlipX(look.flip);
    if (kind === 'thrower') this.rock = scene.add.image(0, 0, 'rock').setOrigin(0.5);
    this.layout(0);
  }

  get alive(): boolean {
    return this.state === 'walking' || this.state === 'attacking' || this.state === 'holding';
  }

  /** Preparando un lanzamiento: el momento de cubrirse (o de abatirlo). */
  get windingUp(): boolean {
    return this.windupStart !== null;
  }

  /** Progreso 0..1 de la embestida en preparación, o null si no está preparando. */
  meleePrep(now: number): number | null {
    if (this.state !== 'attacking' || this.meleePhase !== 'prep') return null;
    return Phaser.Math.Clamp((now - this.prepStart) / this.stats.prepMs, 0, 1);
  }

  /** Dentro del alcance del cuchillo. */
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

  update(dtMs: number, now: number, canStrike: boolean): InfectedStep {
    const step: InfectedStep = { damage: 0 };
    if (this.state === 'dead') return step;
    this.phase += dtMs * 0.001 * (this.kind === 'runner' ? 9 : this.kind === 'brute' ? 3.4 : this.kind === 'elder' ? 3.0 : this.kind === 'hopper' ? 5.2 : 4.6);
    const atk = GAME_CONFIG.spawn.attackDistance;

    if (this.state === 'walking') {
      if (now < this.retreatUntil) {
        // Infectado mayor: retrocede tambaleándose y vuelve a presionar.
        this.distance = Math.min(GAME_CONFIG.spawn.farDistance, this.distance + (PH.elder.retreatSpeed * dtMs) / 1000);
      } else if (now >= this.staggerUntil) {
        // El saltador avanza a saltos: solo gana terreno mientras está en el aire.
        const pace = this.kind === 'hopper' ? Math.max(0, Math.sin(this.phase)) * 2.4 : 1;
        this.distance -= (this.speed * pace * dtMs) / 1000;
      }
      if ((this.kind === 'thrower' || this.kind === 'hopper') && this.distance <= this.holdDistance) {
        // El lanzador se planta a media distancia y lanza desde ahí.
        this.state = 'holding';
        this.nextThrowAt = Math.max(this.nextThrowAt, now + 350);
      } else if (this.distance <= atk) {
        this.distance = atk;
        this.state = 'attacking';
        this.startPrep(now);
        step.prep = true;
      }
    } else if (this.state === 'attacking') {
      if (now < this.staggerUntil) {
        // Tambaleándose: la preparación se reinicia al recuperarse.
        this.prepStart = Math.max(this.prepStart, now);
      } else if (canStrike && this.meleePhase === 'prep' && now - this.prepStart >= this.stats.prepMs) {
        // Embestida completada: un golpe y a recuperarse.
        step.damage = this.stats.damage;
        this.meleePhase = 'recover';
        this.recoverUntil = now + this.stats.attackEvery * 1000;
        this.lunge = 1;
      } else if (this.meleePhase === 'recover' && now >= this.recoverUntil) {
        this.startPrep(now);
        step.prep = true;
      }
    } else if (this.state === 'holding') {
      if (this.windupStart === null && now >= this.nextThrowAt && now >= this.staggerUntil) {
        this.windupStart = now;
        step.windup = true;
      } else if (this.windupStart !== null && now - this.windupStart >= P.windupMs) {
        this.windupStart = null;
        this.nextThrowAt = now + (this.kind === 'hopper' ? 3000 : P.cooldownMs);
        this.handEmptyUntil = now + 700;
        this.lunge = 0.7;
        const hand = this.handPoint(1);
        step.release = { x: hand.x, y: hand.y, distance: this.distance, lane: this.lane };
        if (this.kind === 'hopper' && --this.spitsLeft <= 0) {
          // Tras sus escupitajos, se lanza a por el jugador.
          this.holdDistance = 0;
          this.state = 'walking';
        }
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
   * Cuchillazo: daño, retroceso y tambaleo. Interrumpe la embestida en
   * preparación (el golpe se cancela). Devuelve true si muere.
   */
  knifeHit(now: number): boolean {
    if (!this.alive) return false;
    const k = GAME_CONFIG.weapons.knife;
    const died = this.hit(k.damage, now, k.knockback);
    if (!died) this.staggerUntil = now + k.staggerMs;
    return died;
  }

  /** Recibe un impacto. Devuelve true si muere. Interrumpe un lanzamiento en preparación. */
  hit(damage: number, now: number, knockback: number = this.stats.knockback): boolean {
    if (!this.alive) return false;
    this.hp -= damage;
    this.flashUntil = now + 70;
    this.staggerUntil = now + (this.kind === 'brute' ? 120 : 260);
    if (this.state === 'attacking' && knockback > 0.05) {
      // Un impacto le hace retroceder: la embestida en curso se pierde.
      this.state = 'walking';
    }
    if (this.windupStart !== null) {
      this.windupStart = null;
      this.nextThrowAt = now + 900;
    }
    this.distance = Math.min(GAME_CONFIG.spawn.farDistance + 20, this.distance + knockback);
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    if (this.kind === 'elder') {
      this.retreatUntil = now + PH.elder.retreatMs;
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

  private die(): void {
    this.state = 'dying';
    this.windupStart = null;
    this.ground.clear();
    this.rock?.setVisible(false);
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
    const holding = this.state === 'holding';
    const sway = Math.sin(this.phase * 0.5) * st.sway * (holding ? 0.4 : 1);
    const p = project(this.distance, this.lane + sway);
    const s = this.sprite;
    const h = BODY_METERS * st.height * p.pxPerMeter;
    const scale = h / s.height;
    const bob = Math.abs(Math.sin(this.phase)) * h * (holding ? 0.004 : 0.012);
    const prep = this.meleePrep(now);
    const lungeScale = 1 + this.lunge * 0.09 + (prep ?? 0) * 0.07;
    s.setScale(scale * lungeScale * (1 + Math.sin(this.phase * 2) * 0.008), scale * lungeScale);
    // Saltador: saltos visibles al avanzar; durante el aviso se eleva y escupe en lo alto del salto.
    const hop = this.kind === 'hopper'
      ? (this.windingUp ? Math.sin(Math.PI * 0.55 * Math.min(1, (now - this.windupStart!) / P.windupMs)) * 1.5 : holding ? this.lunge * 1.7 : Math.max(0, Math.sin(this.phase)) * 0.9)
      : 0;
    const flight = this.kind === 'crow' ? (1.7 + Math.sin(this.phase) * 0.28) * (1 - (prep ?? 0) * 0.75) : 0;
    const flightLane = this.kind === 'crow' ? Math.sin(this.phase * 0.5) * h * 0.65 : 0;
    if (this.kind === 'crow') s.scaleY *= 0.78 + Math.sin(now / 42 + this.phase) * 0.22;
    s.setPosition(p.x + flightLane, p.y - bob - (hop + flight) * p.pxPerMeter + this.lunge * h * 0.04);
    const retreating = now < this.retreatUntil;
    s.setAngle(Math.sin(this.phase) * (this.kind === 'runner' ? 4 : this.kind === 'elder' ? 3.5 : holding ? 1.2 : 2.5) + (this.windingUp ? -4 : 0) + (prep ?? 0) * 5 + (retreating ? -9 : 0));
    s.setDepth(1000 - this.distance * 10);
    this.ground.setDepth(s.depth - 0.5);

    // Niebla: lejos se funden con el fondo; cerca, nítidos.
    const far = Phaser.Math.Clamp((this.distance - 4) / (GAME_CONFIG.spawn.farDistance - 4), 0, 1);
    s.setAlpha(1 - far * 0.45);
    if (now < this.flashUntil) {
      s.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    } else {
      let [r, g, b] = LOOK[this.kind].color;
      if (prep !== null) {
        // Preparando la embestida: se tiñe de rojo y late cada vez más rápido.
        const k = 0.5 + 0.5 * Math.sin(now / (90 - prep * 50));
        g = Phaser.Math.Linear(g, 120, 0.5 * k * (0.4 + prep));
        b = Phaser.Math.Linear(b, 110, 0.5 * k * (0.4 + prep));
      }
      if (this.windupStart !== null) {
        // Preparando un lanzamiento: la figura se tiñe de ámbar y late.
        const k = 0.5 + 0.5 * Math.sin(now / 70);
        const [tr, tg, tb] = this.kind === 'hopper' ? [150, 255, 90] : [255, 190, 90];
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

    // Sombra en el suelo, aviso rojo cuando va a golpear y ámbar cuando va a lanzar.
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
      const k = Math.min(1, (now - this.windupStart) / P.windupMs);
      const pulse = 0.6 + 0.4 * Math.sin(now / 60);
      const top = s.y - s.displayHeight;
      const cx = s.x;
      const r = Math.max(17, h * 0.07);
      // Indicador sobre la cabeza que se llena: cuando se cierra, el objeto sale.
      gr.lineStyle(Math.max(3, r * 0.22), 0x2b1a06, 0.7);
      gr.strokeCircle(cx, top - r * 1.8, r);
      const warn = this.kind === 'hopper' ? 0x9be84f : 0xf2a33a;
      gr.lineStyle(Math.max(3, r * 0.22), warn, pulse);
      gr.beginPath();
      gr.arc(cx, top - r * 1.8, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k, false);
      gr.strokePath();
      gr.fillStyle(warn, pulse);
      gr.fillRect(cx - r * 0.12, top - r * 2.35, r * 0.24, r * 0.7);
      gr.fillCircle(cx, top - r * 1.38, r * 0.13);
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
    this.ground.destroy();
    this.rock?.destroy();
  }
}
