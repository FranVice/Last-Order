import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind } from '../config';
import type { Emitter, GameEvents, HudState } from '../bridge';
import type { Sfx } from '../audio/Sfx';
import { Infected } from '../entities/Infected';
import { Projectile } from '../entities/Projectile';
import { canFire, hurtPlayer, resolveShot, type PlayerState } from '../systems/combat';
import { canShootFromCover, fullMagazine, isProtected, projectileDamage, stepCover, stepReload, spendRound, type CoverState, type Magazine } from '../systems/cover';
import { planWave, type SpawnOrder } from '../systems/waves';
import { groundDistanceAt, project } from '../systems/perspective';

type Phase = 'idle' | 'break' | 'spawning' | 'moving' | 'over';

const BEST_KEY = 'lastorder.best';
const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
const CV = GAME_CONFIG.cover;
/** Escala de la barrera a cubierto (está mucho más cerca de los ojos). */
const COVER_SCALE = 1.9;
const ADV = GAME_CONFIG.advance;
const POSITIONS = ADV.positions;

const SUBTITLES: Record<number, string> = {
  1: 'RADIO — «…repito: cortad la carretera de servicio. Nadie sube a la estación.»',
  3: 'Las luces de la caseta siguen encendidas. Alguien estuvo aquí hace poco.',
  5: 'RADIO — «…la niebla no viene del valle. Sale de la instalación…»',
};

export interface PlayStats {
  phase: Phase;
  paused: boolean;
  wave: number;
  hp: number;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  alive: number;
  pendingSpawns: number;
  /** Infectados creados en la oleada actual (para comprobar que el reinicio no duplica). */
  spawnedThisWave: number;
  elapsed: number;
  creates: number;
  ammo: number;
  cover: number;
  coverHeld: boolean;
  projectiles: number;
  blocked: number;
  windups: number;
  throws: number;
  position: number;
  canAdvance: boolean;
  lunges: number;
}

let createCount = 0;

