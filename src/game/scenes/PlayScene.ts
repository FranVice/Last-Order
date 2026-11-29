import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind } from '../config';
import type { Emitter, GameEvents, HudState, Prompt } from '../bridge';
import type { Sfx } from '../audio/Sfx';
import { Infected } from '../entities/Infected';
import { Crow } from '../entities/Crow';
import { Leaper } from '../entities/Leaper';
import { Boss } from '../entities/Boss';
import { Projectile } from '../entities/Projectile';
import { AcidLob, AcidPuddle, LOB_GROUND_Y, laneScreenX } from '../entities/AcidLob';
import { RewardBalloon } from '../entities/RewardBalloon';
import { WeaponView } from '../entities/WeaponView';
import { Pickup } from '../entities/Pickup';
import type { EnemyCtx } from '../entities/types';
import { claim, createRewardTrack, offer, pendingRetry, stepBalloon, type Reward, type RewardTrack } from '../systems/rewards';
import { hurtPlayer, resolveShot, type PlayerState } from '../systems/combat';
import { canShootFromCover, isProtected, projectileDamage, stepCover, type CoverState } from '../systems/cover';
import {
  addReserve,
  bulletDamage,
  canMelee,
  canReload,
  createArsenal,
  giveAxe,
  gunSpec,
  lowAmmo,
  magazineOf,
  meleeSpec,
  meleeTargets,
  nextGun,
  pelletDamage,
  pelletPoints,
  resetActions,
  restoreArsenal,
  shotgunFalloff,
  snapshotArsenal,
  spendMelee,
  splashDamage,
  startReload,
  swapMelee,
  switchGun,
  tickArsenal,
  tryFire,
  unlockGun,
  unlockedGuns,
  upgradeCapacity,
  upgradeExplosive,
  type Arsenal,
} from '../systems/weapons';
import { addShotFatigue, createAim, recoverAim, swayAmplitude, swayOffset, type AimState } from '../systems/aim';
import { beginGesture, endGesture, moveGesture, tickGesture, type Gesture, type GestureEvent } from '../systems/gesture';
import { createDirector, meleeAllowed, noteMelee, releaseTurn, requestTurn, type Director } from '../systems/director';
import { clearCheckpoint, loadSave, recordBossDefeat, recordCompletion, saveCheckpoint, unlockRifle, type Checkpoint } from '../systems/save';
import { BOSS_WAVE, MISSION, STAGES, getStage, nextStage, stageIndex, type MissionSpawn, type StageDef, type StageId } from '../mission';
import { groundDistanceAt, project, setCameraX, setView } from '../systems/perspective';

type Phase = 'idle' | 'break' | 'spawning' | 'moving' | 'reward' | 'over';
type Enemy = Infected | Crow | Leaper | Boss;

const BEST_KEY = 'lastorder.best';
const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
const CV = GAME_CONFIG.cover;
const WC = GAME_CONFIG.weapons;
const LG = GAME_CONFIG.lunge;
const LN = GAME_CONFIG.lanes;
const SP = GAME_CONFIG.spitter;
const AIM = GAME_CONFIG.aim;
/** Escala de la cobertura a cubierto (está mucho más cerca de los ojos). */
const COVER_SCALE = 1.9;
/** Tras empezar la partida, se ignora la entrada un instante (el toque que cerró la intro no dispara). */
const INPUT_ARM_MS = 450;
/** Desplazamiento del fondo por metro de cámara (parallax lejano). */
const BG_PARALLAX = 95;
/** Avisos de «Mantén pulsado para cubrirte» antes de los primeros ataques. */
const COVER_TEACH = 3;
const SOURCE: Record<string, string> = {
  walker: 'infectado', runner: 'corredor', brute: 'bruto', thrower: 'lanzador', elder: 'infectado mayor',
  spitter: 'escupidor', leaper: 'saltador', sleeper: 'el de la cama', crow: 'cuervo', boss: 'El Defensa', acid: 'ácido', rock: 'piedra',
};

let createCount = 0;

