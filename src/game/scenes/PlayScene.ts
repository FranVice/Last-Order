import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind } from '../config';
import type { Emitter, GameEvents, HudState } from '../bridge';
import type { Sfx } from '../audio/Sfx';
import { Infected } from '../entities/Infected';
import { Crow } from '../entities/Crow';
import { Projectile } from '../entities/Projectile';
import { RewardBalloon } from '../entities/RewardBalloon';
import { claim, createRewardTrack, maybeSpawn, nextThreshold, stepBalloon, type Reward, type RewardTrack } from '../systems/rewards';
import { hurtPlayer, resolveShot, type PlayerState } from '../systems/combat';
import { canShootFromCover, isProtected, projectileDamage, stepCover, type CoverState } from '../systems/cover';
import {
  addPower,
  addReserve,
  bulletDamage,
  pelletDamage,
  canKnife,
  canReload,
  createArsenal,
  gunSpec,
  knifeTarget,
  nextGun,
  unlockSmg,
  pelletPoints,
  resetActions,
  shotgunFalloff,
  startReload,
  switchGun,
  tickArsenal,
  tryFire,
  spendKnife,
  type Arsenal,
} from '../systems/weapons';
import { MISSION_1, MISSION_2, type Mission, type MissionSpawn } from '../mission';
import { groundDistanceAt, project } from '../systems/perspective';

type Phase = 'idle' | 'break' | 'spawning' | 'moving' | 'over';
type Enemy = Infected | Crow;
const PC = GAME_CONFIG.patio;
const PATIO_COVER_NAME = 'Murete del patio';

const BEST_KEY = 'lastorder.best';
const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
const CV = GAME_CONFIG.cover;
const WC = GAME_CONFIG.weapons;
const LG = GAME_CONFIG.lunge;
/** Escala de la barrera a cubierto (está mucho más cerca de los ojos). */
const COVER_SCALE = 1.9;
const ADV = GAME_CONFIG.advance;
const POSITIONS = ADV.positions;
/** Tras empezar la partida, se ignora la entrada un instante (el toque que cerró la intro no dispara). */
const INPUT_ARM_MS = 450;

export interface PlayStats {
  phase: Phase;
  paused: boolean;
  wave: number;
  totalWaves: number;
  hp: number;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  alive: number;
  pendingSpawns: number;
  spawnedThisWave: number;
  spawnedTotal: number;
  elapsed: number;
  creates: number;
  weapon: string;
  mag: number;
  reserve: number;
  shotgunMag: number;
  shotgunReserve: number;
  reloading: boolean;
  knifeReady: boolean;
  knifeHits: number;
  knifeMisses: number;
  knifeKills: number;
  interrupts: number;
  strikes: number;
  hitFrames: number;
  overlay: { prep: number; hit: number; recover: number };
  cover: number;
  coverHeld: boolean;
  coverOwner: number | 'key' | 'button' | null;
  projectiles: number;
  blocked: number;
  windups: number;
  throws: number;
  position: number;
  canAdvance: boolean;
  introAudio: number;
  missionId: string;
  smgUnlocked: boolean;
  damageLevel: number;
  smgMag: number;
  smgReserve: number;
  pistolMag: number;
  pistolReserve: number;
  firing: boolean;
  crowDives: number;
  crowBlocked: number;
  crowsAttacking: number;
  killsByKind: Record<string, number>;
  balloon: boolean;
}

let createCount = 0;