export class PlayScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private enemies: Infected[] = [];
  private projectiles: Projectile[] = [];
  private queue: SpawnOrder[] = [];
  private phase: Phase = 'idle';
  private wave = 0;
  private waveSpeed = 1;
  private nextSpawnAt = 0;
  private breakUntil = 0;
  private spawnedThisWave = 0;
  private elapsed = 0;
  private lastShotAt = -Infinity;
  private player: PlayerState = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
  private cover: CoverState = { held: false, t: 0 };
  private mag: Magazine = fullMagazine();
  /** Quién mantiene la cobertura: id de puntero, 'key' o null. */
  private coverOwner: number | 'key' | null = null;
  private usedCover = false;
  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private headshots = 0;
  private blocked = 0;
  private windups = 0;
  private throws = 0;
  private nextGroanAt = 0;
  private nextAmmoHintAt = 0;
  private shownThrowHint = false;
  private paused = false;
  private lastHudKey = '';
  private positionIdx = 0;
  private reached = 1;
  private canAdvance = false;
  private lastLungeAt = -Infinity;
  private lunges = 0;

  private fogFar!: Phaser.GameObjects.TileSprite;
  private fogNear!: Phaser.GameObjects.TileSprite;
  private hurtVignette!: Phaser.GameObjects.Image;
  private flash!: Phaser.GameObjects.Image;
  private blood!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private debris!: Phaser.GameObjects.Particles.ParticleEmitter;
  private barrier!: Phaser.GameObjects.Image;
  private barrierBase!: Phaser.GameObjects.Rectangle;
  private coverDim!: Phaser.GameObjects.Rectangle;
  private bg!: Phaser.GameObjects.Image;
  private lunge!: Phaser.GameObjects.Image;

  constructor() {
    super('Play');
  }

  init(data: { autostart?: boolean }): void {
    // Estado limpio en cada (re)inicio: nada se arrastra de la partida anterior.
    this.enemies = [];
    this.projectiles = [];
    this.queue = [];
    this.phase = 'idle';
    this.wave = 0;
    this.waveSpeed = 1;
    this.nextSpawnAt = 0;
    this.breakUntil = 0;
    this.spawnedThisWave = 0;
    this.elapsed = 0;
    this.lastShotAt = -Infinity;
    this.player = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
    this.cover = { held: false, t: 0 };
    this.mag = fullMagazine();
    this.coverOwner = null;
    this.usedCover = false;
    this.score = this.kills = this.shots = this.hits = this.headshots = 0;
    this.blocked = this.windups = this.throws = 0;
    this.nextGroanAt = 0;
    this.nextAmmoHintAt = 0;
    this.shownThrowHint = false;
    this.paused = false;
    this.lastHudKey = '';
    this.positionIdx = 0;
    this.reached = 1;
    this.canAdvance = false;
    this.lastLungeAt = -Infinity;
    this.lunges = 0;
    this.registry.set('autostart', !!data?.autostart);
  }

  create(): void {
    createCount += 1;
    this.events$ = this.registry.get('events');
    this.sfx = this.registry.get('sfx');

    // El reloj y las interpolaciones sobreviven al reinicio: se dejan siempre en marcha.
    this.time.paused = false;
    this.tweens.resumeAll();
    this.cameras.main.setScroll(0, 0);
    // El fondo se amplía desde el punto de fuga al avanzar entre coberturas.
    const V = GAME_CONFIG.view;
    this.bg = this.add.image(V.vanishX, V.horizonY, 'bg').setOrigin(V.vanishX / W, V.horizonY / H).setDepth(-100);

    // Niebla en dos capas: la lejana tapa a los infectados que aún están a más de ~28 m.
    this.fogFar = this.add.tileSprite(W / 2, GAME_CONFIG.view.horizonY - 30, W, 300, 'fog').setAlpha(0.75).setDepth(1000 - 28 * 10);
    this.fogNear = this.add.tileSprite(W / 2, GAME_CONFIG.view.horizonY + 90, W, 360, 'fog').setAlpha(0.32).setDepth(1000 - 9 * 10).setScale(1, 0.8);
    this.fogNear.tilePositionX = 300;

    // Llovizna fina.
    this.add
      .particles(0, -30, 'drop', {
        x: { min: -80, max: W + 80 },
        lifespan: 900,
        speedY: { min: 1500, max: 1900 },
        speedX: { min: -160, max: -110 },
        scaleY: { min: 0.6, max: 1.2 },
        alpha: { start: 0.18, end: 0.05 },
        tint: 0xbfd0dc,
        quantity: 2,
        frequency: 22,
        rotate: 5,
      })
      .setDepth(1500)
      .setScrollFactor(0);

    this.blood = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 280, max: 600 },
        speed: { min: 90, max: 420 },
        angle: { min: 200, max: 340 },
        gravityY: 1300,
        scale: { start: 0.55, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: [0x6e0d0a, 0x8c1410, 0x4a0806],
        emitting: false,
      })
      .setDepth(1400);

    this.dust = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 300, max: 650 },
        speed: { min: 30, max: 160 },
        angle: { min: 200, max: 340 },
        gravityY: 260,
        scale: { start: 0.45, end: 0.9 },
        alpha: { start: 0.45, end: 0 },
        tint: [0x8b8a83, 0x6d6a62],
        emitting: false,
      })
      .setDepth(1390);

    // Esquirlas de hormigón y piedra (bloqueos y objetos derribados).
    this.debris = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 350, max: 800 },
        speed: { min: 160, max: 620 },
        angle: { min: 190, max: 350 },
        gravityY: 1500,
        scale: { start: 0.7, end: 0.2 },
        alpha: { start: 1, end: 0.2 },
        tint: [0x5d5850, 0x8a8478, 0x3c3934],
        emitting: false,
      })
      .setDepth(1560)
      .setScrollFactor(0);

    // Cobertura: barrera de hormigón en primer plano (fija a la pantalla).
    this.coverDim = this.add.rectangle(W / 2, H / 2, W, H, 0x05070a, 0).setDepth(1520).setScrollFactor(0);
    this.barrier = this.add.image(W / 2, CV.peekTop, 'cover').setOrigin(0.5, 0).setDepth(1550).setScrollFactor(0);
    this.barrierBase = this.add.rectangle(W / 2, H, W * 2, 10, 0x1d1c1a).setOrigin(0.5, 0).setDepth(1549).setScrollFactor(0);

    this.lunge = this.add.image(W / 2, H / 2, 'lunge').setDisplaySize(W, H).setDepth(1690).setAlpha(0).setScrollFactor(0);
    this.add.image(W / 2, H / 2, 'vignette-dark').setDisplaySize(W, H).setDepth(1600).setScrollFactor(0);
    this.hurtVignette = this.add.image(W / 2, H / 2, 'vignette-red').setDisplaySize(W, H).setDepth(1700).setAlpha(0).setScrollFactor(0);
    this.flash = this.add.image(W / 2, H + 40, 'flash').setDepth(1650).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD).setScale(2.4, 1.6).setScrollFactor(0);
    this.applyPosition();
    this.layoutCover();

    this.input.mouse?.disableContextMenu();
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);

    // Escritorio: mantener Espacio o Mayúsculas para cubrirse.
    const keys = ['SPACE', 'SHIFT'].map((k) => this.input.keyboard?.addKey(k)).filter((k): k is Phaser.Input.Keyboard.Key => !!k);
    for (const key of keys) {
      key.on('down', () => this.startCover('key'));
      key.on('up', () => {
        if (!keys.some((k) => k.isDown)) this.endCover('key');
      });
    }
    // Escritorio: W o flecha arriba para avanzar.
    const advKeys = ['W', 'UP'].map((k) => this.input.keyboard?.addKey(k)).filter((k): k is Phaser.Input.Keyboard.Key => !!k);
    for (const key of advKeys) key.on('down', () => this.requestAdvance());
    keys.push(...advKeys);

    const onBegin = () => this.begin();
    const onBlur = () => this.releaseCover();
    this.game.events.on('lo:begin', onBegin);
    this.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
      this.input.off(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
      this.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
      this.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);
      for (const key of keys) {
        key.removeAllListeners();
        this.input.keyboard?.removeKey(key, true);
      }
      this.game.events.off('lo:begin', onBegin);
      this.game.events.off(Phaser.Core.Events.BLUR, onBlur);
      for (const e of this.enemies) e.destroy();
      for (const p of this.projectiles) p.destroy();
      this.enemies = [];
      this.projectiles = [];
      this.sfx.stopAmbient();
    });

    this.emitHud(true);
    if (this.registry.get('autostart')) this.begin();
  }

  /**
   * Pausa propia (no la de Phaser): congela simulación, reloj e interpolaciones
   * pero mantiene la escena viva, de modo que reiniciar nunca la deja detenida.
   */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.time.paused = paused;
    if (paused) {
      this.releaseCover();
      this.tweens.pauseAll();
    } else this.tweens.resumeAll();
  }

  /** Arranca la partida (desde la pantalla de título o tras reiniciar). */
  private begin(): void {
    if (this.phase !== 'idle') return;
    this.sfx.startAmbient();
    this.startBreak(900);
  }

  private get active(): boolean {
    return !this.paused && (this.phase === 'spawning' || this.phase === 'break');
  }

  private startBreak(ms: number): void {
    this.phase = 'break';
    this.breakUntil = this.elapsed + ms;
  }

  private startWave(): void {
    this.wave += 1;
    const plan = planWave(this.wave);
    this.queue = [...plan.spawns];
    this.waveSpeed = plan.speedMultiplier;
    this.spawnedThisWave = 0;
    this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    this.phase = 'spawning';
    this.sfx.waveStart();
    this.events$.emit('wave', { wave: this.wave });
    const sub = SUBTITLES[this.wave];
    if (sub) this.events$.emit('subtitle', { text: sub, ms: 4200 });
    this.emitHud(true);
  }

  update(_time: number, deltaMs: number): void {
    if (this.paused) return;
    // Se limita el paso para que una pestaña en segundo plano no provoque saltos.
    const dt = Math.min(deltaMs, 50);
    this.fogFar.tilePositionX += dt * 0.012;
    this.fogNear.tilePositionX -= dt * 0.02;
    if (this.phase === 'idle' || this.phase === 'over') return;
    this.elapsed += dt;
    const now = this.elapsed;
    if (this.phase === 'moving') return;

    stepCover(this.cover, dt);
    this.layoutCover();
    if (stepReload(this.mag, this.cover, dt)) this.sfx.reload();

    if (this.phase === 'break' && now >= this.breakUntil) {
      this.canAdvance = false;
      this.startWave();
    }

    if (this.phase === 'spawning') {
      while (this.queue.length && now >= this.nextSpawnAt && this.aliveCount() < GAME_CONFIG.waves.maxAlive) {
        // Si ya hay demasiados lanzadores, el siguiente llega como caminante.
        const order = this.queue.shift()!;
        if (order.kind === 'thrower' && this.countKind('thrower') >= GAME_CONFIG.waves.maxThrowers) order.kind = 'walker';
        this.spawn(order);
        this.nextSpawnAt = now + (this.queue[0]?.delayMs ?? 0);
      }
      if (!this.queue.length && this.aliveCount() === 0 && this.projectiles.length === 0) {
        // Oleada despejada: si queda una cobertura por delante, se ofrece avanzar.
        if (this.positionIdx < POSITIONS.length - 1) {
          this.canAdvance = true;
          this.startBreak(ADV.offerMs);
          this.events$.emit('subtitle', { text: 'Despejado. Puedes avanzar a la siguiente cobertura: desliza hacia arriba o pulsa «Avanzar».', ms: 3600 });
        } else this.startBreak(GAME_CONFIG.waves.breakMs);
      }
    }

    let damage = 0;
    for (const e of this.enemies) {
      const step = e.update(dt, now);
      damage += step.damage;
      if (step.windup) this.onWindup(e);
      if (step.release) this.launch(e, step.release.distance, step.release.lane);
    }
    this.enemies = this.enemies.filter((e) => e.state !== 'dead');

    for (const p of this.projectiles) {
      if (p.update(dt)) this.arrive(p);
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
    if (damage > 0 && this.takeDamage(damage) > 0) this.lungeFlash();

    if (now >= this.nextGroanAt && this.enemies.length) {
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (e.alive) this.sfx.groan(e.distance / GAME_CONFIG.spawn.farDistance, this.panFor(e.sprite.x), e.kind === 'brute' ? 0.75 : e.kind === 'runner' ? 1.25 : 1);
      this.nextGroanAt = now + 1400 + Math.random() * 2200;
    }

    // Con poca vida, la viñeta roja late.
    if (this.player.hp > 0 && this.player.hp <= 30 && !this.tweens.isTweening(this.hurtVignette)) {
      this.hurtVignette.setAlpha(0.28 + 0.12 * Math.sin(now / 260));
    }
    this.emitHud();
  }

  // ---------- Cobertura ----------

  private startCover(owner: number | 'key'): void {
    if (!this.active || this.coverOwner !== null) return;
    this.coverOwner = owner;
    this.cover.held = true;
    if (!this.usedCover) this.usedCover = true;
    this.sfx.cover(true);
    this.emitHud(true);
  }

  private endCover(owner: number | 'key'): void {
    if (this.coverOwner !== owner) return;
    this.releaseCover();
  }

  private releaseCover(): void {
    if (this.coverOwner === null) return;
    this.coverOwner = null;
    this.cover.held = false;
    this.sfx.cover(false);
    this.emitHud(true);
  }

  /** Barrera, oscurecimiento y leve descenso de la cámara según el progreso de la cobertura. */
  private layoutCover(): void {
    const e = Phaser.Math.Easing.Sine.InOut(this.cover.t);
    const top = Phaser.Math.Linear(CV.peekTop, CV.coverTop, e);
    const scale = Phaser.Math.Linear(1, COVER_SCALE, e);
    this.barrier.setScale(scale).setPosition(W / 2, top);
    const bottom = top + this.barrier.displayHeight - 4;
    this.barrierBase.setPosition(W / 2, bottom).setSize(W * 2, Math.max(0, H - bottom + 60));
    this.coverDim.setFillStyle(0x05070a, 0.32 * e);
    this.cameras.main.setScroll(0, 34 * e);
  }

  // ---------- Avance entre coberturas ----------

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    // Deslizar hacia arriba desde la barrera = avanzar (si se ofrece).
    if (this.canAdvance && this.coverOwner === pointer.id && pointer.isDown && pointer.downY - pointer.y >= ADV.swipePx) {
      this.requestAdvance();
    }
  }

  /** Avanza a la siguiente cobertura si se está ofreciendo (entre oleadas). */
  requestAdvance(): void {
    if (!this.canAdvance || this.phase !== 'break' || this.paused) return;
    this.canAdvance = false;
    this.releaseCover();
    this.cover.t = 0;
    this.phase = 'moving';
    this.emitHud(true);
    const from = POSITIONS[this.positionIdx];
    const to = POSITIONS[this.positionIdx + 1];
    const steps = 6;
    for (let i = 0; i < steps; i++) this.time.delayedCall(80 + i * (ADV.transitionMs / steps), () => this.sfx.step());
    let swapped = false;
    const prog = { k: 0 };
    this.tweens.add({
      targets: prog,
      k: 1,
      duration: ADV.transitionMs,
      ease: 'Sine.InOut',
      onUpdate: () => {
        const k = prog.k;
        this.bg.setScale(Phaser.Math.Linear(from.zoom, to.zoom, k));
        this.cameras.main.setScroll(0, Math.sin(k * Math.PI * steps) * 7);
        // La barrera queda atrás y aparece la nueva cobertura.
        if (k < 0.4) this.barrier.setY(Phaser.Math.Linear(CV.peekTop, H + 30, k / 0.4));
        else if (k > 0.7) {
          if (!swapped) {
            swapped = true;
            this.positionIdx += 1;
            this.applyPosition();
          }
          this.barrier.setY(Phaser.Math.Linear(H + 30, CV.peekTop, (k - 0.7) / 0.3));
        }
        this.barrierBase.setPosition(W / 2, this.barrier.y + this.barrier.displayHeight - 4);
      },
      onComplete: () => this.arriveAtPosition(),
    });
  }

  private arriveAtPosition(): void {
    const pos = POSITIONS[this.positionIdx];
    this.reached = Math.max(this.reached, this.positionIdx + 1);
    this.cameras.main.setScroll(0, 0);
    this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + pos.heal);
    this.mag = fullMagazine();
    if (this.player.hp > 30) this.hurtVignette.setAlpha(0);
    this.sfx.pickup();
    const mult = pos.scoreMult.toLocaleString('es-ES');
    this.events$.emit('subtitle', {
      text: `${pos.name}. Suministros: +${pos.heal} de salud y cargador lleno. Puntos ×${mult}; aquí aparecen más cerca.`,
      ms: 4000,
    });
    this.phase = 'break';
    this.breakUntil = this.elapsed + 1600;
    this.layoutCover();
    this.emitHud(true);
  }

  /** Aspecto de la cobertura y encuadre de la posición actual. */
  private applyPosition(): void {
    const pos = POSITIONS[this.positionIdx];
    this.barrier.setFlipX(pos.flip).setTint(pos.tint);
    this.bg.setScale(pos.zoom);
  }

  /** Fogonazo a pantalla completa del infectado que se te echa encima. */
  private lungeFlash(): void {
    if (this.elapsed - this.lastLungeAt < GAME_CONFIG.lunge.minGapMs) return;
    this.lastLungeAt = this.elapsed;
    this.lunges += 1;
    this.tweens.killTweensOf(this.lunge);
    const sx = W / this.lunge.width;
    const sy = H / this.lunge.height;
    this.lunge.setAlpha(0.92).setScale(sx * 1.1, sy * 1.1);
    this.tweens.add({ targets: this.lunge, alpha: 0, scaleX: sx, scaleY: sy, duration: GAME_CONFIG.lunge.showMs, ease: 'Quad.easeIn' });
  }

  // ---------- Lanzador y objetos ----------

  private onWindup(e: Infected): void {
    this.windups += 1;
    this.sfx.windup(this.panFor(e.sprite.x));
    if (!this.shownThrowHint) {
      this.shownThrowHint = true;
      this.events$.emit('subtitle', { text: '¡Va a lanzar algo! Mantén pulsada la barrera para cubrirte… o derríbalo antes.', ms: 4200 });
    }
  }

  private launch(e: Infected, distance: number, lane: number): void {
    this.throws += 1;
    this.projectiles.push(new Projectile(this, distance, lane));
    this.sfx.whoosh(this.panFor(e.sprite.x));
  }

  private arrive(p: Projectile): void {
    const dmg = projectileDamage(this.cover);
    if (dmg === 0) {
      this.blocked += 1;
      this.sfx.block();
      this.cameras.main.shake(120, 0.006);
      this.debris.explode(18, Phaser.Math.Clamp(p.x, 80, W - 80), this.barrier.y + 18);
    } else {
      this.debris.explode(10, W / 2, H * 0.55);
      this.takeDamage(dmg);
    }
    p.destroy();
  }

  // ---------- Disparo ----------

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.active) return;
    // Mantener pulsada la barrera (o el botón derecho) = cubrirse. Nunca dispara.
    if (pointer.y >= CV.zoneTop || pointer.rightButtonDown()) {
      this.startCover(pointer.id);
      return;
    }
    if (!canShootFromCover(this.cover)) return;
    const now = this.elapsed;
    if (!canFire(this.lastShotAt, now)) return;
    this.lastShotAt = now;
    if (!spendRound(this.mag)) {
      this.sfx.dryFire();
      this.ammoHint(true);
      return;
    }
    this.shots += 1;
    const x = pointer.worldX;
    const y = pointer.worldY;
    const pan = this.panFor(x);
    this.sfx.shot(pan * 0.4);
    this.muzzle();
    if (this.mag.rounds === 0) this.ammoHint(false);

    // Un objeto en el aire está delante de todo: se puede derribar.
    if (GAME_CONFIG.projectile.shootable) {
      const proj = this.projectiles.find((p) => p.progress > 0.08 && Phaser.Math.Distance.Between(p.x, p.y, x, y) <= p.radius + 18);
      if (proj) {
        this.hits += 1;
        this.blocked += 1;
        this.score += Math.round(50 * POSITIONS[this.positionIdx].scoreMult);
        this.sfx.shatter(pan);
        this.debris.explode(14, proj.x, proj.y - this.cameras.main.scrollY);
        this.reticle(x, y, true, false);
        proj.destroy();
        this.projectiles = this.projectiles.filter((p) => !p.done);
        this.emitHud(true);
        return;
      }
    }

    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const result = resolveShot(targets, x, y);
    if (!result) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      this.reticle(x, y, false, false);
      this.emitHud(true);
      return;
    }
    const enemy = this.enemies.find((e) => e.id === result.targetId)!;
    this.hits += 1;
    if (result.headshot) this.headshots += 1;
    const died = enemy.hit(result.damage, now);
    this.sfx.hit(result.headshot, pan);
    this.bloodFx(x, y, result.headshot, enemy.sprite.displayHeight);
    this.reticle(x, y, true, result.headshot);
    if (died) {
      this.kills += 1;
      this.score += Math.round(enemy.stats.score * (result.headshot ? 2 : 1) * POSITIONS[this.positionIdx].scoreMult);
      this.time.delayedCall(60, () => this.sfx.kill(pan));
    }
    this.emitHud(true);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    this.endCover(pointer.id);
  }

  private ammoHint(empty: boolean): void {
    if (this.elapsed < this.nextAmmoHintAt) return;
    this.nextAmmoHintAt = this.elapsed + 5000;
    this.events$.emit('subtitle', {
      text: empty ? 'Sin balas. Mantén pulsada la barrera para recargar.' : 'Cargador vacío: cúbrete para recargar.',
      ms: 2600,
    });
  }

  private muzzle(): void {
    this.flash.setAlpha(0.55);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({ targets: this.flash, alpha: 0, duration: 110 });
    this.cameras.main.shake(70, 0.0025);
  }

  private bloodFx(x: number, y: number, head: boolean, targetH: number): void {
    const size = Phaser.Math.Clamp(targetH / 500, 0.5, 2.2);
    this.blood.setParticleScale(size * (head ? 0.75 : 0.55), size * 0.1);
    this.blood.explode(head ? 22 : 12, x, y);
  }

  private missFx(x: number, y: number): void {
    const d = groundDistanceAt(y);
    const size = d ? Phaser.Math.Clamp(project(d, 0).pxPerMeter / 190, 0.25, 2.5) : 0.4;
    this.dust.setParticleScale(0.4 * size, 0.9 * size);
    this.dust.explode(d ? 10 : 5, x, y);
  }

  /** Mira breve en el punto del disparo; en acierto, marcas en aspa (rojas si es a la cabeza). */
  private reticle(x: number, y: number, hit: boolean, head: boolean): void {
    const g = this.add.graphics().setDepth(1800);
    const color = head ? 0xff4a3d : hit ? 0xffffff : 0xc9c4b8;
    g.lineStyle(3, color, hit ? 1 : 0.6);
    if (hit) {
      const a = 9;
      const b = head ? 22 : 18;
      g.lineBetween(x - b, y - b, x - a, y - a);
      g.lineBetween(x + b, y - b, x + a, y - a);
      g.lineBetween(x - b, y + b, x - a, y + a);
      g.lineBetween(x + b, y + b, x + a, y + a);
    } else {
      g.strokeCircle(x, y, 13);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: hit ? 260 : 200, delay: 60, onComplete: () => g.destroy() });
  }

  // ---------- Daño y fin ----------

  private takeDamage(damage: number): number {
    const applied = hurtPlayer(this.player, damage, this.elapsed);
    if (!applied) return 0;
    this.sfx.hurt();
    this.cameras.main.shake(180, 0.012);
    this.tweens.killTweensOf(this.hurtVignette);
    this.hurtVignette.setAlpha(0.95);
    this.tweens.add({ targets: this.hurtVignette, alpha: this.player.hp <= 30 ? 0.3 : 0, duration: 650, ease: 'Quad.easeOut' });
    this.events$.emit('hurt', { damage: applied, hp: this.player.hp });
    this.emitHud(true);
    if (this.player.hp <= 0) this.gameOver();
    return applied;
  }

  private gameOver(): void {
    this.phase = 'over';
    this.queue = [];
    this.canAdvance = false;
    this.releaseCover();
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
    this.sfx.stopAmbient();
    this.sfx.gameOver();
    this.cameras.main.shake(400, 0.02);
    this.tweens.add({ targets: this.hurtVignette, alpha: 0.85, duration: 600 });
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    } catch {
      /* almacenamiento no disponible */
    }
    const newBest = this.score > best;
    if (newBest) {
      best = this.score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* sin almacenamiento: se ignora */
      }
    }
    this.events$.emit('subtitle', null);
    this.events$.emit('gameOver', {
      score: this.score,
      wave: this.wave,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      reached: this.reached,
      blocked: this.blocked,
      best,
      newBest,
    });
  }

  // ---------- Utilidades ----------

  private spawn(order: SpawnOrder): void {
    this.enemies.push(new Infected(this, order.kind, order.lane, this.waveSpeed, POSITIONS[this.positionIdx].spawnDistance));
    this.spawnedThisWave += 1;
    this.emitHud(true);
  }

  private aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  private countKind(kind: InfectedKind): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive && e.kind === kind) n++;
    return n;
  }

  private panFor(x: number): number {
    return Phaser.Math.Clamp((x - W / 2) / (W / 2), -1, 1) * 0.7;
  }

  /** Envía el HUD solo cuando cambia algo visible (evita renders de React en cada fotograma). */
  private emitHud(force = false): void {
    const threat = !isProtected(this.cover) && (this.projectiles.length > 0 || this.enemies.some((e) => e.alive && e.windingUp));
    const hud: HudState = {
      hp: this.player.hp,
      maxHp: GAME_CONFIG.player.maxHp,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      alive: this.aliveCount(),
      ammo: this.mag.rounds,
      magazine: GAME_CONFIG.weapon.magazine,
      covered: this.cover.held,
      reloading: this.cover.t >= 1 && this.mag.rounds < GAME_CONFIG.weapon.magazine,
      threat,
      coverHint: !this.usedCover,
      canAdvance: this.canAdvance && this.phase === 'break',
      moving: this.phase === 'moving',
      position: this.positionIdx,
      positionName: POSITIONS[this.positionIdx].name,
      multiplier: POSITIONS[this.positionIdx].scoreMult,
    };
    const key = JSON.stringify(hud);
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.events$?.emit('hud', hud);
  }

  // ---------- Pruebas ----------

  /** Solo pruebas: aplica daño directo para llegar rápido al fin de partida. */
  debugDamage(amount: number): void {
    this.player.lastHurtAt = -Infinity;
    this.takeDamage(amount);
  }

  /** Solo pruebas: elimina a los infectados y la cola para despejar la oleada. */
  debugClearWave(): void {
    this.queue = [];
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
  }

  /** Solo pruebas: hace aparecer un infectado a una distancia dada. */
  debugSpawn(kind: InfectedKind, distance: number, lane = 0): void {
    const e = new Infected(this, kind, lane, 1);
    e.distance = distance;
    this.enemies.push(e);
  }

  /** Estado para pruebas automatizadas. */
  stats(): PlayStats {
    return {
      phase: this.phase,
      paused: this.paused,
      wave: this.wave,
      hp: this.player.hp,
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      alive: this.aliveCount(),
      pendingSpawns: this.queue.length,
      spawnedThisWave: this.spawnedThisWave,
      elapsed: this.elapsed,
      creates: createCount,
      ammo: this.mag.rounds,
      cover: this.cover.t,
      coverHeld: this.cover.held,
      projectiles: this.projectiles.length,
      blocked: this.blocked,
      windups: this.windups,
      throws: this.throws,
      position: this.positionIdx,
      canAdvance: this.canAdvance,
      lunges: this.lunges,
    };
  }

  /** Cajas de impacto actuales en coordenadas del lienzo (para pruebas). */
  targets() {
    return this.enemies.filter((e) => e.alive).map((e) => ({ ...e.target(), kind: e.kind, state: e.state, windingUp: e.windingUp }));
  }

  /** Objetos en el aire (para pruebas). */
  projectilesInfo() {
    return this.projectiles.map((p) => ({ id: p.id, x: p.x, y: p.y, r: p.radius, progress: p.progress }));
  }
}