export class PlayScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private lobs: AcidLob[] = [];
  private puddles: AcidPuddle[] = [];
  private queue: MissionSpawn[] = [];
  private phase: Phase = 'idle';
  private stage: StageDef = STAGES[0];
  private waveIdx = -1;
  private nextSpawnAt = 0;
  private breakUntil = 0;
  private spawnedTotal = 0;
  private elapsed = 0;
  private inputArmedAt = 0;
  private player: PlayerState = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
  private cover: CoverState = { held: false, t: 0 };
  private arsenal: Arsenal = createArsenal();
  private aim: AimState = createAim();
  private director: Director = createDirector();
  /** Quién mantiene la cobertura: id de puntero, 'key', 'button' o null. */
  private coverOwner: number | 'key' | 'button' | null = null;
  private gestures = new Map<number, Gesture>();
  private aimPoint = { x: W / 2, y: H * 0.5 };
  private crossAlpha = 0;
  private lane = 0;
  private laneSwitchUntil = 0;
  private camX = 0;
  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private headshots = 0;
  private meleeHits = 0;
  private meleeMisses = 0;
  private meleeKills = 0;
  private interrupts = 0;
  private strikes = 0;
  private hitFrames = 0;
  private blocked = 0;
  private dodged = 0;
  private windups = 0;
  private throws = 0;
  private explosions = 0;
  private nextGroanAt = 0;
  private nextAmmoHintAt = 0;
  private coverTeachLeft = COVER_TEACH;
  private teachingCover = false;
  private paused = false;
  private lastHudKey = '';
  private barrierShown = 0;
  private barrierShift = 0;
  /** Fin del fotograma de golpe/retirada en curso (no se superponen). */
  private overlayUntil = 0;
  private puddleAcc = 0;
  /** Solo pruebas: no empezar oleadas nuevas. */
  private holdWaves = false;
  private checkpoint: Checkpoint | null = null;
  private resumeFrom: Checkpoint | null = null;
  private balloon: RewardBalloon | null = null;
  private rewards: RewardTrack = createRewardTrack();
  private reloadId = 0;
  private boss: Boss | null = null;
  private bossDefeated = false;
  private pickup: Pickup | null = null;
  private rifleCollected = false;
  private exitReady = false;
  private completed = false;
  private killsByKind: Record<string, number> = {};

  private bg!: Phaser.GameObjects.Image;
  private fogFar!: Phaser.GameObjects.TileSprite;
  private fogNear!: Phaser.GameObjects.TileSprite;
  private rain!: Phaser.GameObjects.Particles.ParticleEmitter;
  private lampGlow!: Phaser.GameObjects.Image;
  private hurtVignette!: Phaser.GameObjects.Image;
  private flash!: Phaser.GameObjects.Image;
  private blood!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private debris!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private barrier!: Phaser.GameObjects.Image;
  private barrierBase!: Phaser.GameObjects.Rectangle;
  private coverDim!: Phaser.GameObjects.Rectangle;
  private lungePrep!: Phaser.GameObjects.Image;
  private lungeHit!: Phaser.GameObjects.Image;
  private lungeRecover!: Phaser.GameObjects.Image;
  private crosshair!: Phaser.GameObjects.Graphics;
  private weapon!: WeaponView;
  private blackout!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('Play');
  }

  init(data: { autostart?: boolean; checkpoint?: Checkpoint | null }): void {
    this.resumeFrom = data?.checkpoint ?? null;
    this.stage = this.resumeFrom ? getStage(this.resumeFrom.stage) : STAGES[0];
    this.holdWaves = false;
    this.rewards = createRewardTrack(this.resumeFrom?.rewards ?? []);
    this.balloon = null;
    this.reloadId = 0;
    this.killsByKind = {};
    // Estado limpio en cada (re)inicio: nada se arrastra de la partida anterior.
    this.enemies = [];
    this.projectiles = [];
    this.lobs = [];
    this.puddles = [];
    this.queue = [];
    this.gestures = new Map();
    this.phase = 'idle';
    this.waveIdx = -1;
    this.nextSpawnAt = 0;
    this.breakUntil = 0;
    this.spawnedTotal = 0;
    this.elapsed = 0;
    this.inputArmedAt = 0;
    this.player = { hp: this.resumeFrom?.hp ?? GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
    this.cover = { held: false, t: 0 };
    this.arsenal = this.resumeFrom ? restoreArsenal(this.resumeFrom.arsenal) : createArsenal();
    // El fusil desbloqueado queda en el arsenal para siempre (con algo de munición).
    if (loadSave().unlocks.rifle && !this.arsenal.unlocked.rifle) unlockGun(this.arsenal, 'rifle', 0, false);
    this.aim = createAim();
    this.director = createDirector();
    this.coverOwner = null;
    this.aimPoint = { x: W / 2, y: H * 0.5 };
    this.crossAlpha = 0;
    this.lane = Math.floor((this.stage.lanes - 1) / 2);
    this.laneSwitchUntil = 0;
    this.camX = 0;
    this.score = this.resumeFrom?.score ?? 0;
    this.kills = this.resumeFrom?.kills ?? 0;
    this.shots = this.hits = this.headshots = 0;
    this.meleeHits = this.meleeMisses = this.meleeKills = this.interrupts = this.strikes = this.hitFrames = 0;
    this.blocked = this.dodged = this.windups = this.throws = this.explosions = 0;
    this.nextGroanAt = 0;
    this.nextAmmoHintAt = 0;
    this.coverTeachLeft = this.resumeFrom ? 1 : COVER_TEACH;
    this.teachingCover = false;
    this.paused = false;
    this.lastHudKey = '';
    this.barrierShown = 0;
    this.barrierShift = 0;
    this.overlayUntil = 0;
    this.puddleAcc = 0;
    this.checkpoint = this.resumeFrom;
    this.boss = null;
    this.bossDefeated = false;
    this.pickup = null;
    this.rifleCollected = false;
    this.exitReady = false;
    this.completed = false;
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

    this.bg = this.add.image(0, 0, 'bg').setDepth(-100);
    this.lampGlow = this.add.image(0, 0, 'flash').setBlendMode(Phaser.BlendModes.ADD).setDepth(-90).setAlpha(0);
    // Niebla: la lejana tapa a los que aún están lejos (salen de ella).
    this.fogFar = this.add.tileSprite(W / 2, 606, W + 200, 260, 'fog').setAlpha(0.7).setDepth(1000 - 24 * 10);
    this.fogNear = this.add.tileSprite(W / 2, 716, W + 200, 360, 'fog').setAlpha(0.28).setDepth(1000 - 9 * 10).setScale(1, 0.8);
    this.fogNear.tilePositionX = 300;

    // Lluvia fina (solo en exteriores).
    this.rain = this.add
      .particles(0, -30, 'drop', {
        x: { min: -80, max: W + 80 },
        lifespan: 900,
        speedY: { min: 1500, max: 1900 },
        speedX: { min: -160, max: -110 },
        scaleY: { min: 0.6, max: 1.2 },
        alpha: { start: 0.22, end: 0.06 },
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
      .setDepth(1565)
      .setScrollFactor(0);

    this.sparks = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 250, max: 650 },
        speed: { min: 200, max: 700 },
        angle: { min: 0, max: 360 },
        gravityY: 700,
        scale: { start: 0.5, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [0xffd27a, 0xff8a3a, 0xfff1c4],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(1420);

    // Cobertura en primer plano (fija a la pantalla).
    this.coverDim = this.add.rectangle(W / 2, H / 2, W, H, 0x05070a, 0).setDepth(1520).setScrollFactor(0);
    this.barrier = this.add.image(W / 2, H + 30, 'cover').setOrigin(0.5, 0).setDepth(1550).setScrollFactor(0);
    this.barrierBase = this.add.rectangle(W / 2, H, W * 2, 10, 0x1d1c1a).setOrigin(0.5, 0).setDepth(1549).setScrollFactor(0);
    this.weapon = new WeaponView(this);
    this.crosshair = this.add.graphics().setDepth(1590);

    // Ataque físico en primera persona: tres capas que nunca se superponen dos veces.
    const full = (key: string, depth: number) => this.add.image(W / 2, H / 2, key).setDisplaySize(W, H).setDepth(depth).setAlpha(0).setScrollFactor(0);
    this.lungePrep = full('lunge-prep', 1685);
    this.lungeRecover = full('lunge-recover', 1688);
    this.lungeHit = full('lunge-hit', 1690);

    this.add.image(W / 2, H / 2, 'vignette-dark').setDisplaySize(W, H).setDepth(1600).setScrollFactor(0);
    this.hurtVignette = this.add.image(W / 2, H / 2, 'vignette-red').setDisplaySize(W, H).setDepth(1700).setAlpha(0).setScrollFactor(0);
    this.flash = this.add.image(W / 2, H + 40, 'flash').setDepth(1650).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD).setScale(1.6, 1.2).setScrollFactor(0);
    this.blackout = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0).setDepth(1900).setScrollFactor(0);
    this.applyStage(this.stage);
    this.layoutCover();

    this.input.mouse?.disableContextMenu();
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onPointerUp, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove, this);

    // Escritorio: Espacio/Mayús = cubrirse; A/D ←/→ = cambiar de cobertura; Q = arma; R = recargar; F/E = cuerpo a cuerpo; X = cuchillo/hacha.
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
    bind(['A', 'LEFT'], () => this.shiftLane(-1));
    bind(['D', 'RIGHT'], () => this.shiftLane(1));
    bind(['Q', 'TAB'], () => this.switchWeapon());
    bind(['R'], () => this.reload());
    bind(['F', 'E'], () => this.melee());
    bind(['X'], () => this.swapMelee());

    const onBegin = () => this.begin();
    const onBlur = () => {
      this.gestures.clear();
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
      this.clearField();
      this.balloon?.destroy();
      this.balloon = null;
      this.pickup?.destroy();
      this.pickup = null;
      this.weapon.destroy();
      resetActions(this.arsenal);
      setCameraX(0);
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
      this.gestures.clear();
      this.releaseCover();
      this.tweens.pauseAll();
    } else this.tweens.resumeAll();
  }

  /**
   * Arranca la misión (tras la intro, al saltarla, al reiniciar o al continuar):
   * siempre el mismo estado inicial y una sola vez por escena.
   */
  begin(): void {
    if (this.phase !== 'idle') return;
    this.sfx.startAmbient();
    this.inputArmedAt = this.elapsed + INPUT_ARM_MS;
    // La cobertura sube a su sitio: el jugador toma posición.
    this.tweens.add({ targets: this, barrierShown: 1, duration: 520, ease: 'Quad.easeOut', onUpdate: () => this.layoutCover() });
    this.tweens.add({ targets: this.weapon, lowered: 0, duration: 420, delay: 200, ease: 'Quad.easeOut' });
    const from = this.resumeFrom;
    if (from) {
      this.waveIdx = from.wave - 1;
      this.events$.emit('stage', { title: this.stage.title, text: `Punto de control: ${from.label}.`, index: stageIndex(this.stage.id), total: STAGES.length });
      this.phase = 'break';
      this.breakUntil = this.elapsed + 1400;
    } else {
      // La carretera arranca ya: el primer infectado está donde lo dejó la intro.
      this.saveCheckpointNow(0);
      this.startWave();
    }
    this.emitHud(true);
  }

  private get active(): boolean {
    return !this.paused && (this.phase === 'spawning' || this.phase === 'break' || this.phase === 'reward');
  }

  // ---------- Escenas ----------

  /** Coloca fondo, cobertura, encuadre, niebla y lluvia de la escena. */
  private applyStage(stage: StageDef): void {
    this.stage = stage;
    setView(stage.view ?? {});
    const v = stage.view ?? {};
    const vx = v.vanishX ?? GAME_CONFIG.view.vanishX;
    const vy = v.horizonY ?? GAME_CONFIG.view.horizonY;
    this.bg.setTexture(stage.bg).setOrigin(vx / W, vy / H).setPosition(vx, vy).setDisplaySize(W, H);
    this.bg.setScale(this.bg.scaleX * stage.bgScale, this.bg.scaleY * stage.bgScale);
    Infected.fog = Phaser.Display.Color.ValueToColor(stage.fog);
    Infected.fogFar = Math.max(stage.spawnDistance + 2, 9);
    const interior = stage.rain === 0;
    this.fogFar.setTint(stage.fog === 0x6f7880 ? 0xffffff : stage.fog).setAlpha(stage.fogAlpha).setY(vy + (interior ? 140 : 10));
    this.fogNear.setTint(stage.fog === 0x6f7880 ? 0xffffff : stage.fog).setAlpha(interior ? 0.06 : stage.fogAlpha * 0.4).setY(vy + 120);
    this.fogFar.setDepth(1000 - Math.min(24, stage.spawnDistance - 1) * 10);
    this.rain.setVisible(stage.rain > 0);
    this.rain.setQuantity(Math.max(1, stage.rain));
    this.barrier.setTexture(stage.cover).setFlipX(false).setTint(0xffffff);
    this.barrier.setDisplaySize(W, (W / this.barrier.width) * this.barrier.height);
    const amber = stage.id === 'salon' || stage.id === 'bedroom';
    this.weapon.setTint(stage.id === 'salon' ? 0xf2d2b0 : stage.id === 'bedroom' ? 0xc8c8dc : stage.id === 'patio' ? 0xc0c8d8 : 0xd8d4cc);
    // Luz ámbar de la lámpara / de la puerta.
    const glow = stage.id === 'salon' ? { x: 360, y: 300, s: 3.2, a: 0.32 } : stage.id === 'bedroom' ? { x: 210, y: 520, s: 1.6, a: 0.22 } : stage.id === 'patio' ? { x: 282, y: 545, s: 1.5, a: 0.4 } : null;
    if (glow) this.lampGlow.setPosition(glow.x, glow.y).setScale(glow.s, glow.s * 0.8).setTint(0xffa040).setAlpha(glow.a);
    else this.lampGlow.setAlpha(0);
    this.lampGlow.setData('base', glow?.a ?? 0);
    void amber;
    this.lane = Math.floor((stage.lanes - 1) / 2);
    this.camX = this.laneMeters(this.lane);
    this.applyCamera();
  }

  private laneMeters(lane: number): number {
    return (lane - (this.stage.lanes - 1) / 2) * LN.spacingM;
  }

  private applyCamera(): void {
    setCameraX(this.camX);
    const v = this.stage.view ?? {};
    const vx = v.vanishX ?? GAME_CONFIG.view.vanishX;
    this.bg.setX(vx - this.camX * BG_PARALLAX);
    this.lampGlow.setX((this.stage.id === 'salon' ? 360 : this.stage.id === 'bedroom' ? 210 : 282) - this.camX * BG_PARALLAX);
  }

  /** Guarda el punto de control con el estado actual (al entrar en una escena o antes del jefe). */
  private saveCheckpointNow(wave: number, label?: string): void {
    const cp: Checkpoint = {
      stage: this.stage.id,
      wave,
      hp: Math.max(60, Math.ceil(this.player.hp)),
      score: this.score,
      kills: this.kills,
      arsenal: snapshotArsenal(this.arsenal),
      rewards: [...this.rewards.claimed],
      label: label ?? this.stage.title,
    };
    // Munición mínima razonable para el reintento (nunca se queda sin balas).
    cp.arsenal.guns.pistol.reserve = Math.max(cp.arsenal.guns.pistol.reserve, 20);
    if (cp.arsenal.unlocked.shotgun) cp.arsenal.guns.shotgun.reserve = Math.max(cp.arsenal.guns.shotgun.reserve, 6);
    this.checkpoint = cp;
    saveCheckpoint(cp);
  }

  private startBreak(ms: number): void {
    this.phase = 'break';
    this.breakUntil = this.elapsed + ms;
  }

  private startWave(): void {
    this.waveIdx += 1;
    const def = this.stage.waves[this.waveIdx];
    if (!def) return;
    if (def.boss) {
      // Punto de control justo antes del jefe: el reintento empieza aquí.
      this.saveCheckpointNow(this.waveIdx, `${this.stage.title} · antes del jefe`);
    }
    this.queue = def.spawns.map((s) => ({ ...s }));
    this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    this.phase = 'spawning';
    if (this.waveIdx > 0 || this.stage.id !== 'road') this.sfx.waveStart();
    const title = def.banner ?? (this.stage.waves.length > 1 ? `Oleada ${this.waveIdx + 1}` : this.stage.title);
    const sub = def.boss ? 'Primer jefe' : this.waveIdx === 0 ? this.stage.title : this.waveIdx === this.stage.waves.length - 1 ? 'Última oleada' : `${this.stage.title} · ${this.waveIdx + 1}/${this.stage.waves.length}`;
    this.events$.emit('wave', { title, sub });
    if (def.grant === 'shotgun' && unlockGun(this.arsenal, 'shotgun', this.elapsed, false)) {
      this.sfx.weaponPickup();
      this.events$.emit('unlock', { title: 'Escopeta', text: 'Cambia de arma abajo a la izquierda.' });
    }
    if (def.grant === 'axe' && giveAxe(this.arsenal)) {
      this.sfx.weaponPickup();
      this.events$.emit('unlock', { title: 'Hacha', text: 'Golpe lento y pesado: alcanza a dos. ⇄ cambia a cuchillo.' });
    }
    if (def.tip) this.time.delayedCall(def.grant ? 1600 : 300, () => this.events$.emit('subtitle', { text: def.tip!, ms: 5200 }));
    const reward = def.balloon ?? pendingRetry(this.rewards);
    if (reward && !this.rewards.claimed.includes(reward)) this.time.delayedCall(1800, () => this.launchBalloon(reward));
    // El primer infectado ya está en la carretera desde el primer instante.
    if (this.stage.id === 'road' && this.waveIdx === 0) this.spawnDue();
    if (def.boss) {
      this.sfx.bossRoar();
      this.cameras.main.shake(500, 0.006);
    }
    this.emitHud(true);
  }

  private spawnDue(): void {
    while (this.queue.length && this.elapsed >= this.nextSpawnAt && this.aliveCount() < GAME_CONFIG.waves.maxAlive) {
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
    const base = this.lampGlow.getData('base') as number;
    if (base) this.lampGlow.setAlpha(base + 0.06 * Math.sin(now / 900) + 0.04 * Math.sin(now / 137));
    this.updateGestures(now);
    stepCover(this.cover, dt);
    this.layoutCover();
    recoverAim(this.aim, dt, this.cover.t > 0.5);
    const sway = swayOffset(this.aim, this.player.hp, now);
    this.weapon.update(dt, this.cover.t, this.arsenal.reload ? 1 - (this.arsenal.reload.endsAt - now) / gunSpec(this.arsenal.reload.gun).reloadMs : null, sway, now);
    this.drawCrosshair(sway, dt);
    if (this.phase === 'moving') return;

    // A cubierto con el cargador incompleto se recarga solo (respeta la reserva).
    if (this.cover.t >= 1 && canReload(this.arsenal)) this.beginReload();
    const reloaded = tickArsenal(this.arsenal, now);
    if (reloaded) {
      this.sfx.reload();
      this.emitHud(true);
    }

    this.updateReward(dt);
    this.pickup?.update(now);
    if (this.phase === 'break' && now >= this.breakUntil && !this.holdWaves) this.nextStep();

    // Tramo de prueba del fusil (tras el jefe): entran unos pocos infectados.
    if (this.phase === 'reward') this.spawnDue();
    if (this.phase === 'spawning') {
      this.spawnDue();
      if (!this.queue.length && this.aliveCount() === 0 && this.projectiles.length === 0 && this.lobs.length === 0 && !this.boss) this.waveCleared();
    }

    const ctx: EnemyCtx = {
      now,
      canStrike: now >= this.overlayUntil && now - this.player.lastHurtAt >= GAME_CONFIG.player.hurtGraceMs && meleeAllowed(this.director, now),
      covered: isProtected(this.cover),
      lane: this.lane,
      lanes: this.stage.lanes,
      turn: (id) => requestTurn(this.director, id, now),
      done: (id, gap) => releaseTurn(this.director, id, now, gap),
    };
    for (const e of this.enemies) {
      if (!e.alive) continue;
      ctx.canStrike = now >= this.overlayUntil && now - this.player.lastHurtAt >= GAME_CONFIG.player.hurtGraceMs && meleeAllowed(this.director, now);
      if (e instanceof Crow) {
        const cs = e.update(dt, ctx);
        if (cs.announce) {
          this.onTelegraph('cover');
          this.sfx.caw(this.panFor(e.sprite.x), true);
        }
        if (cs.dive) this.sfx.dive(this.panFor(e.sprite.x));
        if (cs.blocked) this.onBlocked(e.sprite.x, false);
        if (cs.damage > 0) {
          this.crowStrike(cs.damage, e);
          if (this.player.hp <= 0) return;
        }
        continue;
      }
      if (e instanceof Leaper) {
        const st = e.update(dt, ctx);
        if (st.windup) {
          this.onTelegraph('cover');
          this.sfx.leapWarn(this.panFor(e.sprite.x));
        }
        if (st.launch) this.sfx.leap(this.panFor(e.sprite.x));
        if (st.blocked) this.onBlocked(e.sprite.x, false, '¡Bloqueado! Remátalo');
        if (st.damage > 0) {
          this.meleeStrike(st.damage, e);
          if (this.player.hp <= 0) return;
        }
        continue;
      }
      if (e instanceof Boss) {
        const st = e.update(dt, ctx);
        if (st.windup) {
          this.onTelegraph('cover', true);
          this.sfx.bossStomp();
          this.time.delayedCall(420, () => this.sfx.bossStomp());
        }
        if (st.launch) {
          this.sfx.bossCharge();
          this.cameras.main.shake(GAME_CONFIG.boss.chargeMs, 0.004);
        }
        if (st.blocked) this.onBlocked(e.sprite.x, true, '¡BLOQUEADO! Está aturdido');
        if (st.damage > 0) {
          this.meleeStrike(st.damage, e);
          if (this.player.hp <= 0) return;
        }
        continue;
      }
      const step = e.update(dt, ctx);
      if (step.damage > 0) {
        this.meleeStrike(step.damage, e);
        if (this.player.hp <= 0) return;
      }
      if (step.prep) this.sfx.meleePrep(this.panFor(e.sprite.x));
      if (step.windup) this.onWindup(e, step.windup);
      if (step.release) this.launch(e, step.release);
    }
    this.enemies = this.enemies.filter((e) => e.state !== 'dead');

    for (const p of this.projectiles) {
      if (p.update(dt)) {
        this.arrive(p);
        if (this.player.hp <= 0) return;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
    for (const l of this.lobs) {
      if (l.update(dt, this.lane, now)) {
        this.lobLand(l);
        if (this.player.hp <= 0) return;
      }
    }
    this.lobs = this.lobs.filter((l) => !l.done);
    this.updatePuddles(dt, now);
    if (this.player.hp <= 0) return;
    this.updatePrepOverlay(now);

    if (now >= this.nextGroanAt && this.enemies.length) {
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (e.alive && e.kind === 'crow') this.sfx.caw(this.panFor(e.sprite.x));
      else if (e.alive && !(e instanceof Leaper && e.state === 'sleeping')) this.sfx.groan(Math.min(1, e.distance / 30), this.panFor(e.sprite.x), e.kind === 'brute' || e.kind === 'boss' ? 0.7 : e.kind === 'runner' ? 1.25 : e.kind === 'elder' ? 0.65 : 1);
      this.nextGroanAt = now + 1400 + Math.random() * 2200;
    }

    // Con poca vida, la viñeta roja late.
    if (this.player.hp > 0 && this.player.hp <= 30 && !this.tweens.isTweening(this.hurtVignette)) {
      this.hurtVignette.setAlpha(0.28 + 0.12 * Math.sin(now / 260));
    }
    this.emitHud();
  }

  /** Tras el descanso: siguiente oleada o siguiente escena. */
  private nextStep(): void {
    if (this.waveIdx + 1 < this.stage.waves.length) {
      this.startWave();
      return;
    }
    const next = nextStage(this.stage.id);
    if (next) this.goToStage(next);
  }

  private waveCleared(): void {
    // Suministro al despejar: algo de munición y de salud (la reserva sigue siendo limitada).
    const sup = this.stage.waveSupply;
    const p = addReserve(this.arsenal, 'pistol', sup.pistol);
    const s = addReserve(this.arsenal, 'shotgun', sup.shotgun);
    const before = this.player.hp;
    this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + sup.heal);
    if (this.player.hp > 30) this.hurtVignette.setAlpha(0);
    if (p || s) this.sfx.pickup();
    const parts = [`+${p} balas`];
    if (this.arsenal.unlocked.shotgun) parts.push(`+${s} cartuchos`);
    const healed = Math.round(this.player.hp - before);
    if (healed > 0) parts.push(`+${healed} de salud`);
    const last = this.waveIdx >= this.stage.waves.length - 1;
    const next = nextStage(this.stage.id);
    this.startBreak(last ? 2600 : 3000);
    this.events$.emit('subtitle', {
      text: last && next ? `Despejado (${parts.join(', ')}). ${next.intro.split('.')[0]}…` : `Despejado: ${parts.join(', ')}. Recarga ahora.`,
      ms: 2800,
    });
    this.emitHud(true);
  }

  /** Transición a otra escena: fundido, tarjeta de título, nueva escena y punto de control. */
  private goToStage(next: StageDef): void {
    this.phase = 'moving';
    this.releaseCover();
    this.gestures.clear();
    this.clearField();
    this.balloon?.destroy();
    this.balloon = null;
    this.rewards.balloon = null;
    this.sfx.door();
    for (let i = 0; i < 5; i++) this.time.delayedCall(120 + i * 230, () => this.sfx.step());
    this.events$.emit('subtitle', null);
    this.tweens.add({ targets: this.blackout, fillAlpha: 1, duration: 600, ease: 'Quad.easeIn', onComplete: () => {
      this.applyStage(next);
      this.waveIdx = -1;
      this.cover = { held: false, t: 0 };
      this.layoutCover();
      this.saveCheckpointNow(0);
      this.events$.emit('stage', { title: next.title, text: next.intro, index: stageIndex(next.id), total: STAGES.length });
      this.tweens.add({ targets: this.blackout, fillAlpha: 0, delay: 900, duration: 900, ease: 'Quad.easeOut', onComplete: () => {
        this.phase = 'break';
        this.breakUntil = this.elapsed + 700;
        this.emitHud(true);
      } });
    } });
    this.emitHud(true);
  }

  /** Limpia enemigos, proyectiles y charcos (cambio de escena, reinicio, final). */
  private clearField(): void {
    for (const e of this.enemies) e.destroy();
    for (const p of this.projectiles) p.destroy();
    for (const l of this.lobs) l.destroy();
    for (const pd of this.puddles) pd.destroy();
    this.enemies = [];
    this.projectiles = [];
    this.lobs = [];
    this.puddles = [];
    this.queue = [];
    this.director = createDirector();
  }

  // ---------- Cobertura y coberturas laterales ----------

  toggleCover(): void {
    if (this.coverOwner === 'button') this.endCover('button');
    else this.startCover('button');
  }

  private startCover(owner: number | 'key' | 'button'): void {
    if (!this.active || this.coverOwner !== null) return;
    this.coverOwner = owner;
    this.cover.held = true;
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

  /** Desliza a la cobertura de al lado (si la hay). Nunca dispara. */
  shiftLane(dir: -1 | 1): void {
    if (!this.active || this.elapsed < this.laneSwitchUntil) return;
    const to = this.lane + dir;
    if (to < 0 || to >= this.stage.lanes) {
      // Sin cobertura en esa dirección: pequeño amago.
      this.tweens.add({ targets: this, barrierShift: dir * 18, duration: 80, yoyo: true });
      return;
    }
    this.lane = to;
    this.laneSwitchUntil = this.elapsed + LN.switchMs;
    this.sfx.laneShift();
    const from = this.camX;
    const target = this.laneMeters(to);
    const prog = { k: 0 };
    this.tweens.add({
      targets: prog,
      k: 1,
      duration: LN.switchMs,
      ease: 'Sine.InOut',
      onUpdate: () => {
        this.camX = Phaser.Math.Linear(from, target, prog.k);
        // La cobertura sale por un lado y entra la nueva por el otro.
        this.barrierShift = Math.sin(Math.PI * prog.k) * -dir * 260;
        this.cameras.main.setScroll(0, this.cameras.main.scrollY + Math.sin(prog.k * Math.PI * 3) * 1.5);
        this.applyCamera();
        this.layoutCover();
      },
      onComplete: () => {
        this.barrierShift = 0;
        this.camX = target;
        this.applyCamera();
        this.layoutCover();
      },
    });
    this.emitHud(true);
  }

  /** Cobertura, oscurecimiento y leve descenso de la cámara según el progreso de la cobertura. */
  private layoutCover(): void {
    const e = Phaser.Math.Easing.Sine.InOut(this.cover.t);
    const top = Phaser.Math.Linear(CV.peekTop, CV.coverTop, e);
    const hidden = H + 30;
    const baseScale = W / this.barrier.width;
    const scale = baseScale * Phaser.Math.Linear(1, COVER_SCALE, e);
    this.barrier.setScale(scale).setPosition(W / 2 + this.barrierShift, Phaser.Math.Linear(hidden, top, this.barrierShown));
    const bottom = this.barrier.y + this.barrier.displayHeight - 4;
    this.barrierBase.setPosition(W / 2, bottom).setSize(W * 2, Math.max(0, H - bottom + 60));
    this.coverDim.setFillStyle(0x05070a, 0.32 * e);
    this.cameras.main.setScroll(0, 34 * e);
  }

  // ---------- Gestos ----------

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.active || this.elapsed < this.inputArmedAt) return;
    // Botón derecho = cubrirse (escritorio).
    if (pointer.rightButtonDown()) {
      this.startCover(pointer.id);
      return;
    }
    const { g, ev } = beginGesture(pointer.id, pointer.x, pointer.y, this.elapsed, pointer.y >= CV.zoneTop);
    this.gestures.set(pointer.id, g);
    this.handleGesture(pointer.id, ev);
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    // Ratón sin pulsar: la mirilla le sigue.
    if (!pointer.isDown && !pointer.wasTouch) this.aimPoint = { x: pointer.x, y: pointer.y };
    const g = this.gestures.get(pointer.id);
    if (!g) return;
    this.handleGesture(pointer.id, moveGesture(g, pointer.x, pointer.y));
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    const g = this.gestures.get(pointer.id);
    this.gestures.delete(pointer.id);
    if (g) this.handleGesture(pointer.id, endGesture(g, this.elapsed));
    this.endCover(pointer.id);
  }

  private updateGestures(now: number): void {
    for (const [id, g] of this.gestures) this.handleGesture(id, tickGesture(g, now));
  }

  private handleGesture(id: number, ev: GestureEvent): void {
    if (!ev || !this.active) return;
    if (ev.type === 'hold') this.startCover(id);
    else if (ev.type === 'release') this.endCover(id);
    else if (ev.type === 'swipe') this.shiftLane(ev.dir);
    else if (ev.type === 'tap') this.tap(ev.x, ev.y);
  }

  /** Toque: recoger el fusil, reventar un globo o disparar al punto (con la oscilación de la mirilla). */
  private tap(x: number, y: number): void {
    const wy = y + this.cameras.main.scrollY;
    if (this.pickup?.contains(x, wy)) {
      this.collectRifle();
      return;
    }
    if (!canShootFromCover(this.cover) || this.elapsed < this.laneSwitchUntil) return;
    this.aimPoint = { x, y };
    const sway = swayOffset(this.aim, this.player.hp, this.elapsed);
    this.fire(x + sway.x, wy + sway.y);
  }

  /** Mirilla: aparece rápido al asomarse; su tamaño refleja la inestabilidad. */
  private drawCrosshair(sway: { x: number; y: number }, dt: number): void {
    const g = this.crosshair;
    g.clear();
    const show = this.active && canShootFromCover(this.cover) && this.elapsed >= this.laneSwitchUntil && !this.pickup?.active;
    this.crossAlpha = Phaser.Math.Clamp(this.crossAlpha + (show ? dt / AIM.showMs : -dt / 80), 0, 1);
    if (this.crossAlpha <= 0) return;
    const x = this.aimPoint.x + sway.x;
    const y = this.aimPoint.y + sway.y + this.cameras.main.scrollY;
    const amp = swayAmplitude(this.aim, this.player.hp);
    const r = 16 + amp * 0.6;
    const a = this.crossAlpha;
    const color = this.arsenal.upgrades.explosive && this.arsenal.active === 'pistol' ? 0xffa24a : 0xf2efe6;
    g.lineStyle(5, 0x000000, 0.45 * a).strokeCircle(x, y, r);
    g.lineStyle(2.5, color, 0.9 * a).strokeCircle(x, y, r);
    const gap = r * 0.45;
    const len = r * 0.7 + 6;
    g.lineStyle(3, color, 0.85 * a);
    g.lineBetween(x - r - len, y, x - gap - r * 0.5, y);
    g.lineBetween(x + gap + r * 0.5, y, x + r + len, y);
    g.lineBetween(x, y - r - len, x, y - gap - r * 0.5);
    g.lineBetween(x, y + gap + r * 0.5, x, y + r + len);
    g.fillStyle(color, a).fillCircle(x, y, 2.5);
    if (this.arsenal.active === 'shotgun') g.lineStyle(1.5, color, 0.35 * a).strokeEllipse(x, y, WC.shotgun.spreadPx * 2.1, WC.shotgun.spreadPx * 1.7);
  }

  // ---------- Ataque físico en primera persona ----------

  /** Preparación: el primer panel aparece tenue según la embestida más avanzada. */
  private updatePrepOverlay(now: number): void {
    let prep = 0;
    for (const e of this.enemies) {
      if (e.kind === 'crow') continue;
      const p = e instanceof Boss ? e.chargeProgress(now) : e.meleePrep(now);
      prep = Math.max(prep, p ?? 0);
    }
    const busy = now < this.overlayUntil;
    const target = busy ? 0 : prep * LG.prepAlpha;
    const a = this.lungePrep.alpha;
    this.lungePrep.setAlpha(target < a ? target : a + (target - a) * 0.25);
  }

  /** Golpe completado: daño, sonido, imagen central, marca de quién golpea y su dirección. */
  private meleeStrike(damage: number, attacker: Enemy): void {
    const applied = this.takeDamage(damage, attacker.kind, true);
    if (!applied) return;
    noteMelee(this.director, this.elapsed);
    this.strikes += 1;
    this.sfx.meleeStrike();
    this.hitFrames += 1;
    this.overlayUntil = this.elapsed + LG.hitMs + LG.recoverMs;
    const sx = W / this.lungeHit.width;
    const sy = H / this.lungeHit.height;
    this.tweens.killTweensOf([this.lungeHit, this.lungeRecover]);
    this.lungePrep.setAlpha(0);
    this.lungeHit.setAlpha(attacker instanceof Boss ? 0.98 : 0.9).setScale(sx * 1.08, sy * 1.08);
    this.tweens.add({ targets: this.lungeHit, scaleX: sx, scaleY: sy, duration: LG.hitMs, ease: 'Quad.easeOut' });
    // Retirada: el tercer panel lleva de vuelta a la vista normal.
    this.time.delayedCall(LG.hitMs, () => {
      this.lungeRecover.setAlpha(0.7);
      this.tweens.add({ targets: this.lungeHit, alpha: 0, duration: 120 });
      this.tweens.add({ targets: this.lungeRecover, alpha: 0, duration: LG.recoverMs, ease: 'Quad.easeIn' });
    });
    this.hitMarker(attacker.sprite.x, `−${Math.round(applied)} ${SOURCE[attacker.kind] ?? ''}`);
    if (this.player.hp <= 0) this.finish('dead');
  }

  /** Golpe de un cuervo en picado: arañazo, plumas y sacudida (sin el fotograma de embestida). */
  private crowStrike(damage: number, crow: Crow): void {
    const applied = this.takeDamage(damage, 'crow', true);
    if (!applied) return;
    noteMelee(this.director, this.elapsed);
    this.strikes += 1;
    this.sfx.meleeStrike();
    const x = crow.sprite.x;
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    g.lineStyle(9, 0x9b1a12, 0.85);
    for (let i = 0; i < 3; i++) g.lineBetween(x - 120 + i * 50, H * 0.32 + i * 18, x - 20 + i * 50, H * 0.58 + i * 18);
    this.tweens.add({ targets: g, alpha: 0, duration: 520, delay: 120, onComplete: () => g.destroy() });
    this.debris.explode(16, Phaser.Math.Clamp(x, 80, W - 80), H * 0.45);
    this.hitMarker(x, `−${Math.round(applied)} cuervo`);
    if (this.player.hp <= 0) this.finish('dead');
  }

  /** Marca roja en el borde por el que llega el golpe y etiqueta de quién lo da. */
  private hitMarker(x: number, label: string): void {
    const side = x < W * 0.38 ? -1 : x > W * 0.62 ? 1 : 0;
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    g.fillStyle(0xd02a1e, 0.75);
    if (side === 0) g.fillTriangle(W / 2 - 90, H - 250, W / 2 + 90, H - 250, W / 2, H - 200);
    else {
      const ex = side < 0 ? 18 : W - 18;
      g.fillTriangle(ex, H * 0.5, ex - side * 46, H * 0.42, ex - side * 46, H * 0.58);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 700, delay: 250, onComplete: () => g.destroy() });
    const tx = Phaser.Math.Clamp(x, 120, W - 120);
    const t = this.add.text(tx, H * 0.36, label, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: '30px', color: '#ff8a7a', stroke: '#140404', strokeThickness: 7 }).setOrigin(0.5).setDepth(1811).setScrollFactor(0);
    this.tweens.add({ targets: t, y: H * 0.31, alpha: 0, duration: 900, delay: 300, onComplete: () => t.destroy() });
  }

  private clearOverlays(): void {
    this.tweens.killTweensOf([this.lungeHit, this.lungeRecover, this.lungePrep]);
    this.lungeHit.setAlpha(0);
    this.lungeRecover.setAlpha(0);
    this.lungePrep.setAlpha(0);
    this.overlayUntil = 0;
  }

  /** Un ataque se estrella contra la cobertura: golpe, chispas, cascotes y rótulo. */
  private onBlocked(x: number, big: boolean, label = '¡Bloqueado!'): void {
    this.blocked += 1;
    if (big) this.sfx.bossBlocked();
    else this.sfx.block();
    this.cameras.main.shake(big ? 320 : 130, big ? 0.014 : 0.006);
    const bx = Phaser.Math.Clamp(x, 120, W - 120);
    this.debris.explode(big ? 34 : 14, bx, this.barrier.y + 18);
    this.sparks.explode(big ? 30 : 12, bx, this.barrier.y + 10 + this.cameras.main.scrollY);
    this.floatText(W / 2, H * 0.42, label, big ? '#ffd27a' : '#e9e4da', big ? 44 : 34);
  }

  private floatText(x: number, y: number, text: string, color = '#e9e4da', size = 34): void {
    const t = this.add.text(x, y, text, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: `${size}px`, color, stroke: '#0b0d10', strokeThickness: 8, align: 'center' }).setOrigin(0.5).setDepth(1812).setScrollFactor(0);
    this.tweens.add({ targets: t, y: y - 70, alpha: 0, duration: 1200, delay: 450, ease: 'Quad.easeIn', onComplete: () => t.destroy() });
  }

  // ---------- Ataques a distancia ----------

  /** Empieza un ataque anunciado que pide cubrirse o moverse (enseñanza de los primeros). */
  private onTelegraph(kind: 'cover' | 'move', boss = false): void {
    this.windups += 1;
    if (kind === 'cover' && !boss && this.coverTeachLeft > 0 && !this.cover.held) {
      this.coverTeachLeft -= 1;
      this.teachingCover = true;
    }
    if (boss && this.boss?.learning) this.teachingCover = true;
  }

  private onWindup(e: Infected, kind: 'rock' | 'spit' | 'lob' | 'leap' | 'charge'): void {
    if (kind === 'lob') {
      this.windups += 1;
      this.sfx.acidWindup(this.panFor(e.sprite.x));
      return;
    }
    this.onTelegraph('cover');
    if (kind === 'spit') this.sfx.acidWindup(this.panFor(e.sprite.x));
    else this.sfx.windup(this.panFor(e.sprite.x));
  }

  private launch(e: Infected, r: { x: number; y: number; distance: number; lane: number; kind: 'rock' | 'spit' | 'lob' }): void {
    this.throws += 1;
    if (r.kind === 'lob') {
      // Cae en la cobertura que ocupas ahora: hay que deslizarse a otra.
      this.lobs.push(new AcidLob(this, r.x, r.y - this.cameras.main.scrollY, this.lane));
      this.sfx.lob(this.panFor(e.sprite.x));
      return;
    }
    this.projectiles.push(new Projectile(this, r.distance, r.lane, r.kind === 'spit' ? 'acid' : 'rock'));
    if (r.kind === 'spit') this.sfx.spit(this.panFor(e.sprite.x));
    this.sfx.whoosh(this.panFor(e.sprite.x));
  }

  private arrive(p: Projectile): void {
    const dmg = projectileDamage(this.cover, p.kind === 'acid' ? SP.spitDamage : undefined);
    if (dmg === 0) {
      this.onBlocked(p.x, false);
      if (p.kind === 'acid') this.sfx.splash();
    } else {
      this.debris.explode(10, W / 2, H * 0.55);
      if (p.kind === 'acid') this.acidSplat();
      this.takeDamage(dmg, p.kind === 'acid' ? 'acid' : 'rock');
    }
    p.destroy();
  }

  private lobLand(l: AcidLob): void {
    const x = laneScreenX(l.lane, this.lane);
    this.sfx.splash();
    this.dust.setParticleScale(0.8, 1.6);
    this.puddles.push(new AcidPuddle(this, l.lane, this.elapsed));
    if (l.lane === this.lane) {
      this.acidSplat();
      this.takeDamage(SP.lobDamage, 'acid');
    } else {
      this.dodged += 1;
      this.floatText(x, LOB_GROUND_Y - 120, '¡Esquivado!', '#d8ff6a', 34);
    }
    l.destroy();
  }

  private acidSplat(): void {
    const g = this.add.graphics().setDepth(1805).setScrollFactor(0);
    for (let i = 0; i < 9; i++) {
      g.fillStyle(i % 2 ? 0x9be84f : 0x6fae2a, 0.55).fillCircle(W * (0.2 + Math.random() * 0.6), H * (0.3 + Math.random() * 0.45), 30 + Math.random() * 60);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 900, delay: 300, onComplete: () => g.destroy() });
  }

  private updatePuddles(dt: number, now: number): void {
    let inside = false;
    this.puddles = this.puddles.filter((pd) => {
      const alive = pd.update(now, this.lane);
      if (alive && pd.lane === this.lane) inside = true;
      return alive;
    });
    if (!inside) {
      this.puddleAcc = 0;
      return;
    }
    this.puddleAcc += dt;
    if (this.puddleAcc >= 500) {
      this.puddleAcc -= 500;
      this.player.lastHurtAt = -Infinity;
      this.takeDamage(SP.puddleDps / 2, 'acid');
    }
  }

  // ---------- Armas ----------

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
    const gun = this.arsenal.active;
    const rounds = this.arsenal.lastRounds;
    this.shots += rounds;
    addShotFatigue(this.aim, gun === 'shotgun' ? 2 : rounds === 3 ? 1.5 : 1);
    const pan = this.panFor(x);
    this.weapon.fire(gun === 'shotgun' ? 1.3 : 0.8);
    this.muzzle(gun === 'shotgun');
    const pellets = gun === 'shotgun' ? pelletPoints(x, y) : null;
    // El globo se acierta como un enemigo: con el disparo del arma activa (centro o perdigones).
    const balloonHit = !!this.balloon && (this.balloon.contains(x, y) || (pellets?.some((pt) => this.balloon!.contains(pt.x, pt.y)) ?? false));
    if (balloonHit) {
      if (gun === 'shotgun') this.sfx.shotgun(pan * 0.4);
      else this.sfx.shot(pan * 0.4);
      this.hits += 1;
      this.reticle(x, y, 'hit');
      this.claimReward();
    } else if (pellets) this.fireShotgun(x, y, pan, pellets);
    else if (gun === 'rifle') {
      // Ráfaga de 3: cada bala con algo de dispersión.
      for (let i = 0; i < rounds; i++) {
        this.time.delayedCall(i * WC.rifle.burstGapMs, () => {
          if (this.phase === 'over') return;
          const sp = WC.rifle.spreadPx;
          if (i > 0) {
            this.weapon.fire(0.7);
            this.muzzle(false);
          }
          this.fireBullet(x + (i ? (Math.random() - 0.5) * sp * 2 : 0), y + (i ? (Math.random() - 0.7) * sp * 2 : 0), pan, 'rifle');
        });
      }
    } else this.fireBullet(x, y, pan, 'pistol');
    const g = this.arsenal.guns[gun];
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
    this.score += 50;
    this.sfx.shatter(pan);
    this.debris.explode(14, proj.x, proj.y - this.cameras.main.scrollY);
    proj.destroy();
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  /** Daño real contra un enemigo (el jefe lleva casco y recibe más aturdido). */
  private damageFor(enemy: Enemy, damage: number, head: boolean): number {
    return enemy instanceof Boss ? enemy.adjustDamage(damage, head) : damage;
  }

  private fireBullet(x: number, y: number, pan: number, gun: 'pistol' | 'rifle'): void {
    if (gun === 'rifle') this.sfx.rifle(pan * 0.4);
    else this.sfx.shot(pan * 0.4);
    const explosive = gun === 'pistol' && this.arsenal.upgrades.explosive;
    const proj = this.projectileAt(x, y);
    if (proj) {
      this.hits += 1;
      this.shatter(proj, pan);
      this.reticle(x, y, 'hit');
      return;
    }
    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const result = resolveShot(targets, x, y, { body: bulletDamage(gun, false), head: bulletDamage(gun, true) });
    if (!result) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      this.reticle(x, y, 'miss');
      if (explosive) {
        const d = groundDistanceAt(y);
        if (d !== null && d < 30) this.explode(x, y, d, null, pan);
      }
      return;
    }
    const enemy = this.enemies.find((e) => e.id === result.targetId)!;
    this.hits += 1;
    if (result.headshot) this.headshots += 1;
    let dmg = this.damageFor(enemy, result.damage, result.headshot);
    if (explosive) dmg += this.damageFor(enemy, WC.pistol.explosiveDirect, false);
    const died = enemy.hit(dmg, this.elapsed);
    this.sfx.hit(result.headshot, pan);
    this.bloodFx(x, y, result.headshot, enemy.sprite.displayHeight);
    this.reticle(x, y, result.headshot ? 'head' : 'hit');
    if (enemy instanceof Boss) this.bossHitText(x, y, dmg, result.headshot);
    if (explosive) this.explode(x, y, enemy.distance, enemy, pan);
    if (died) this.onKill(enemy, result.headshot, pan);
  }

  /** Disparo explosivo: destello naranja, onda visible y daño a los cercanos. */
  private explode(x: number, y: number, distance: number, direct: Enemy | null, pan: number): void {
    this.explosions += 1;
    this.sfx.explosion(pan * 0.5);
    const ppm = project(distance, 0).pxPerMeter;
    const r = WC.pistol.explosiveRadiusM * ppm;
    const ring = this.add.circle(x, y, 10, 0xffa040, 0.55).setStrokeStyle(6, 0xffd27a, 0.95).setDepth(1430).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, radius: r, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
    const glow = this.add.image(x, y, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff9030).setScale(r / 90).setDepth(1431);
    this.tweens.add({ targets: glow, alpha: 0, scale: r / 60, duration: 420, onComplete: () => glow.destroy() });
    this.sparks.explode(26, x, y);
    this.cameras.main.shake(140, 0.005);
    for (const e of this.enemies) {
      if (!e.alive || e === direct) continue;
      const t = e.target().body;
      const ex = t.x + t.w / 2;
      const meters = Math.hypot((ex - x) / ppm, e.distance - distance);
      const dmg = splashDamage(meters);
      if (dmg <= 0) continue;
      const real = this.damageFor(e, dmg, false);
      const died = e.hit(real, this.elapsed, 0.6);
      this.blood.setParticleScale(0.5, 0.08);
      this.blood.explode(8, ex, t.y + t.h * 0.4);
      if (e instanceof Boss) this.bossHitText(ex, t.y + t.h * 0.3, real, false);
      if (died) this.onKill(e, false, pan, 1.2);
    }
  }

  /** Número de daño sobre el jefe: confirma cada impacto válido. */
  private bossHitText(x: number, y: number, dmg: number, head: boolean): void {
    const t = this.add.text(x + (Math.random() - 0.5) * 40, y, `−${Math.round(dmg * 10) / 10}`, { fontFamily: 'Arial Black, Arial, sans-serif', fontSize: head ? '34px' : '28px', color: head ? '#ffd27a' : '#ffffff', stroke: '#140404', strokeThickness: 7 }).setOrigin(0.5).setDepth(1813);
    this.tweens.add({ targets: t, y: y - 80, alpha: 0, duration: 800, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  /** Escopeta: perdigones repartidos en un disco visible; puede alcanzar a varios. */
  private fireShotgun(x: number, y: number, pan: number, pts = pelletPoints(x, y)): void {
    const spec = WC.shotgun;
    this.sfx.shotgun(pan * 0.4);
    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const damageBy = new Map<number, { dmg: number; head: boolean; pellets: number }>();
    const g = this.add.graphics().setDepth(1800);
    g.lineStyle(2, 0xf0d7a6, 0.5).strokeEllipse(x, y, spec.spreadPx * 2.1, spec.spreadPx * 1.7);
    let anyHit = false;
    for (const pt of pts) {
      const proj = this.projectileAt(pt.x, pt.y);
      if (proj) {
        this.shatter(proj, pan);
        anyHit = true;
        continue;
      }
      const r = resolveShot(targets, pt.x, pt.y, { body: pelletDamage(false), head: pelletDamage(true), slop: 4 });
      if (!r) {
        g.fillStyle(0xc9c4b8, 0.7).fillCircle(pt.x, pt.y, 3);
        continue;
      }
      anyHit = true;
      const enemy = this.enemies.find((e) => e.id === r.targetId)!;
      const dmg = this.damageFor(enemy, r.damage * shotgunFalloff(enemy.distance), r.headshot);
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
      if (enemy instanceof Boss) this.bossHitText(x, y, d.dmg, d.head);
      if (died) this.onKill(enemy, d.head, pan);
    }
  }

  private onKill(enemy: Enemy, headshot: boolean, pan: number, bonus = 1): void {
    this.kills += 1;
    this.killsByKind[enemy.kind] = (this.killsByKind[enemy.kind] ?? 0) + 1;
    this.score += Math.round(enemy.stats.score * (headshot ? 2 : 1) * bonus);
    releaseTurn(this.director, enemy.id, this.elapsed, 300);
    this.time.delayedCall(60, () => this.sfx.kill(pan));
    if (enemy instanceof Boss) this.onBossDefeated(enemy);
  }

  /** Cuerpo a cuerpo (cuchillo o hacha): prioriza la embestida más avanzada. */
  melee(): void {
    if (this.pickup?.active) {
      this.collectRifle();
      return;
    }
    if (!this.active || this.elapsed < this.inputArmedAt) return;
    const now = this.elapsed;
    if (!canMelee(this.arsenal, now)) return;
    const spec = meleeSpec(this.arsenal);
    const kind = this.arsenal.melee;
    const urgency = (e: Enemy) => (e instanceof Boss ? (e.stunned ? 2 : -1) : e instanceof Leaper && e.stunned ? 1.5 : e.meleePrep(now) ?? -1);
    const targets = meleeTargets(this.enemies, spec.range, spec.targets, urgency);
    spendMelee(this.arsenal, now, targets.length > 0);
    const first = targets[0]?.target().body;
    const sx = first ? first.x + first.w / 2 : W * 0.5;
    const sy = first ? first.y + first.h * 0.35 - this.cameras.main.scrollY : H * 0.6;
    this.weapon.swing(kind, sx, sy);
    if (kind === 'axe') this.sfx.axe(targets.length > 0);
    else this.sfx.knife(targets.length > 0);
    if (!targets.length) {
      this.meleeMisses += 1;
      this.emitHud(true);
      return;
    }
    const strike = () => {
      for (const target of targets) {
        if (!target.alive) continue;
        this.meleeHits += 1;
        const wasPrepping = target.meleePrep(this.elapsed) !== null;
        const tb = target.target().body;
        const cx = tb.x + tb.w / 2;
        const cy = tb.y + tb.h * 0.35;
        this.slashFx(cx, cy - this.cameras.main.scrollY, kind === 'axe' ? 0xffe0c0 : 0xffffff, kind === 'axe');
        this.blood.setParticleScale(kind === 'axe' ? 1.4 : 1.1, 0.15);
        this.blood.explode(kind === 'axe' ? 26 : 16, cx, cy);
        const dmg = this.damageFor(target, spec.damage, false);
        const died = target.meleeHit(this.elapsed, dmg, spec.knockback, spec.staggerMs);
        if (target instanceof Boss) this.bossHitText(cx, cy, dmg, false);
        if (wasPrepping) {
          // Embestida cortada: el golpe y su fotograma se cancelan.
          this.interrupts += 1;
          this.lungePrep.setAlpha(0);
        }
        if (died) {
          this.meleeKills += 1;
          this.onKill(target, false, this.panFor(cx), 1.5);
        }
      }
      if (kind === 'axe') this.cameras.main.shake(120, 0.006);
      this.emitHud(true);
    };
    if (spec.windupMs > 0) this.time.delayedCall(spec.windupMs, strike);
    else strike();
    this.emitHud(true);
  }

  swapMelee(): void {
    if (!this.arsenal.hasAxe) return;
    const m = swapMelee(this.arsenal);
    this.sfx.switchWeapon();
    this.events$.emit('subtitle', { text: m === 'axe' ? 'Hacha: lenta, pesada, alcanza a dos.' : 'Cuchillo: rápido, corta la embestida.', ms: 1500 });
    this.emitHud(true);
  }

  private slashFx(x: number, y: number, color: number, heavy: boolean): void {
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    g.lineStyle(heavy ? 16 : 10, color, 0.9);
    g.beginPath();
    g.arc(x + 40, y + 90, heavy ? 200 : 170, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(290), false);
    g.strokePath();
    g.lineStyle(3, 0x1a1a1a, 0.6);
    g.beginPath();
    g.arc(x + 40, y + 96, heavy ? 200 : 170, Phaser.Math.DegToRad(205), Phaser.Math.DegToRad(285), false);
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: heavy ? 320 : 240, onComplete: () => g.destroy() });
  }

  reload(): void {
    if (!this.active) return;
    this.beginReload();
  }

  private beginReload(): void {
    if (!startReload(this.arsenal, this.elapsed)) return;
    this.reloadId += 1;
    this.sfx.reloadStart(this.arsenal.active === 'shotgun');
    this.emitHud(true);
  }

  switchWeapon(): void {
    if (!this.active) return;
    const wasReloading = !!this.arsenal.reload;
    const before = this.arsenal.active;
    const to = switchGun(this.arsenal, this.elapsed);
    if (to === before) return;
    this.weapon.setGun(to);
    this.sfx.switchWeapon();
    if (wasReloading) this.events$.emit('subtitle', { text: 'Recarga cancelada al cambiar de arma: las balas siguen en la reserva.', ms: 2400 });
    this.emitHud(true);
  }

  private ammoHint(): void {
    if (this.elapsed < this.nextAmmoHintAt) return;
    this.nextAmmoHintAt = this.elapsed + 4500;
    const g = this.arsenal.guns[this.arsenal.active];
    if (g.reserve > 0) return; // El aviso «Pulsa para recargar» ya lo indica.
    const hasOtherAmmo = unlockedGuns(this.arsenal).some((id) => id !== this.arsenal.active && this.arsenal.guns[id].mag + this.arsenal.guns[id].reserve > 0);
    const text = hasOtherAmmo ? 'Sin munición para esta arma: cambia de arma.' : 'Sin munición. Usa el cuerpo a cuerpo cuando se acerquen.';
    this.events$.emit('subtitle', { text, ms: 2800 });
  }

  private muzzle(big: boolean): void {
    const m = this.weapon.muzzle();
    this.flash.setPosition(m.x, m.y).setAlpha(big ? 0.9 : 0.65).setScale(big ? 1.5 : 1, big ? 1.2 : 0.8);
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

  // ---------- Jefe y recompensa ----------

  private onBossDefeated(boss: Boss): void {
    if (this.bossDefeated) return;
    this.bossDefeated = true;
    this.phase = 'reward';
    this.queue = [];
    recordBossDefeat();
    this.sfx.bossRoar();
    this.cameras.main.shake(600, 0.01);
    this.events$.emit('wave', { title: 'El Defensa cae', sub: 'Primer jefe derrotado' });
    // Los demás huyen o caen: el patio queda despejado para la recompensa.
    for (const e of this.enemies) if (e !== boss && e.alive) e.destroy();
    for (const p of this.projectiles) p.destroy();
    for (const l of this.lobs) l.destroy();
    this.projectiles = [];
    this.lobs = [];
    this.director = createDirector();
    const f = boss.feet;
    const x = Phaser.Math.Clamp(f.x, 160, W - 160);
    const y = Phaser.Math.Clamp(f.y - 40, 760, 1000);
    this.time.delayedCall(900, () => {
      if (this.phase === 'over') return;
      this.pickup = new Pickup(this, 'pickup-rifle', x, y, 300, 'FUSIL DE ASALTO\nToca para recogerlo');
      this.sfx.balloonAppear();
      this.events$.emit('subtitle', { text: 'Ha soltado un fusil de asalto. Tócalo para recogerlo.', ms: 4200 });
      this.emitHud(true);
    });
    this.boss = null;
    this.emitHud(true);
  }

  /** Recoge el fusil una sola vez: desbloqueo guardado, arma equipada y tramo de prueba. */
  private collectRifle(): void {
    if (!this.pickup?.collect() || this.rifleCollected) return;
    this.rifleCollected = true;
    const first = unlockRifle();
    if (!this.arsenal.unlocked.rifle) unlockGun(this.arsenal, 'rifle', this.elapsed, true);
    else {
      addReserve(this.arsenal, 'rifle', 60);
      this.arsenal.guns.rifle.mag = magazineOf(this.arsenal, 'rifle');
      switchGun(this.arsenal, this.elapsed, 'rifle');
    }
    this.weapon.setGun('rifle');
    this.sfx.weaponPickup();
    this.events$.emit('unlock', { title: 'Fusil de asalto desbloqueado', text: first ? 'Guardado: queda en tu arsenal. Cada toque dispara una ráfaga de tres.' : 'Ya estaba en tu arsenal: munición recargada.' });
    this.pickup = null;
    // Tramo breve de prueba: unos infectados lentos por el portón y la salida disponible.
    this.exitReady = true;
    this.queue = [
      { kind: 'walker', lane: -0.3, delayMs: 2600 },
      { kind: 'walker', lane: 0.35, delayMs: 1500 },
      { kind: 'walker', lane: 0.0, delayMs: 1800 },
      { kind: 'runner', lane: -0.5, delayMs: 2200 },
    ];
    this.nextSpawnAt = this.elapsed + 2600;
    this.time.delayedCall(2800, () => this.events$.emit('subtitle', { text: 'Prueba el fusil con los que entran por el portón. Cuando quieras, pulsa «Salir de la misión».', ms: 5200 }));
    this.emitHud(true);
  }

  /** Salida de la misión tras el jefe: resumen final (se registra una sola vez). */
  exitMission(): void {
    if (!this.exitReady || this.completed || this.phase === 'over') return;
    this.completed = true;
    recordCompletion();
    this.finish('complete');
  }

  // ---------- Daño y fin ----------

  private takeDamage(damage: number, source: string, melee = false): number {
    const applied = hurtPlayer(this.player, damage, this.elapsed);
    if (!applied) return 0;
    if (!melee) this.sfx.hurt();
    else this.sfx.heartbeat(0.3);
    this.cameras.main.shake(melee ? 220 : 180, melee ? 0.016 : 0.012);
    this.tweens.killTweensOf(this.hurtVignette);
    this.hurtVignette.setAlpha(0.95);
    this.tweens.add({ targets: this.hurtVignette, alpha: this.player.hp <= 30 ? 0.3 : 0, duration: 650, ease: 'Quad.easeOut' });
    this.events$.emit('hurt', { damage: applied, hp: this.player.hp, source: SOURCE[source] ?? source });
    this.emitHud(true);
    if (!melee && this.player.hp <= 0) this.finish('dead');
    return applied;
  }

  private finish(outcome: 'dead' | 'complete'): void {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.queue = [];
    this.gestures.clear();
    this.balloon?.destroy();
    this.balloon = null;
    this.releaseCover();
    // Nada pendiente: ni recargas, ni objetos, ni imágenes de golpe.
    resetActions(this.arsenal);
    for (const p of this.projectiles) p.destroy();
    for (const l of this.lobs) l.destroy();
    for (const pd of this.puddles) pd.destroy();
    this.projectiles = [];
    this.lobs = [];
    this.puddles = [];
    if (outcome === 'dead') this.time.delayedCall(LG.hitMs + LG.recoverMs, () => this.clearOverlays());
    else this.clearOverlays();
    this.sfx.stopAmbient();
    if (outcome === 'dead') {
      this.sfx.gameOver();
      this.cameras.main.shake(400, 0.02);
      this.tweens.add({ targets: this.hurtVignette, alpha: 0.85, duration: 600 });
      this.emitOver(outcome);
      return;
    }
    this.sfx.pickup();
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    // Cierre: el patio se apaga y la interfaz muestra el resumen.
    this.cameras.main.fadeOut(1100, 6, 7, 9);
    this.time.delayedCall(1100, () => this.emitOver(outcome));
    this.emitHud(true);
  }

  private emitOver(outcome: 'dead' | 'complete'): void {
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
    if (outcome === 'complete') clearCheckpoint();
    this.events$.emit('subtitle', null);
    this.emitHud(true);
    this.events$.emit('gameOver', {
      outcome,
      missionTitle: MISSION.title,
      completeText: MISSION.completeText,
      stageTitle: this.stage.title,
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      meleeKills: this.meleeKills,
      blocked: this.blocked,
      dodged: this.dodged,
      best,
      newBest,
      checkpoint: outcome === 'dead' ? this.checkpoint?.label ?? null : null,
      rifleUnlocked: loadSave().unlocks.rifle,
      bossDefeated: this.bossDefeated,
    });
  }

  // ---------- Utilidades ----------

  private spawn(order: MissionSpawn): void {
    const distance = order.distance ?? this.stage.spawnDistance;
    const speed = 1;
    if (order.kind === 'crow') this.enemies.push(new Crow(this, order.lane < 0 ? -1 : 1, speed));
    else if (order.kind === 'leaper' || order.kind === 'sleeper') {
      const l = new Leaper(this, order.kind, order.lane, speed, distance);
      if (order.kind === 'sleeper') l.wakeAt = this.elapsed + 3200;
      this.enemies.push(l);
    } else if (order.kind === 'boss') {
      this.boss = new Boss(this, distance);
      this.enemies.push(this.boss);
    } else this.enemies.push(new Infected(this, order.kind, order.lane, speed, distance));
    this.spawnedTotal += 1;
    this.emitHud(true);
  }

  private launchBalloon(reward: Reward): void {
    if (this.phase === 'over' || this.phase === 'moving' || this.balloon) return;
    if (!offer(this.rewards, reward)) return;
    const x = reward === 'capacity' ? 250 : reward === 'explosive' ? 470 : 360;
    this.balloon = new RewardBalloon(this, reward, x);
    this.sfx.balloonAppear();
    const what = reward === 'capacity' ? 'cargador ampliado' : reward === 'explosive' ? 'balas explosivas' : 'botiquín y munición';
    this.events$.emit('subtitle', { text: `Globo de suministro (${what}). Dispárale antes de que toque el suelo.`, ms: 3400 });
    this.emitHud(true);
  }

  private updateReward(dt: number): void {
    const t = this.rewards;
    const lost = stepBalloon(t, dt);
    if (lost) {
      this.balloon?.land();
      this.balloon = null;
      this.sfx.balloonLost();
      this.events$.emit('subtitle', { text: lost === 'supply' ? 'El globo ha caído: suministros perdidos.' : 'El globo ha caído. Volverá a salir en la siguiente oleada.', ms: 2800 });
      this.emitHud(true);
    } else if (t.balloon && this.balloon) this.balloon.layout(t.balloon.age);
  }

  private claimReward(): void {
    const reward = claim(this.rewards);
    if (!reward) return;
    const a = this.arsenal;
    let title: string;
    let text: string;
    let pop: string;
    if (reward === 'capacity') {
      upgradeCapacity(a);
      title = 'Cargador ampliado';
      text = `La pistola pasa de ${WC.pistol.magazine} a ${WC.pistol.upgradedMagazine} balas por cargador.`;
      pop = `${WC.pistol.upgradedMagazine} BALAS`;
    } else if (reward === 'explosive') {
      upgradeExplosive(a);
      if (a.active !== 'pistol') {
        switchGun(a, this.elapsed, 'pistol');
        this.weapon.setGun('pistol');
      }
      a.guns.pistol.mag = magazineOf(a, 'pistol');
      title = 'Balas explosivas';
      text = 'Cada disparo de pistola estalla y alcanza a los infectados cercanos.';
      pop = 'EXPLOSIVAS';
    } else {
      const before = this.player.hp;
      this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + GAME_CONFIG.balloon.supplyHeal);
      if (this.player.hp > 30) this.hurtVignette.setAlpha(0);
      const p = addReserve(a, 'pistol', GAME_CONFIG.balloon.supplyPistol);
      const s = addReserve(a, 'shotgun', GAME_CONFIG.balloon.supplyShells);
      title = 'Suministros';
      text = `+${Math.round(this.player.hp - before)} de salud, +${p} balas${a.unlocked.shotgun ? `, +${s} cartuchos` : ''}.`;
      pop = 'SUMINISTROS';
    }
    this.balloon?.pop(pop);
    this.balloon = null;
    this.sfx.balloonPop();
    this.events$.emit('unlock', { title, text });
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

  /** Ataque anunciado en curso que pide cubrirse / moverse. */
  private threatNow(): 'cover' | 'move' | null {
    if (this.phase === 'over' || this.phase === 'moving') return null;
    if (this.lobs.some((l) => l.lane === this.lane) || this.puddles.some((p) => p.lane === this.lane && p.active)) return 'move';
    if (isProtected(this.cover)) return null;
    const cover = this.projectiles.length > 0 || this.enemies.some((e) => e.alive && (
      (e instanceof Infected && e.windingUp && e.windup !== 'lob') ||
      (e instanceof Crow && e.attacking) ||
      ((e instanceof Leaper || e instanceof Boss) && e.threatening)
    ));
    return cover ? 'cover' : null;
  }

  private promptNow(threat: 'cover' | 'move' | null): Prompt {
    if (this.pickup?.active) return 'pickup';
    if (threat === 'move') return 'move';
    if (threat === 'cover' && !this.cover.held) {
      const bossLearning = !!this.boss && this.boss.threatening && this.boss.learning;
      if (this.teachingCover || bossLearning) return 'cover';
    }
    if (threat !== 'cover') this.teachingCover = false;
    const a = this.arsenal;
    if (lowAmmo(a) && this.phase !== 'moving') return 'reload';
    return null;
  }

  /** Envía el HUD solo cuando cambia algo visible (evita renders de React en cada fotograma). */
  private emitHud(force = false): void {
    const now = this.elapsed;
    const a = this.arsenal;
    const threat = this.threatNow();
    const rb = this.rewards.balloon;
    const boss = this.boss;
    const ammo = (id: 'pistol' | 'shotgun' | 'rifle') => ({ ...a.guns[id], magazine: magazineOf(a, id) });
    const hud: HudState = {
      stageId: this.stage.id,
      stageTitle: this.stage.title,
      stageIndex: stageIndex(this.stage.id),
      stageCount: STAGES.length,
      hp: Math.ceil(this.player.hp),
      maxHp: GAME_CONFIG.player.maxHp,
      wave: Math.max(1, this.waveIdx + 1),
      totalWaves: this.stage.waves.length,
      score: this.score,
      kills: this.kills,
      alive: this.aliveCount(),
      weapon: a.active,
      weapons: unlockedGuns(a),
      nextWeapon: nextGun(a),
      ammo: { pistol: ammo('pistol'), shotgun: ammo('shotgun'), rifle: ammo('rifle') },
      capacity: a.upgrades.capacity,
      explosive: a.upgrades.explosive,
      reloading: a.reload ? { gun: a.reload.gun, ms: gunSpec(a.reload.gun).reloadMs, id: this.reloadId } : null,
      canReload: canReload(a),
      lowAmmo: lowAmmo(a),
      melee: a.melee,
      hasAxe: a.hasAxe,
      meleeReady: canMelee(a, now),
      meleeInRange: this.enemies.some((e) => e.inKnifeRange),
      meleeThreat: this.enemies.some((e) => e.inKnifeRange && (e.meleePrep(now) !== null || (e instanceof Leaper && e.stunned) || (e instanceof Boss && e.stunned))),
      covered: this.cover.held,
      threat,
      prompt: this.promptNow(threat),
      lane: this.lane,
      lanes: this.stage.lanes,
      coverName: this.stage.coverName,
      boss: boss ? { name: GAME_CONFIG.boss.name, hp: Math.ceil(boss.hp), max: boss.maxHp, state: boss.state, enraged: boss.enraged } : null,
      exitReady: this.exitReady && this.phase !== 'over',
      balloon: rb ? { reward: rb.reward, secondsLeft: Math.ceil((GAME_CONFIG.balloon.fallMs - rb.age) / 1000) } : null,
    };
    const key = JSON.stringify(hud);
    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;
    this.events$?.emit('hud', hud);
  }

  // ---------- Pruebas ----------

  debugDamage(amount: number): void {
    this.player.lastHurtAt = -Infinity;
    this.takeDamage(amount, 'debug');
  }

  debugHoldWaves(hold: boolean): void {
    this.holdWaves = hold;
  }

  debugClearWave(): void {
    for (const e of this.enemies) releaseTurn(this.director, e.id, this.elapsed, 0);
    this.queue = [];
    for (const e of this.enemies) e.destroy();
    this.enemies = [];
    for (const p of this.projectiles) p.destroy();
    for (const l of this.lobs) l.destroy();
    this.projectiles = [];
    this.lobs = [];
    this.boss = null;
    this.director = createDirector();
  }

  debugSpawn(kind: InfectedKind, distance: number, lane = 0): void {
    this.spawn({ kind, lane, delayMs: 0, distance });
  }

  /** Solo pruebas: salta a una escena (y oleada) concretas. */
  debugStage(id: StageId, wave = 0): void {
    if (this.phase === 'idle' || this.phase === 'over') return;
    this.debugClearWave();
    this.applyStage(getStage(id));
    // Como al entrar en la escena: punto de control al empezar.
    if (wave === 0) this.saveCheckpointNow(0);
    this.waveIdx = wave - 1;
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

  /** Solo pruebas: vida del jefe. */
  debugBossHp(hp: number): void {
    if (this.boss) this.boss.hp = hp;
    this.emitHud(true);
  }

  stats() {
    const a = this.arsenal;
    return {
      phase: this.phase,
      paused: this.paused,
      stage: this.stage.id,
      wave: this.waveIdx + 1,
      totalWaves: this.stage.waves.length,
      hp: this.player.hp,
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      alive: this.aliveCount(),
      pendingSpawns: this.queue.length,
      spawnedTotal: this.spawnedTotal,
      elapsed: this.elapsed,
      creates: createCount,
      weapon: a.active,
      weapons: unlockedGuns(a),
      mag: a.guns[a.active].mag,
      reserve: a.guns[a.active].reserve,
      magazine: magazineOf(a, a.active),
      guns: { pistol: { ...a.guns.pistol }, shotgun: { ...a.guns.shotgun }, rifle: { ...a.guns.rifle } },
      upgrades: { ...a.upgrades },
      melee: a.melee,
      hasAxe: a.hasAxe,
      reloading: !!a.reload,
      meleeReady: canMelee(a, this.elapsed),
      meleeHits: this.meleeHits,
      meleeMisses: this.meleeMisses,
      meleeKills: this.meleeKills,
      interrupts: this.interrupts,
      strikes: this.strikes,
      hitFrames: this.hitFrames,
      overlay: { prep: this.lungePrep.alpha, hit: this.lungeHit.alpha, recover: this.lungeRecover.alpha },
      cover: this.cover.t,
      coverHeld: this.cover.held,
      coverOwner: this.coverOwner,
      lane: this.lane,
      lanes: this.stage.lanes,
      camX: this.camX,
      projectiles: this.projectiles.length,
      lobs: this.lobs.length,
      puddles: this.puddles.length,
      blocked: this.blocked,
      dodged: this.dodged,
      windups: this.windups,
      throws: this.throws,
      explosions: this.explosions,
      introAudio: this.sfx.introActive,
      killsByKind: { ...this.killsByKind },
      balloon: this.balloon ? { ...this.balloon.position, reward: this.balloon.reward } : null,
      rewardsClaimed: [...this.rewards.claimed],
      boss: this.boss ? { hp: this.boss.hp, state: this.boss.state, charges: this.boss.charges, blocks: this.boss.blocks, learning: this.boss.learning, distance: this.boss.distance } : null,
      bossDefeated: this.bossDefeated,
      pickup: this.pickup?.active ? this.pickup.position : null,
      rifleCollected: this.rifleCollected,
      exitReady: this.exitReady,
      checkpoint: this.checkpoint ? { stage: this.checkpoint.stage, wave: this.checkpoint.wave, label: this.checkpoint.label } : null,
      aim: { x: this.aimPoint.x, y: this.aimPoint.y, amp: swayAmplitude(this.aim, this.player.hp), fatigue: this.aim.fatigue, visible: this.crossAlpha },
      weaponView: this.weapon.bounds,
      director: { holder: this.director.holder },
      bossWave: BOSS_WAVE,
    };
  }

  targets() {
    const now = this.elapsed;
    return this.enemies
      .filter((e) => e.alive)
      .map((e) => ({
        ...e.target(),
        kind: e.kind,
        hp: e.hp,
        state: e.state,
        windingUp: e.windingUp,
        windup: e instanceof Infected ? e.windup : null,
        prep: e.meleePrep(now),
        inKnife: e.inKnifeRange,
        threatening: e instanceof Leaper || e instanceof Boss ? e.threatening : false,
      }));
  }

  projectilesInfo() {
    return {
      projectiles: this.projectiles.map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, r: p.radius, progress: p.progress })),
      lobs: this.lobs.map((l) => ({ lane: l.lane, progress: l.progress })),
      puddles: this.puddles.map((p) => ({ lane: p.lane })),
    };
  }
}