export class PlayScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private queue: MissionSpawn[] = [];
  private phase: Phase = 'idle';
  private wave = 0;
  private nextSpawnAt = 0;
  private breakUntil = 0;
  private spawnedThisWave = 0;
  private spawnedTotal = 0;
  private elapsed = 0;
  private inputArmedAt = 0;
  private player: PlayerState = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
  private cover: CoverState = { held: false, t: 0 };
  private arsenal: Arsenal = createArsenal();
  /** Quién mantiene la cobertura: id de puntero, 'key' o null. */
  private coverOwner: number | 'key' | 'button' | null = null;
  private usedCover = false;
  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private headshots = 0;
  private knifeHits = 0;
  private knifeMisses = 0;
  private knifeKills = 0;
  private interrupts = 0;
  private strikes = 0;
  private hitFrames = 0;
  private blocked = 0;
  private windups = 0;
  private throws = 0;
  private nextGroanAt = 0;
  private nextAmmoHintAt = 0;
  private shownThrowHint = false;
  private shownKnifeHint = false;
  private paused = false;
  private lastHudKey = '';
  private positionIdx = 0;
  private reached = 1;
  private canAdvance = false;
  /** 0 = barrera oculta (menú / intro), 1 = en su sitio. */
  private barrierShown = 0;
  /** Fin del fotograma de golpe/retirada en curso (no se superponen). */
  private overlayUntil = 0;
  /** Solo pruebas: no empezar oleadas nuevas. */
  private holdWaves = false;

  private bg!: Phaser.GameObjects.Image;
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
  private lungePrep!: Phaser.GameObjects.Image;
  private lungeHit!: Phaser.GameObjects.Image;
  private lungeRecover!: Phaser.GameObjects.Image;

  constructor() {
    super('Play');
  }

  private mission: Mission = MISSION_1;
  private balloon: RewardBalloon | null = null;
  private rewards: RewardTrack = createRewardTrack();
  private firingPointer: Phaser.Input.Pointer | null = null;
  /** Cuervos: no empieza otro aviso de picado antes de este instante. */
  private nextDiveAt = 0;
  private crowDives = 0;
  private crowBlocked = 0;
  private acidShot = 0;
  private reloadId = 0;
  private doorGlow: Phaser.GameObjects.Image | null = null;
  private killsByKind: Record<string, number> = {};

  get missionId(): Mission['id'] {
    return this.mission.id;
  }

  init(data: { autostart?: boolean; missionId?: Mission['id'] }): void {
    this.mission = data?.missionId === 'm2' ? MISSION_2 : MISSION_1;
    this.balloon = null;
    this.holdWaves = false;
    this.rewards = createRewardTrack();
    this.firingPointer = null;
    this.nextDiveAt = 0;
    this.crowDives = this.crowBlocked = this.acidShot = 0;
    this.reloadId = 0;
    this.doorGlow = null;
    this.killsByKind = {};
    // Estado limpio en cada (re)inicio: nada se arrastra de la partida anterior.
    this.enemies = [];
    this.projectiles = [];
    this.queue = [];
    this.phase = 'idle';
    this.wave = 0;
    this.nextSpawnAt = 0;
    this.breakUntil = 0;
    this.spawnedThisWave = 0;
    this.spawnedTotal = 0;
    this.elapsed = 0;
    this.inputArmedAt = 0;
    this.player = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
    this.cover = { held: false, t: 0 };
    this.arsenal = createArsenal();
    this.coverOwner = null;
    this.usedCover = false;
    this.score = this.kills = this.shots = this.hits = this.headshots = 0;
    this.knifeHits = this.knifeMisses = this.knifeKills = this.interrupts = this.strikes = this.hitFrames = 0;
    this.blocked = this.windups = this.throws = 0;
    this.nextGroanAt = 0;
    this.nextAmmoHintAt = 0;
    this.shownThrowHint = false;
    this.shownKnifeHint = false;
    this.paused = false;
    this.lastHudKey = '';
    this.positionIdx = 0;
    this.reached = 1;
    this.canAdvance = false;
    this.barrierShown = 0;
    this.overlayUntil = 0;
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
    this.cameras.main.resetFX();
    const patio = this.missionId === 'm2';
    // En el patio la niebla es azulada: los infectados lejanos se funden en ella.
    Infected.fog = Phaser.Display.Color.ValueToColor(patio ? 0x55667e : 0x6f7880);
    // Mismo encuadre que el último fotograma de la introducción. Se amplía desde
    // el punto de fuga al avanzar entre coberturas.
    const V = GAME_CONFIG.view;
    this.bg = this.add.image(V.vanishX, V.horizonY, this.missionId === 'm2' ? 'bg-patio' : 'bg').setOrigin(V.vanishX / W, V.horizonY / H).setDepth(-100);

    // Niebla: la lejana tapa a los que aún están a más de ~24 m (salen de ella).
    this.fogFar = this.add.tileSprite(W / 2, V.horizonY + 10, W, 260, 'fog').setAlpha(0.7).setDepth(1000 - 24 * 10);
    this.fogNear = this.add.tileSprite(W / 2, V.horizonY + 120, W, 360, 'fog').setAlpha(0.28).setDepth(1000 - 9 * 10).setScale(1, 0.8);
    this.fogNear.tilePositionX = 300;
    if (patio) {
      // Niebla azul, más baja, y luz ámbar en la entrada de la casa.
      this.fogFar.setTint(0x6d85aa).setAlpha(0.5).setY(V.horizonY + 40);
      this.fogNear.setTint(0x7f95b8).setAlpha(0.2);
      this.doorGlow = this.add.image(282, 545, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffa040).setAlpha(0.5).setScale(1.5, 1.2).setDepth(-90);
    }

    // Llovizna fina.
    this.add
      .particles(0, -30, 'drop', {
        x: { min: -80, max: W + 80 },
        lifespan: 900,
        speedY: { min: 1500, max: 1900 },
        speedX: { min: -160, max: -110 },
        scaleY: { min: 0.6, max: 1.2 },
        alpha: patio ? { start: 0.26, end: 0.07 } : { start: 0.18, end: 0.05 },
        tint: patio ? 0xb4c6dc : 0xbfd0dc,
        quantity: patio ? 3 : 2,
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
    this.barrier = this.add.image(W / 2, H + 30, 'cover').setOrigin(0.5, 0).setDepth(1550).setScrollFactor(0);
    this.barrierBase = this.add.rectangle(W / 2, H, W * 2, 10, 0x1d1c1a).setOrigin(0.5, 0).setDepth(1549).setScrollFactor(0);

    // Ataque físico en primera persona: tres capas que nunca se superponen dos veces.
    const full = (key: string, depth: number) => this.add.image(W / 2, H / 2, key).setDisplaySize(W, H).setDepth(depth).setAlpha(0).setScrollFactor(0);
    this.lungePrep = full('lunge-prep', 1685);
    this.lungeRecover = full('lunge-recover', 1688);
    this.lungeHit = full('lunge-hit', 1690);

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

    // Escritorio: Espacio/Mayús = cubrirse; W/↑ = avanzar; Q = cambiar arma; R = recargar; F/E = cuchillo.
    const keys: Phaser.Input.Keyboard.Key[] = [];
    const bind = (names: string[], down: () => void, up?: () => void) => {
      for (const n of names) {
        const k = this.input.keyboard?.addKey(n);
        if (!k) continue;
        k.on('down', down);
        if (up) k.on('up', up);
        keys.push(k);
      }
    };
    const coverKeys = ['SPACE', 'SHIFT'];
    bind(coverKeys, () => this.startCover('key'), () => {
      if (!keys.some((k) => coverKeys.some((n) => k.keyCode === Phaser.Input.Keyboard.KeyCodes[n as 'SPACE']) && k.isDown)) this.endCover('key');
    });
    bind(['W', 'UP'], () => this.requestAdvance());
    bind(['Q', 'TAB'], () => this.switchWeapon());
    bind(['R'], () => this.reload());
    bind(['F', 'E'], () => this.knife());

    const onBegin = () => this.begin();
    const onBlur = () => {
      this.firingPointer = null;
      this.releaseCover();
    };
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
      this.balloon?.destroy();
      this.balloon = null;
      this.rewards = createRewardTrack();
      resetActions(this.arsenal);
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
      this.firingPointer = null;
      this.releaseCover();
      this.tweens.pauseAll();
    } else this.tweens.resumeAll();
  }

  /**
   * Arranca la misión (tras la intro, al saltarla o al reiniciar): siempre el
   * mismo estado inicial y una sola vez por escena.
   */
  begin(): void {
    if (this.phase !== 'idle') return;
    this.sfx.startAmbient();
    this.inputArmedAt = this.elapsed + INPUT_ARM_MS;
    // La barrera sube a su sitio: el jugador toma posición.
    this.tweens.add({ targets: this, barrierShown: 1, duration: 520, ease: 'Quad.easeOut', onUpdate: () => this.layoutCover() });
    this.startWave();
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
    const def = this.mission.waves[this.wave - 1];
    this.queue = def.spawns.map((s) => ({ ...s }));
    this.spawnedThisWave = 0;
    this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    this.phase = 'spawning';
    if (this.wave > 1) this.sfx.waveStart();
    this.events$.emit('wave', { wave: this.wave, total: this.mission.waves.length });
    if (def.tip) this.events$.emit('subtitle', { text: def.tip, ms: 4600 });
    // El primer infectado ya está en la carretera desde el primer instante.
    if (this.wave === 1) this.spawnDue();
    this.emitHud(true);
  }

  private spawnDue(): void {
    const patio = this.missionId === 'm2';
    const maxAlive = patio ? PC.maxAlive : GAME_CONFIG.waves.maxAlive;
    while (this.queue.length && this.elapsed >= this.nextSpawnAt && this.aliveCount() < maxAlive) {
      const next = this.queue[0];
      if (next.kind === 'hopper' && this.countKind('hopper') >= PC.maxHoppers) return;
      if (next.kind === 'crow' && this.countKind('crow') >= PC.maxCrows) return;
      const order = this.queue.shift()!;
      if (order.kind === 'thrower' && this.countKind('thrower') >= GAME_CONFIG.waves.maxThrowers) order.kind = 'walker';
      this.spawn(order);
      this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    }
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
    // A cubierto con el cargador incompleto se recarga solo (respeta la reserva).
    if (this.cover.t >= 1 && canReload(this.arsenal)) this.beginReload();
    const reloaded = tickArsenal(this.arsenal, now);
    if (reloaded) {
      this.sfx.reload();
      this.emitHud(true);
    }
    if (this.doorGlow) this.doorGlow.setAlpha(0.44 + 0.08 * Math.sin(now / 900) + 0.05 * Math.sin(now / 137));

    const pointer = this.firingPointer;
    if (pointer?.isDown && pointer.y < CV.zoneTop && this.arsenal.active === 'smg' &&
        this.arsenal.guns.smg.mag > 0 && canShootFromCover(this.cover) && now >= this.arsenal.nextFireAt) {
      this.fire(pointer.worldX, pointer.worldY);
    }

    this.updateReward(dt);
    if (this.phase === 'break' && now >= this.breakUntil && !this.holdWaves) {
      this.canAdvance = false;
      this.startWave();
    }

    if (this.phase === 'spawning') {
      this.spawnDue();
      if (!this.queue.length && this.aliveCount() === 0 && this.projectiles.length === 0) this.waveCleared();
    }

    // Bandada: un solo cuervo avisa o pica a la vez, con una pausa entre picados.
    let diveFree = now >= this.nextDiveAt && !this.enemies.some((e) => e instanceof Crow && e.attacking);
    for (const e of this.enemies) {
      // Si ya hay un impacto en curso, los demás siguen preparando su embestida.
      const canStrike = now >= this.overlayUntil && now - this.player.lastHurtAt >= GAME_CONFIG.player.hurtGraceMs;
      if (e instanceof Crow) {
        const wasAttacking = e.attacking;
        const cs = e.update(dt, now, canStrike, { canDive: diveFree, sheltered: isProtected(this.cover) });
        if (cs.announce) {
          diveFree = false;
          this.sfx.caw(this.panFor(e.sprite.x), true);
        }
        if (cs.dive) {
          this.crowDives += 1;
          this.sfx.dive(this.panFor(e.sprite.x));
        }
        if (cs.blocked) {
          this.crowBlocked += 1;
          this.blocked += 1;
          this.sfx.block();
          this.cameras.main.shake(110, 0.005);
          this.debris.explode(10, Phaser.Math.Clamp(e.sprite.x, 80, W - 80), this.barrier.y + 18);
        }
        if (cs.damage > 0) {
          this.crowStrike(cs.damage, e.sprite.x);
          if (this.player.hp <= 0) return;
        }
        if (wasAttacking && !e.attacking) this.nextDiveAt = now + PC.crow.gapMs;
        continue;
      }
      const step = e.update(dt, now, canStrike);
      if (step.damage > 0) {
        this.meleeStrike(step.damage);
        if (this.player.hp <= 0) return;
      }
      if (step.prep) this.sfx.meleePrep(this.panFor(e.sprite.x));
      if (step.windup) this.onWindup(e);
      if (e.kind === 'hopper' && step.release) this.sfx.spit(this.panFor(e.sprite.x));
      if (step.release) this.launch(e, step.release.distance, step.release.lane);
    }
    this.enemies = this.enemies.filter((e) => e.state !== 'dead');

    for (const p of this.projectiles) {
      if (p.update(dt)) {
        this.arrive(p);
        if (this.player.hp <= 0) return;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
    this.updatePrepOverlay(now);

    if (now >= this.nextGroanAt && this.enemies.length) {
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (e.alive && e.kind === 'crow') this.sfx.caw(this.panFor(e.sprite.x));
      else if (e.alive) this.sfx.groan(e.distance / GAME_CONFIG.spawn.farDistance, this.panFor(e.sprite.x), e.kind === 'brute' ? 0.75 : e.kind === 'runner' ? 1.25 : e.kind === 'elder' ? 0.65 : 1);
      this.nextGroanAt = now + 1400 + Math.random() * 2200;
    }

    // Con poca vida, la viñeta roja late.
    if (this.player.hp > 0 && this.player.hp <= 30 && !this.tweens.isTweening(this.hurtVignette)) {
      this.hurtVignette.setAlpha(0.28 + 0.12 * Math.sin(now / 260));
    }
    this.emitHud();
  }

  private waveCleared(): void {
    // Suministro al despejar: algo de munición (la reserva sigue siendo limitada).
    const p = addReserve(this.arsenal, 'pistol', this.mission.waveSupply.pistol);
    const s = addReserve(this.arsenal, 'shotgun', this.mission.waveSupply.shotgun);
    if (this.wave >= this.mission.waves.length) {
      this.complete();
      return;
    }
    const smg = this.arsenal.smgUnlocked ? addReserve(this.arsenal, 'smg', PC.supply.smg) : 0;
    if (p || s || smg) this.sfx.pickup();
    if (this.missionId === 'm2') {
      const before = this.player.hp;
      this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + PC.waveHeal);
      if (this.player.hp > 30) this.hurtVignette.setAlpha(0);
      this.startBreak(PC.breakMs);
      const parts = [`+${p} balas`, `+${s} cartuchos`];
      if (smg) parts.push(`+${smg} de metralleta`);
      const healed = Math.round(this.player.hp - before);
      if (healed > 0) parts.push(`+${healed} de salud`);
      this.events$.emit('subtitle', { text: `Oleada ${this.wave} superada. ${parts.join(', ')}. Recarga ahora.`, ms: 3000 });
    } else if (this.positionIdx < POSITIONS.length - 1) {
      this.canAdvance = true;
      this.startBreak(ADV.offerMs);
      this.events$.emit('subtitle', { text: `Despejado. Recoges munición (+${p} pistola, +${s} escopeta). Puedes avanzar: desliza hacia arriba o pulsa «Avanzar».`, ms: 4200 });
    } else {
      this.startBreak(GAME_CONFIG.waves.breakMs);
      if (p || s) this.events$.emit('subtitle', { text: `Despejado. Recoges munición (+${p} pistola, +${s} escopeta).`, ms: 2600 });
    }
    this.emitHud(true);
  }

  // ---------- Cobertura ----------

  toggleCover(): void {
    if (this.coverOwner === 'button') this.endCover('button');
    else this.startCover('button');
  }

  private startCover(owner: number | 'key' | 'button'): void {
    if (!this.active || this.coverOwner !== null) return;
    this.firingPointer = null;
    this.coverOwner = owner;
    this.cover.held = true;
    if (!this.usedCover) this.usedCover = true;
    this.sfx.cover(true);
    this.emitHud(true);
  }

  private endCover(owner: number | 'key' | 'button'): void {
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
    const hidden = H + 30;
    const scale = Phaser.Math.Linear(1, COVER_SCALE, e);
    this.barrier.setScale(scale).setPosition(W / 2, Phaser.Math.Linear(hidden, top, this.barrierShown));
    const bottom = this.barrier.y + this.barrier.displayHeight - 4;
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
    const p = addReserve(this.arsenal, 'pistol', ADV.pistolAmmo);
    const s = addReserve(this.arsenal, 'shotgun', ADV.shells);
    if (this.player.hp > 30) this.hurtVignette.setAlpha(0);
    this.sfx.pickup();
    const mult = pos.scoreMult.toLocaleString('es-ES');
    this.events$.emit('subtitle', {
      text: `${pos.name}. Suministros: +${pos.heal} de salud, +${p} balas, +${s} cartuchos. Puntos ×${mult}; aquí aparecen más cerca.`,
      ms: 4200,
    });
    this.phase = 'break';
    this.breakUntil = this.elapsed + 1600;
    this.layoutCover();
    this.emitHud(true);
  }

  private applyPosition(): void {
    const pos = POSITIONS[this.positionIdx];
    this.barrier.setFlipX(pos.flip).setTint(pos.tint);
    this.bg.setScale(pos.zoom);
  }

  // ---------- Ataque físico en primera persona ----------

  /** Preparación: el primer panel aparece tenue según la embestida más avanzada. */
  private updatePrepOverlay(now: number): void {
    let prep = 0;
    for (const e of this.enemies) if (e.kind !== 'crow') prep = Math.max(prep, e.meleePrep(now) ?? 0);
    const busy = now < this.overlayUntil;
    const target = busy ? 0 : prep * LG.prepAlpha;
    // Si el cuchillo interrumpe la embestida, desaparece al instante.
    const a = this.lungePrep.alpha;
    this.lungePrep.setAlpha(target < a ? target : a + (target - a) * 0.25);
  }

  /** Golpe completado: daño, sonido, imagen central y efecto desde el mismo evento. */
  private meleeStrike(damage: number): void {
    const applied = this.takeDamage(damage, true);
    if (!applied) return;
    this.strikes += 1;
    this.sfx.meleeStrike();
    this.hitFrames += 1;
    this.overlayUntil = this.elapsed + LG.hitMs + LG.recoverMs;
    const sx = W / this.lungeHit.width;
    const sy = H / this.lungeHit.height;
    this.tweens.killTweensOf([this.lungeHit, this.lungeRecover]);
    this.lungePrep.setAlpha(0);
    this.lungeHit.setAlpha(0.94).setScale(sx * 1.08, sy * 1.08);
    this.tweens.add({ targets: this.lungeHit, scaleX: sx, scaleY: sy, duration: LG.hitMs, ease: 'Quad.easeOut' });
    // Retirada: el tercer panel lleva de vuelta a la vista normal.
    this.time.delayedCall(LG.hitMs, () => {
      this.lungeRecover.setAlpha(0.7);
      this.tweens.add({ targets: this.lungeHit, alpha: 0, duration: 120 });
      this.tweens.add({ targets: this.lungeRecover, alpha: 0, duration: LG.recoverMs, ease: 'Quad.easeIn' });
    });
    if (this.player.hp <= 0) this.finish('dead');
  }

  /** Golpe de un cuervo en picado: arañazo, plumas y sacudida (sin el fotograma de embestida). */
  private crowStrike(damage: number, x: number): void {
    const applied = this.takeDamage(damage, true);
    if (!applied) return;
    this.strikes += 1;
    this.sfx.meleeStrike();
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    g.lineStyle(9, 0x9b1a12, 0.85);
    for (let i = 0; i < 3; i++) g.lineBetween(x - 120 + i * 50, H * 0.32 + i * 18, x - 20 + i * 50, H * 0.58 + i * 18);
    this.tweens.add({ targets: g, alpha: 0, duration: 520, delay: 120, onComplete: () => g.destroy() });
    this.debris.explode(16, Phaser.Math.Clamp(x, 80, W - 80), H * 0.45);
    if (this.player.hp <= 0) this.finish('dead');
  }

  private clearOverlays(): void {
    this.tweens.killTweensOf([this.lungeHit, this.lungeRecover, this.lungePrep]);
    this.lungeHit.setAlpha(0);
    this.lungeRecover.setAlpha(0);
    this.lungePrep.setAlpha(0);
    this.overlayUntil = 0;
  }

  // ---------- Lanzador y objetos ----------

  private onWindup(e: Infected): void {
    this.windups += 1;
    if (e.kind === 'hopper') this.sfx.acidWindup(this.panFor(e.sprite.x));
    else this.sfx.windup(this.panFor(e.sprite.x));
    if (!this.shownThrowHint && e.kind !== 'hopper') {
      this.shownThrowHint = true;
      this.events$.emit('subtitle', { text: '¡Va a lanzar algo! Mantén pulsada la barrera para cubrirte… o derríbalo antes.', ms: 4200 });
    }
  }

  private launch(e: Infected, distance: number, lane: number): void {
    this.throws += 1;
    this.projectiles.push(new Projectile(this, distance, lane, e.kind === 'hopper' ? 'acid' : 'rock'));
    this.sfx.whoosh(this.panFor(e.sprite.x));
  }

  private arrive(p: Projectile): void {
    const dmg = projectileDamage(this.cover, p.kind === 'acid' ? PC.hopper.acidDamage : undefined);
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

  // ---------- Armas ----------

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.active || this.elapsed < this.inputArmedAt) return;
    // Mantener pulsada la barrera (o el botón derecho) = cubrirse. Nunca dispara.
    if (pointer.y >= CV.zoneTop || pointer.rightButtonDown()) {
      this.startCover(pointer.id);
      return;
    }
    if (!canShootFromCover(this.cover)) return;
    if (this.arsenal.active === 'smg') this.firingPointer = pointer;
    this.fire(pointer.worldX, pointer.worldY);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (this.firingPointer === pointer) this.firingPointer = null;
    this.endCover(pointer.id);
  }

  /** Dispara el arma activa hacia (x, y) del mundo. */
  private fire(x: number, y: number): void {
    const now = this.elapsed;
    const result = tryFire(this.arsenal, now);
    if (result === 'empty') {
      this.sfx.dryFire();
      this.reticle(x, y, 'empty');
      this.ammoHint();
      this.emitHud(true);
      return;
    }
    if (result !== 'fired') return;
    this.shots += 1;
    const pan = this.panFor(x);
    const shotgun = this.arsenal.active === 'shotgun';
    this.muzzle(shotgun);
    const pellets = shotgun ? pelletPoints(x, y) : null;
    // El globo se acierta como un enemigo: con el disparo del arma activa (centro o perdigones).
    const balloonHit = !!this.balloon && (this.balloon.contains(x, y) || (pellets?.some((pt) => this.balloon!.contains(pt.x, pt.y)) ?? false));
    if (balloonHit) {
      if (shotgun) this.sfx.shotgun(pan * 0.4);
      else this.sfx.shot(pan * 0.4);
      this.hits += 1;
      this.reticle(x, y, 'hit');
      this.claimReward();
    } else if (pellets) this.fireShotgun(x, y, pan, pellets);
    else this.fireBullet(x, y, pan);
    const g = this.arsenal.guns[this.arsenal.active];
    if (g.mag === 0) this.ammoHint();
    this.emitHud(true);
  }

  /** Objeto en el aire bajo el punto (está delante de todo). */
  private projectileAt(x: number, y: number): Projectile | undefined {
    if (!GAME_CONFIG.projectile.shootable) return undefined;
    return this.projectiles.find((p) => !p.done && p.progress > 0.08 && Phaser.Math.Distance.Between(p.x, p.y, x, y) <= p.radius + 18);
  }

  private shatter(proj: Projectile, pan: number): void {
    this.blocked += 1;
    this.score += Math.round(50 * POSITIONS[this.positionIdx].scoreMult);
    this.sfx.shatter(pan);
    this.debris.explode(14, proj.x, proj.y - this.cameras.main.scrollY);
    proj.destroy();
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private fireBullet(x: number, y: number, pan: number): void {
    const gun = this.arsenal.active === 'smg' ? 'smg' : 'pistol';
    const level = this.arsenal.damageLevel;
    this.sfx.shot(pan * 0.4);
    const proj = this.projectileAt(x, y);
    if (proj) {
      this.hits += 1;
      this.shatter(proj, pan);
      this.reticle(x, y, 'hit');
      return;
    }
    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const result = resolveShot(targets, x, y, { body: bulletDamage(gun, level, false), head: bulletDamage(gun, level, true) });
    if (!result) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      this.reticle(x, y, 'miss');
      return;
    }
    const enemy = this.enemies.find((e) => e.id === result.targetId)!;
    this.hits += 1;
    if (result.headshot) this.headshots += 1;
    const died = enemy.hit(result.damage, this.elapsed);
    this.sfx.hit(result.headshot, pan);
    this.bloodFx(x, y, result.headshot, enemy.sprite.displayHeight);
    this.reticle(x, y, result.headshot ? 'head' : 'hit');
    if (died) this.onKill(enemy, result.headshot, pan);
  }

  /** Escopeta: perdigones repartidos en un disco visible; puede alcanzar a varios. */
  private fireShotgun(x: number, y: number, pan: number, pts = pelletPoints(x, y)): void {
    const spec = WC.shotgun;
    const level = this.arsenal.damageLevel;
    this.sfx.shotgun(pan * 0.4);
    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const damageBy = new Map<number, { dmg: number; head: boolean; pellets: number }>();
    const g = this.add.graphics().setDepth(1800);
    // Dispersión visible: el disco del disparo y la marca de cada perdigón.
    g.lineStyle(2, 0xf0d7a6, 0.5).strokeEllipse(x, y, spec.spreadPx * 2.1, spec.spreadPx * 1.7);
    let anyHit = false;
    for (const pt of pts) {
      const proj = this.projectileAt(pt.x, pt.y);
      if (proj) {
        this.shatter(proj, pan);
        anyHit = true;
        continue;
      }
      const r = resolveShot(targets, pt.x, pt.y, { body: pelletDamage(level, false), head: pelletDamage(level, true), slop: 4 });
      if (!r) {
        g.fillStyle(0xc9c4b8, 0.7).fillCircle(pt.x, pt.y, 3);
        continue;
      }
      anyHit = true;
      const enemy = this.enemies.find((e) => e.id === r.targetId)!;
      const dmg = r.damage * shotgunFalloff(enemy.distance);
      const acc = damageBy.get(r.targetId) ?? { dmg: 0, head: false, pellets: 0 };
      acc.dmg += dmg;
      acc.head ||= r.headshot;
      acc.pellets += 1;
      damageBy.set(r.targetId, acc);
      g.fillStyle(r.headshot ? 0xff4a3d : 0xffffff, 0.95).fillCircle(pt.x, pt.y, 4);
      this.blood.setParticleScale(0.35, 0.05);
      this.blood.explode(4, pt.x, pt.y);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 380, delay: 90, onComplete: () => g.destroy() });
    if (!anyHit) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      return;
    }
    if (damageBy.size) this.hits += 1;
    for (const [id, d] of damageBy) {
      const enemy = this.enemies.find((e) => e.id === id);
      if (!enemy) continue;
      if (d.head) this.headshots += 1;
      // Muchos perdigones = más retroceso (la escopeta frena de cerca).
      const died = enemy.hit(d.dmg, this.elapsed, enemy.stats.knockback * Math.min(2.2, 0.6 + d.pellets * 0.3));
      this.sfx.hit(d.head, pan);
      if (died) this.onKill(enemy, d.head, pan);
    }
  }

  private onKill(enemy: Enemy, headshot: boolean, pan: number, bonus = 1): void {
    this.kills += 1;
    this.killsByKind[enemy.kind] = (this.killsByKind[enemy.kind] ?? 0) + 1;
    this.score += Math.round(enemy.stats.score * (headshot ? 2 : 1) * bonus * POSITIONS[this.positionIdx].scoreMult);
    this.time.delayedCall(60, () => this.sfx.kill(pan));
  }

  /** Cuchillo: ataque de emergencia sin munición. Prioriza la embestida más avanzada. */
  knife(): void {
    if (!this.active || this.elapsed < this.inputArmedAt) return;
    const now = this.elapsed;
    if (!canKnife(this.arsenal, now)) return;
    const target = knifeTarget(this.enemies, (enemy) => enemy.meleePrep(now) ?? -1);
    spendKnife(this.arsenal, now, !!target);
    this.sfx.knife(!!target);
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    if (!target) {
      this.knifeMisses += 1;
      this.slashFx(g, W * 0.5, H * 0.62, 0xb8b2a6);
      this.emitHud(true);
      return;
    }
    this.knifeHits += 1;
    const wasPrepping = target.meleePrep(now) !== null;
    const tb = target.target().body;
    const cx = tb.x + tb.w / 2;
    const cy = tb.y + tb.h * 0.35 - this.cameras.main.scrollY;
    this.slashFx(g, cx, cy, 0xffffff);
    this.blood.setParticleScale(1.1, 0.15);
    this.blood.explode(16, cx, cy + this.cameras.main.scrollY);
    const died = target.knifeHit(now);
    if (wasPrepping) {
      // Embestida cortada: el golpe y su fotograma se cancelan.
      this.interrupts += 1;
      this.lungePrep.setAlpha(0);
    }
    if (died) {
      this.knifeKills += 1;
      this.onKill(target, false, this.panFor(cx), 1.5);
    }
    this.emitHud(true);
  }

  private slashFx(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number): void {
    g.lineStyle(10, color, 0.9);
    g.beginPath();
    g.arc(x + 40, y + 90, 170, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(290), false);
    g.strokePath();
    g.lineStyle(3, 0x1a1a1a, 0.6);
    g.beginPath();
    g.arc(x + 40, y + 96, 170, Phaser.Math.DegToRad(205), Phaser.Math.DegToRad(285), false);
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 240, onComplete: () => g.destroy() });
  }

  reload(): void {
    if (!this.active) return;
    this.beginReload();
  }

  private beginReload(): void {
    if (!startReload(this.arsenal, this.elapsed)) return;
    this.firingPointer = null;
    this.reloadId += 1;
    this.sfx.reloadStart(this.arsenal.active === 'shotgun');
    this.emitHud(true);
  }

  switchWeapon(): void {
    if (!this.active) return;
    this.firingPointer = null;
    const wasReloading = !!this.arsenal.reload;
    const to = switchGun(this.arsenal, this.elapsed);
    this.sfx.switchWeapon();
    if (wasReloading) this.events$.emit('subtitle', { text: 'Recarga cancelada al cambiar de arma: las balas siguen en la reserva.', ms: 2400 });
    else this.events$.emit('subtitle', { text: `${gunSpec(to).label} en mano.`, ms: 1200 });
    this.emitHud(true);
  }

  private ammoHint(): void {
    if (this.elapsed < this.nextAmmoHintAt) return;
    this.nextAmmoHintAt = this.elapsed + 4500;
    const g = this.arsenal.guns[this.arsenal.active];
    const hasOtherAmmo = Object.values(this.arsenal.guns).some((gun) => gun !== g && gun.mag + gun.reserve > 0);
    let text: string;
    if (g.reserve > 0) text = 'Cargador vacío: pulsa «Recargar» o cúbrete.';
    else if (hasOtherAmmo) text = 'Sin munición para esta arma: cambia de arma.';
    else text = 'Sin munición. Usa el cuchillo cuando se acerquen.';
    this.events$.emit('subtitle', { text, ms: 2800 });
  }

  private muzzle(big: boolean): void {
    this.flash.setAlpha(big ? 0.85 : 0.55);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({ targets: this.flash, alpha: 0, duration: big ? 170 : 110 });
    this.cameras.main.shake(big ? 130 : 70, big ? 0.006 : 0.0025);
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

  /** Marca del disparo: aspa blanca (acierto), roja (cabeza), círculo (fallo), «×» tenue (vacío). */
  private reticle(x: number, y: number, kind: 'hit' | 'head' | 'miss' | 'empty'): void {
    const g = this.add.graphics().setDepth(1800);
    if (kind === 'hit' || kind === 'head') {
      g.lineStyle(3, kind === 'head' ? 0xff4a3d : 0xffffff, 1);
      const a = 9;
      const b = kind === 'head' ? 22 : 18;
      g.lineBetween(x - b, y - b, x - a, y - a);
      g.lineBetween(x + b, y - b, x + a, y - a);
      g.lineBetween(x - b, y + b, x - a, y + a);
      g.lineBetween(x + b, y + b, x + a, y + a);
    } else if (kind === 'miss') {
      g.lineStyle(3, 0xc9c4b8, 0.6).strokeCircle(x, y, 13);
    } else {
      g.lineStyle(2, 0xc8352b, 0.8).strokeCircle(x, y, 10);
      g.lineBetween(x - 6, y - 6, x + 6, y + 6);
      g.lineBetween(x + 6, y - 6, x - 6, y + 6);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: kind === 'miss' || kind === 'empty' ? 220 : 260, delay: 60, onComplete: () => g.destroy() });
  }

  // ---------- Daño y fin ----------

  private takeDamage(damage: number, melee = false): number {
    const applied = hurtPlayer(this.player, damage, this.elapsed);
    if (!applied) return 0;
    if (!melee) this.sfx.hurt();
    else this.sfx.heartbeat(0.3);
    this.cameras.main.shake(melee ? 220 : 180, melee ? 0.016 : 0.012);
    this.tweens.killTweensOf(this.hurtVignette);
    this.hurtVignette.setAlpha(0.95);
    this.tweens.add({ targets: this.hurtVignette, alpha: this.player.hp <= 30 ? 0.3 : 0, duration: 650, ease: 'Quad.easeOut' });
    this.events$.emit('hurt', { damage: applied, hp: this.player.hp });
    if (melee && !this.shownKnifeHint && this.player.hp > 0) {
      this.shownKnifeHint = true;
      this.events$.emit('subtitle', { text: 'Cuando el aviso rojo se llena, golpea. Usa el cuchillo (abajo a la derecha) para cortar la embestida.', ms: 4200 });
    }
    this.emitHud(true);
    if (!melee && this.player.hp <= 0) this.finish('dead');
    return applied;
  }

  private complete(): void {
    this.finish('complete');
  }

  private finish(outcome: 'dead' | 'complete'): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.queue = [];
    this.firingPointer = null;
    this.balloon?.destroy();
    this.balloon = null;
    this.canAdvance = false;
    this.releaseCover();
    // Nada pendiente: ni recargas, ni objetos, ni imágenes de golpe.
    resetActions(this.arsenal);
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
    if (outcome === 'dead') this.time.delayedCall(LG.hitMs + LG.recoverMs, () => this.clearOverlays());
    else this.clearOverlays();
    this.sfx.stopAmbient();
    if (outcome === 'dead') {
      this.sfx.gameOver();
      this.cameras.main.shake(400, 0.02);
      this.tweens.add({ targets: this.hurtVignette, alpha: 0.85, duration: 600 });
    } else {
      this.sfx.pickup();
      for (const e of this.enemies) e.destroy();
      this.enemies = [];
    }
    if (this.missionId === 'm2' && outcome === 'complete') {
      // Cierre: el patio se apaga y la interfaz muestra la puerta entreabierta.
      this.cameras.main.fadeOut(1100, 6, 7, 9);
      this.time.delayedCall(1100, () => this.emitOver(outcome));
      this.emitHud(true);
      return;
    }
    this.emitOver(outcome);
  }

  private emitOver(outcome: 'dead' | 'complete'): void {
    const bestKey = this.missionId === 'm2' ? `${BEST_KEY}.m2` : BEST_KEY;
    let best = 0;
    try {
      best = Number(localStorage.getItem(bestKey) ?? 0) || 0;
    } catch {
      /* almacenamiento no disponible */
    }
    const newBest = this.score > best;
    if (newBest) {
      best = this.score;
      try {
        localStorage.setItem(bestKey, String(best));
      } catch {
        /* sin almacenamiento: se ignora */
      }
    }
    this.events$.emit('subtitle', null);
    this.emitHud(true);
    this.events$.emit('gameOver', {
      outcome,
      missionId: this.missionId,
      missionTitle: this.mission.title,
      completeText: this.mission.completeText,
      score: this.score,
      wave: this.wave,
      totalWaves: this.mission.waves.length,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      knifeKills: this.knifeKills,
      reached: this.reached,
      blocked: this.blocked,
      best,
      newBest,
    });
  }

  // ---------- Utilidades ----------

  private spawn(order: MissionSpawn): void {
    const pos = POSITIONS[this.positionIdx];
    const patio = this.missionId === 'm2';
    const distance = order.distance ?? (patio ? PC.spawnDistance : pos.spawnDistance);
    // Presión creciente en el patio: hasta +40 % de velocidad en la décima oleada.
    const speed = patio ? 1 + 0.045 * (this.wave - 1) : 1;
    if (order.kind === 'crow') this.enemies.push(new Crow(this, order.lane < 0 ? -1 : 1, speed));
    else this.enemies.push(new Infected(this, order.kind, order.lane, speed, distance));
    this.spawnedThisWave += 1;
    this.spawnedTotal += 1;
    this.emitHud(true);
  }

  private updateReward(dt: number): void {
    if (this.missionId !== 'm2') return;
    const t = this.rewards;
    const lost = stepBalloon(t, dt);
    if (lost) {
      this.balloon?.land();
      this.balloon = null;
      this.sfx.balloonLost();
      this.events$.emit('subtitle', {
        text: lost === 'smg' ? 'El globo ha caído al suelo. El próximo suministro volverá a traer la metralleta.' : 'El globo ha caído al suelo: suministro perdido.',
        ms: 2800,
      });
      this.emitHud(true);
    } else if (t.balloon && this.balloon) this.balloon.layout(t.balloon.age);
    const reward = maybeSpawn(t, this.score, this.arsenal.smgUnlocked, this.arsenal.damageLevel);
    if (!reward) return;
    const x = [230, 490, 360, 270, 450][(t.index - 1) % 5];
    this.balloon = new RewardBalloon(this, reward, x);
    this.sfx.balloonAppear();
    this.events$.emit('subtitle', { text: 'Globo de suministro. Dispárale antes de que toque el suelo.', ms: 2600 });
    this.emitHud(true);
  }

  private claimReward(): void {
    const reward: Reward | null = claim(this.rewards);
    if (!reward) return;
    const a = this.arsenal;
    let text: string;
    let pop: string;
    if (reward === 'smg') {
      unlockSmg(a, this.elapsed);
      this.firingPointer = null;
      text = `Metralleta equipada: ${a.guns.smg.mag} en el cargador y ${a.guns.smg.reserve} de reserva. Mantén pulsado para ráfaga.`;
      pop = 'METRALLETA';
    } else if (reward === 'damage') {
      addPower(a);
      text = `Potencia de las armas: nivel ${a.damageLevel + 1}. Cada impacto hace más daño.`;
      pop = `POTENCIA ${a.damageLevel + 1}`;
    } else {
      const p = addReserve(a, 'pistol', 16);
      const s = addReserve(a, 'shotgun', 4);
      const m = a.smgUnlocked ? addReserve(a, 'smg', 48) : 0;
      const parts = [`+${p} balas`, `+${s} cartuchos`];
      if (a.smgUnlocked) parts.push(`+${m} de metralleta`);
      text = `Suministros: ${parts.join(', ')}.`;
      pop = 'MUNICIÓN';
    }
    this.balloon?.pop(pop);
    this.balloon = null;
    this.sfx.balloonPop();
    this.events$.emit('subtitle', { text, ms: 3200 });
    this.emitHud(true);
  }

  rewardInfo() {
    const t = this.rewards;
    return {
      balloon: this.balloon && t.balloon ? { ...this.balloon.position, age: t.balloon.age } : null,
      next: nextThreshold(t),
      index: t.index,
      claimed: [...t.claimed],
      lost: [...t.lost],
      damageLevel: this.arsenal.damageLevel,
      smgUnlocked: this.arsenal.smgUnlocked,
    };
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
    const now = this.elapsed;
    const a = this.arsenal;
    const threat = this.phase !== 'over' && !isProtected(this.cover) &&
      (this.projectiles.length > 0 || this.enemies.some((e) => e.alive && (e.windingUp || (e instanceof Crow && e.attacking))));
    const patio = this.missionId === 'm2';
    const rb = this.rewards.balloon;
    const hud: HudState = {
      missionId: this.missionId,
      nextWeapon: nextGun(a),
      hp: Math.ceil(this.player.hp),
      maxHp: GAME_CONFIG.player.maxHp,
      wave: this.wave,
      totalWaves: this.mission.waves.length,
      score: this.score,
      kills: this.kills,
      alive: this.aliveCount(),
      weapon: a.active,
      ammo: {
        pistol: { ...a.guns.pistol, magazine: WC.pistol.magazine },
        smg: { ...a.guns.smg, magazine: WC.smg.magazine },
        shotgun: { ...a.guns.shotgun, magazine: WC.shotgun.magazine },
      },
      reloading: a.reload ? { gun: a.reload.gun, ms: gunSpec(a.reload.gun).reloadMs, id: this.reloadId } : null,
      canReload: canReload(a),
      knifeReady: canKnife(a, now),
      knifeInRange: this.enemies.some((e) => e.inKnifeRange),
      meleeThreat: this.enemies.some((e) => e.meleePrep(now) !== null),
      covered: this.cover.held,
      threat,
      coverHint: !this.usedCover && this.wave >= 4,
      canAdvance: this.canAdvance && this.phase === 'break',
      moving: this.phase === 'moving',
      position: this.positionIdx,
      positionName: patio ? PATIO_COVER_NAME : POSITIONS[this.positionIdx].name,
      multiplier: POSITIONS[this.positionIdx].scoreMult,
      smgUnlocked: a.smgUnlocked,
      powerLevel: a.damageLevel,
      maxPower: GAME_CONFIG.power.maxLevel,
      nextReward: patio ? nextThreshold(this.rewards) : null,
      balloon: patio && rb ? { reward: rb.reward, secondsLeft: Math.ceil((PC.balloonMs - rb.age) / 1000) } : null,
    };
    const key = JSON.stringify(hud);
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.events$?.emit('hud', hud);
  }

  // ---------- Pruebas ----------

  debugDamage(amount: number): void {
    this.player.lastHurtAt = -Infinity;
    this.takeDamage(amount);
  }

  debugHoldWaves(hold: boolean): void {
    this.holdWaves = hold;
  }

  debugClearWave(): void {
    this.queue = [];
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
  }

  debugSpawn(kind: InfectedKind, distance: number, lane = 0): void {
    if (kind === 'crow') this.enemies.push(new Crow(this, lane < 0 ? -1 : 1, 1));
    else this.enemies.push(new Infected(this, kind, lane, 1, distance));
  }

  /** Solo pruebas: fija la puntuación (para alcanzar un umbral de globo). */
  debugScore(score: number): void {
    this.score = score;
    this.emitHud(true);
  }

  /** Solo pruebas: salta al comienzo de la oleada indicada (limpia la actual). */
  debugWave(wave: number): void {
    if (this.phase === 'idle' || this.phase === 'over') return;
    this.debugClearWave();
    this.wave = Math.max(0, Math.min(this.mission.waves.length, wave) - 1);
    this.startWave();
  }

  /** Solo pruebas: vida del jugador. */
  debugHp(hp: number): void {
    this.player.hp = hp;
    this.emitHud(true);
  }

  /** Solo pruebas: fija la munición del arma activa. */
  debugAmmo(mag: number, reserve: number): void {
    const g = this.arsenal.guns[this.arsenal.active];
    g.mag = mag;
    g.reserve = reserve;
    this.emitHud(true);
  }

  stats(): PlayStats {
    const a = this.arsenal;
    return {
      phase: this.phase,
      paused: this.paused,
      wave: this.wave,
      totalWaves: this.mission.waves.length,
      hp: this.player.hp,
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      alive: this.aliveCount(),
      pendingSpawns: this.queue.length,
      spawnedThisWave: this.spawnedThisWave,
      spawnedTotal: this.spawnedTotal,
      elapsed: this.elapsed,
      creates: createCount,
      weapon: a.active,
      mag: a.guns[a.active].mag,
      reserve: a.guns[a.active].reserve,
      shotgunMag: a.guns.shotgun.mag,
      shotgunReserve: a.guns.shotgun.reserve,
      reloading: !!a.reload,
      knifeReady: canKnife(a, this.elapsed),
      knifeHits: this.knifeHits,
      knifeMisses: this.knifeMisses,
      knifeKills: this.knifeKills,
      interrupts: this.interrupts,
      strikes: this.strikes,
      hitFrames: this.hitFrames,
      overlay: { prep: this.lungePrep.alpha, hit: this.lungeHit.alpha, recover: this.lungeRecover.alpha },
      cover: this.cover.t,
      coverHeld: this.cover.held,
      coverOwner: this.coverOwner,
      projectiles: this.projectiles.length,
      blocked: this.blocked,
      windups: this.windups,
      throws: this.throws,
      position: this.positionIdx,
      canAdvance: this.canAdvance,
      introAudio: this.sfx.introActive,
      missionId: this.missionId,
      smgUnlocked: a.smgUnlocked,
      damageLevel: a.damageLevel,
      smgMag: a.guns.smg.mag,
      smgReserve: a.guns.smg.reserve,
      pistolMag: a.guns.pistol.mag,
      pistolReserve: a.guns.pistol.reserve,
      firing: !!this.firingPointer,
      crowDives: this.crowDives,
      crowBlocked: this.crowBlocked,
      crowsAttacking: this.enemies.filter((e) => e instanceof Crow && e.attacking).length,
      killsByKind: { ...this.killsByKind },
      balloon: !!this.balloon,
    };
  }

  targets() {
    const now = this.elapsed;
    return this.enemies
      .filter((e) => e.alive)
      .map((e) => ({ ...e.target(), kind: e.kind, hp: e.hp, state: e.state, windingUp: e.windingUp, prep: e.meleePrep(now), inKnife: e.inKnifeRange }));
  }

  projectilesInfo() {
    return this.projectiles.map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, r: p.radius, progress: p.progress }));
  }
}
