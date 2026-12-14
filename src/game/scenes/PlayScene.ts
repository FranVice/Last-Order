import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind } from '../config';
import type { Emitter, GameEvents, HudState, Prompt, ShopState } from '../bridge';
import type { Sfx } from '../audio/Sfx';
import { BAT_TEXTURE, bossName } from '../data/misiones/skins';
import { Infected } from '../entities/Infected';
import { Crow } from '../entities/Crow';
import { Foreman, type ForemanTool } from '../entities/Foreman';
import { planStaffBatch, staffBatchSize } from '../systems/foreman';
import { Projectile } from '../entities/Projectile';
import { RewardBalloon } from '../entities/RewardBalloon';
import { Pickup } from '../entities/Pickup';
import { Ally } from '../entities/Ally';
import type { EnemyCtx } from '../entities/types';
import { claim, createRewardTrack, offer, pendingRetry, stepBalloon, type Reward, type RewardTrack } from '../systems/rewards';
import { hurtPlayer, resolveShot, type PlayerState, type Box, type Target } from '../systems/combat';
import { canShootFromCover, isProtected, stepCover, type CoverState } from '../systems/cover';
import {
  addReserve,
  addGrenade,
  bulletDamage,
  burstOf,
  burstSpreadOf,
  equipMod as equipRifleMod,
  grenadeDamage,
  hollowBodyDamage,
  nextAmmo,
  reloadMsOf,
  rifleSplashDamage,
  selectAmmo as selectRifleAmmo,
  takeRound,
  spendGrenade,
  type AmmoType,
  type SpecialAmmo,
  type GunId,
  type RifleMod,
  GUNS,
  gunSpec,
  canMelee,
  canReload,
  createArsenal,
  giveAxe,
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
import { beginGesture, endGesture, moveGesture, tickGesture, type Gesture, type GestureEvent } from '../systems/gesture';
import { createDirector, meleeAllowed, noteMelee, releaseTurn, requestTurn, type Director } from '../systems/director';
import { clearCheckpoint, loadBonusAttempt, loadSave, recordCompletion, saveCheckpoint, startRun, storeBonusAttempt, unlockRifle, type Checkpoint } from '../systems/save';
import { bonusBefore, bonusDef, newAttempt, type BonusAttempt, type BonusDef, type BonusSlot } from '../systems/carnival';
import type { CarnivalScene } from './CarnivalScene';
import {
  coinsFor,
  copyWallet,
  DIFFICULTY_TUNING,
  emptyWallet,
  itemById,
  PHASE_ONE_TIER,
  purchase,
  restoreWallet,
  TEST_COINS,
  TEST_TIER,
  CATALOG,
  rexUpgradesOf,
  type Difficulty,
  type ItemId,
  type Wallet,
  sell as sellAmmo,
  buyAmmo as buyGunAmmo,
} from '../systems/economy';
import { BOSS_WAVE, MISSION, STAGES, TOTAL_WAVES, getStage, globalWave, isMainStage, isRouteStage, nextStage, stageIndex, type MissionSpawn, type StageDef, type StageId } from '../mission';
import { SEQUENCES, sequenceFrom, type SequenceDef, type SequenceId } from '../data/sequences';
import { SequencePlayer } from './SequencePlayer';
import { Bear } from '../entities/Bear';
import { bearSwipeDamage } from '../systems/forest';
import { groundDistanceAt, project, setCameraX, setView } from '../systems/perspective';
import { RexView, type RexAim } from '../entities/RexView';
import {
  autoCheck,
  bruise,
  command as rexCommandOf,
  cooldownLeft,
  cooldownMs as rexCooldownMs,
  distractMs,
  effectFor,
  pickTargets,
  recall,
  restoreRex,
  rexReady,
  snapshotRex,
  stepRex,
  woundDamage,
  type Rex,
  type RexCandidate,
} from '../systems/rex';
import { createRadio, pushRadio, silence, stepRadio, PRIORITY, type Radio, type RadioKind, type RadioPriority, type VegaMood } from '../systems/radio';
import { canOffer, claimReward, completedCount, settleInterrupted, transition, type LoreLog, type MissionLog } from '../systems/sidequests';
import { ALLY_LOOKS, detourStage, missionAt, missionDef, type MissionId, type SideMissionDef } from '../data/misiones/misiones';
import { storeMissions } from '../systems/save';
import { MISSION_ECHOES, STATIC_LINE, SKIN_THREAT_RADIO, THREAT_RADIO, ZONE_RADIO, ammoLine, type RadioLine } from '../data/misiones/radio';

type Phase = 'idle' | 'break' | 'spawning' | 'moving' | 'reward' | 'over' | 'bonus';
type Enemy = Infected | Crow | Foreman | Bear;

const BEST_KEY = 'lastorder.best';
const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
const CV = GAME_CONFIG.cover;
const WC = GAME_CONFIG.weapons;
const LG = GAME_CONFIG.lunge;
const LN = GAME_CONFIG.lanes;
/** Profundidad de la capa de oclusión: tapa a los infectados a más de ~3,8 m (los que pasan por detrás del objeto). */
const OCC_DEPTH = 962;
/** Tamaño real de las herramientas que lanza El Encargado (m). */
const TOOL_SIZE_M: Record<ForemanTool, number> = { wrench: 0.36, hammer: 0.34, socket: 0.2 };
/** Profundidad del objeto a cubierto: por delante de todos los infectados, por detrás del oscurecido. */
const COVERED_OCC_DEPTH = 1510;
/** Tras empezar una secuencia, un toque la salta solo pasado este tiempo (el último disparo no la salta). */
const SKIP_ARM_MS = 500;
/** Escala de la cobertura a cubierto (está mucho más cerca de los ojos). */
const COVER_SCALE = 1.9;
/** Escala a cubierto de las coberturas en primer plano (0.9.1): casi fija, sin saltos de perspectiva. */
const FRAME_COVER_SCALE = 1.04;
/** Tras empezar la partida, se ignora la entrada un instante (el toque que cerró la intro no dispara). */
const INPUT_ARM_MS = 450;
/** Desplazamiento del fondo por metro de cámara (parallax lejano). */
const BG_PARALLAX = 95;
/** Avisos de «Mantén pulsado para cubrirte» antes de los primeros ataques. */
const COVER_TEACH = 3;
const SOURCE: Record<string, string> = {
  walker: 'infectado', runner: 'corredor', brute: 'bruto', thrower: 'lanzador', crow: 'cuervo', rock: 'piedra',
  worker: 'operario', clerk: 'empleada', foreman: 'El Encargado', tool: 'herramienta',
  wolf: 'lobo', hunter: 'cazador', bear: 'El Oso', shot: 'disparo',
};
/** Nivel de la tienda en la Fase 2 (camino forestal): se desbloquean las compras de nivel 2. */
const PHASE_TWO_TIER = 2;

let createCount = 0;

/**
 * 0.14 · Ofertas automáticas de misión. En las pruebas automatizadas (?debug=1) se apagan salvo
 * con &misiones=1, para que los recorridos antiguos no se queden esperando una respuesta; la
 * prueba de la 0.14 las ofrece con el gancho de depuración.
 */
function autoOffers(): boolean {
  if (typeof window === 'undefined') return true;
  const q = new URLSearchParams(window.location.search);
  return !q.has('debug') || q.has('misiones');
}

export class PlayScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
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
  private director: Director = createDirector();
  /** Quién mantiene la cobertura: id de puntero, 'key', 'button' o null. */
  private coverOwner: number | 'key' | 'button' | null = null;
  private gestures = new Map<number, Gesture>();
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
  /** 0.13 · golpes del Coloso contra la barrera de hormigón y si ya está destruida (sin protección). */
  private barrierHits = 0;
  private coverBroken = false;
  private barrierWarned = false;
  private barrierShift = 0;
  /** Fin del fotograma de golpe/retirada en curso (no se superponen). */
  private overlayUntil = 0;
  /** Solo pruebas: no empezar oleadas nuevas. */
  private holdWaves = false;
  private checkpoint: Checkpoint | null = null;
  private resumeFrom: Checkpoint | null = null;
  private balloon: RewardBalloon | null = null;
  private rewards: RewardTrack = createRewardTrack();
  private reloadId = 0;
  /** Jefe del almacén (0.10) y empleados que ha llamado. */
  private foreman: Foreman | null = null;
  /** 0.11 · el oso (jefe de la entrada del pueblo) y las cuentas del bosque. */
  private bear: Bear | null = null;
  private colossusRages = 0;
  private hunterShots = 0;
  private hunterMisses = 0;
  private hunterHits = 0;
  private flocks = 0;
  private bearSwipesLanded = 0;
  private bearSwipesBlocked = 0;
  private packsSpawned = 0;
  private lastPack = 0;
  private staffSummoned = 0;
  /** 0.11.1 · tandas de empleados: inicio del combate, tanda pendiente, entradas en cola y tamaños. */
  private foremanStartAt = 0;
  private staffPending = false;
  private staffQueue: { at: number; kind: 'worker' | 'clerk'; lane: number }[] = [];
  private staffBatches: number[] = [];
  private bossDefeated = false;
  private pickup: Pickup | null = null;
  private rifleCollected = false;
  private exitReady = false;
  private completed = false;
  /** 0.13 · Bonus Track: puestos ya vistos en esta escena (evita volver a entrar) y continuación. */
  private bonusSeen = new Set<BonusSlot>();
  private bonusThen: (() => void) | null = null;
  private bonusLog: { slot: BonusSlot; coins: number; skipped: boolean }[] = [];
  private killsByKind: Record<string, number> = {};
  /** 0.9 · monedas, dificultad y Armamento. */
  private wallet: Wallet = emptyWallet();
  private difficulty: Difficulty = 'normal';
  private coinGain: { amount: number; id: number } | null = null;
  private coinHinted = false;
  private shopOpen = false;
  private lastBuyNonce = -1;
  private lastSellNonce = -1;
  private lastAmmoNonce = -1;
  private testShop = false;
  private grenadeArmed = false;
  private grenadeThrows = 0;
  private grenadeKills = 0;
  private specialShots: Record<string, number> = {};
  private pierces = 0;

  private bg!: Phaser.GameObjects.Image;
  private fogFar!: Phaser.GameObjects.TileSprite;
  private fogNear!: Phaser.GameObjects.TileSprite;
  private rain!: Phaser.GameObjects.Particles.ParticleEmitter;
  private lampGlow!: Phaser.GameObjects.Image;
  private hurtVignette!: Phaser.GameObjects.Image;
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
  /** Capa de oclusión del punto: el objeto de cobertura en su sitio, por delante de los infectados lejanos. */
  private occ!: Phaser.GameObjects.Image;
  /** Cámara de lo fijo en pantalla (viñetas, avisos, secuencias): no se acerca al cubrirse. */
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  /** Carreras y secuencias cinematográficas entre puntos. */
  private seq!: SequencePlayer;
  /** Fin de fase: umbral del almacén, fusil y salida. */
  private finale = false;
  private blackout!: Phaser.GameObjects.Rectangle;

  // ---------- 0.14 · Rex, la radio de Vega y las misiones opcionales ----------
  private rex: Rex = restoreRex(null);
  private rexView: RexView | null = null;
  private rexAuto = true;
  private rexAim = new Map<number, RexAim>();
  private radio: Radio = createRadio();
  private radioOnline = false;
  private nextRadioCheckAt = 0;
  private missionLog: MissionLog = {};
  private lore: LoreLog = [];
  private runId = '';
  private offerSeen = new Set<MissionId>();
  private offer: { def: SideMissionDef; then: () => void; deadline: number } | null = null;
  private offerSeq = 0;
  private detour: { def: SideMissionDef; step: number; returnTo: StageDef } | null = null;
  private objectives: (Pickup | Ally)[] = [];
  /** 0.15 · sanitarios en escolta (evacuación) y control de su final. */
  private escort: Ally[] = [];
  private escortDone = false;
  private allyHintAt = 0;
  private allyAlertAt = 0;
  /** 0.15 · la vista está dentro (interior de la ambulancia): sin cobertura de la escena. */
  private insideView = false;

  constructor() {
    super('Play');
  }

  init(data: { autostart?: boolean; checkpoint?: Checkpoint | null; difficulty?: Difficulty }): void {
    this.resumeFrom = data?.checkpoint ?? null;
    // La dificultad la fija la partida: la del punto de control, o la elegida al empezar.
    this.difficulty = this.resumeFrom?.difficulty ?? data?.difficulty ?? (this.registry.get('difficulty') as Difficulty | undefined) ?? 'normal';
    this.registry.set('difficulty', this.difficulty);
    this.testShop = typeof window !== 'undefined' && (() => {
      const q = new URLSearchParams(window.location.search);
      return q.has('debug') && q.get('tienda') === 'prueba';
    })();
    this.wallet = this.resumeFrom ? restoreWallet(this.resumeFrom.wallet) : emptyWallet();
    if (this.testShop && !this.resumeFrom) this.wallet.coins = TEST_COINS;
    this.coinGain = null;
    this.coinHinted = this.wallet.coins > 0;
    this.shopOpen = false;
    this.lastBuyNonce = -1;
    this.lastSellNonce = -1;
    this.lastAmmoNonce = -1;
    this.bonusSeen = new Set();
    this.bonusThen = null;
    this.bonusLog = [];
    this.grenadeArmed = false;
    this.grenadeThrows = this.grenadeKills = this.pierces = 0;
    this.specialShots = {};
    this.stage = this.resumeFrom ? getStage(this.resumeFrom.stage) : STAGES[0];
    this.holdWaves = false;
    this.rewards = createRewardTrack(this.resumeFrom?.rewards ?? []);
    this.balloon = null;
    this.reloadId = 0;
    this.killsByKind = {};
    // Estado limpio en cada (re)inicio: nada se arrastra de la partida anterior.
    this.enemies = [];
    this.projectiles = [];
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
    // Partida nueva tras terminar la fase: vuelven el saldo y lo comprado en Armamento
    // (munición especial, granadas, mejoras del fusil, ametralladora). Las armas que se
    // consiguen por el camino y la munición normal empiezan como siempre.
    if (!this.resumeFrom) this.applyCarry();
    this.director = createDirector();
    this.coverOwner = null;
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
    this.checkpoint = this.resumeFrom;
    this.foreman = null;
    this.staffSummoned = 0;
    this.staffPending = false;
    this.staffQueue = [];
    this.staffBatches = [];
    this.bear = null;
    this.hunterShots = this.hunterMisses = this.hunterHits = this.flocks = this.colossusRages = 0;
    this.bearSwipesLanded = this.bearSwipesBlocked = this.packsSpawned = this.lastPack = 0;
    this.bossDefeated = false;
    this.pickup = null;
    this.rifleCollected = false;
    this.exitReady = false;
    this.completed = false;
    this.finale = false;
    this.rex = restoreRex(this.resumeFrom?.rex ?? null, 0);
    this.rexAim = new Map();
    this.rexAuto = (this.registry.get('rexAuto') as boolean | undefined) ?? GAME_CONFIG.rex.autoDefault;
    this.radio = createRadio();
    this.radioOnline = false;
    this.nextRadioCheckAt = 0;
    const sv = loadSave();
    this.missionLog = sv.missions;
    this.lore = [...sv.lore];
    this.runId = sv.bonus.run;
    this.offerSeen = new Set();
    this.offer = null;
    this.detour = null;
    this.objectives = [];
    this.escort = [];
    this.escortDone = false;
    this.allyHintAt = 0;
    this.insideView = false;
    this.allyAlertAt = 0;
    this.registry.set('autostart', !!data?.autostart);
  }

  create(): void {
    createCount += 1;
    this.events$ = this.registry.get('events');
    this.sfx = this.registry.get('sfx');

    // El reloj y las interpolaciones sobreviven al reinicio: se dejan siempre en marcha.
    this.time.paused = false;
    this.tweens.resumeAll();
    this.cameras.main.setScroll(0, 0).setZoom(1);
    this.cameras.main.resetFX();
    this.cameras.main.removeAllListeners(Phaser.Cameras.Scene2D.Events.SHAKE_START);
    this.cameras.main.removeAllListeners(Phaser.Cameras.Scene2D.Events.FADE_OUT_START);
    this.cameras.main.removeAllListeners(Phaser.Cameras.Scene2D.Events.FADE_IN_START);
    const oldUi = this.cameras.getCamera('ui');
    if (oldUi) this.cameras.remove(oldUi);
    this.uiCam = this.cameras.add(0, 0, W, H, false, 'ui');
    // La cámara fija acompaña las sacudidas y fundidos de la principal.
    this.cameras.main.on(Phaser.Cameras.Scene2D.Events.SHAKE_START, (_c: unknown, _e: unknown, ms: number, k: number) => this.uiCam.shake(ms, k));
    this.cameras.main.on(Phaser.Cameras.Scene2D.Events.FADE_OUT_START, (_c: unknown, _e: unknown, ms: number, r: number, g: number, b: number) => this.uiCam.fadeOut(ms, r, g, b));
    this.cameras.main.on(Phaser.Cameras.Scene2D.Events.FADE_IN_START, (_c: unknown, _e: unknown, ms: number, r: number, g: number, b: number) => this.uiCam.fadeIn(ms, r, g, b));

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
    // 0.8: sin arma visible ni mirilla. El disparo se ve en el punto alcanzado (impacto, partículas, reacción y sonido).
    this.occ = this.add.image(0, 0, 'dot').setOrigin(0, 0).setDepth(OCC_DEPTH).setVisible(false);

    // Ataque físico en primera persona: tres capas que nunca se superponen dos veces.
    const full = (key: string, depth: number) => this.add.image(W / 2, H / 2, key).setDisplaySize(W, H).setDepth(depth).setAlpha(0).setScrollFactor(0);
    this.lungePrep = full('lunge-prep', 1685);
    this.lungeRecover = full('lunge-recover', 1688);
    this.lungeHit = full('lunge-hit', 1690);

    this.add.image(W / 2, H / 2, 'vignette-dark').setDisplaySize(W, H).setDepth(1600).setScrollFactor(0);
    this.hurtVignette = this.add.image(W / 2, H / 2, 'vignette-red').setDisplaySize(W, H).setDepth(1700).setAlpha(0).setScrollFactor(0);
    this.blackout = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0).setDepth(1900).setScrollFactor(0);
    this.seq = new SequencePlayer({
      scene: this,
      sfx: this.sfx,
      stageByBg: (bg) => STAGES.find((st) => st.bg === bg),
      subtitle: (text, ms = 2400) => this.events$.emit('subtitle', text ? { text, ms } : null),
      setRain: (on) => this.rain.setVisible(on),
      setCoverShown: (v) => {
        this.tweens.killTweensOf(this);
        this.tweens.add({ targets: this, barrierShown: v, duration: 380, ease: 'Quad.easeOut', onUpdate: () => this.layoutCover() });
      },
    });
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
    bind(['G'], () => this.grenade());
    bind(['C'], () => this.selectAmmo());
    // 0.14 · Rex: H (la Q ya cambia de arma).
    bind(['H'], () => this.rexCommand());
    this.rexView = new RexView(this);
    this.rexView.setHidden(true);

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
      // Un reinicio o volver al menú cierra el puesto de feria (el intento queda guardado).
      if (this.scene.isActive('Carnival') || this.scene.isPaused('Carnival')) this.scene.stop('Carnival');
      this.clearField();
      this.balloon?.destroy();
      this.balloon = null;
      this.pickup?.destroy();
      this.pickup = null;
      this.seq.destroy();
      this.clearObjectives();
      this.rexView?.destroy();
      this.rexView = null;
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
    if (this.scene.isActive('Carnival')) (this.scene.get('Carnival') as CarnivalScene).setPaused(paused);
  }

  /**
   * Arranca la misión (tras la intro, al saltarla, al reiniciar o al continuar):
   * siempre el mismo estado inicial y una sola vez por escena.
   */
  begin(): void {
    if (this.phase !== 'idle') return;
    // Partida nueva: vale la dificultad elegida en el menú (la del punto de control manda al continuar).
    if (!this.resumeFrom) this.difficulty = (this.registry.get('difficulty') as Difficulty | undefined) ?? this.difficulty;
    this.sfx.startAmbient();
    this.inputArmedAt = this.elapsed + INPUT_ARM_MS;
    // La cobertura sube a su sitio: el jugador toma posición.
    this.tweens.add({ targets: this, barrierShown: 1, duration: 520, ease: 'Quad.easeOut', onUpdate: () => this.layoutCover() });
    const from = this.resumeFrom;
    if (from && from.stage === 'wall' && from.wave >= this.stage.waves.length) {
      // Punto de control del umbral: directamente a la puerta del almacén (fusil y entrada).
      this.startFinale(true);
    } else if (from) {
      this.waveIdx = from.wave - 1;
      this.events$.emit('stage', { title: this.stage.title, text: `Punto de control: ${from.label}.`, index: stageIndex(this.stage.id), total: STAGES.length });
      this.phase = 'break';
      this.breakUntil = this.elapsed + 1400;
    } else {
      // Partida nueva: los puestos de feria (Bonus Track) vuelven a estar disponibles.
      this.runId = startRun();
      // La carretera arranca ya: el primer infectado está donde lo dejó la intro.
      this.saveCheckpointNow(0);
      this.startWave();
      this.time.delayedCall(9000, () => {
        if (this.phase !== 'over' && this.stage.id === 'car') this.events$.emit('subtitle', { text: 'Rex va contigo: pulsa la huella (tecla H) y se lanza a por el más peligroso. Con muchos encima, sale solo.', ms: 5600 });
      });
    }
    this.startCompanions(!!from);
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
    // 0.14 · los desvíos reutilizan el fondo de la ruta con su propio tono (arte provisional).
    Infected.fog = Phaser.Display.Color.ValueToColor(stage.fog);
    Infected.fogFar = Math.max(stage.spawnDistance + 2, 9);
    const interior = stage.rain === 0;
    this.fogFar.setTint(stage.fog === 0x6f7880 ? 0xffffff : stage.fog).setAlpha(stage.fogAlpha).setY(vy + (interior ? 140 : 10));
    this.fogNear.setTint(stage.fog === 0x6f7880 ? 0xffffff : stage.fog).setAlpha(interior ? 0.06 : stage.fogAlpha * 0.4).setY(vy + 120);
    this.fogFar.setDepth(1000 - Math.min(24, stage.spawnDistance - 1) * 10);
    this.rain.setVisible(stage.rain > 0);
    this.rain.setQuantity(Math.max(1, stage.rain));
    this.barrier.setTexture(stage.cover).setFlipX(false).setTint(0xffffff).setAngle(0);
    this.barrierHits = 0;
    this.coverBroken = false;
    this.barrier.setDisplaySize(W, (W / this.barrier.width) * this.barrier.height);
    // Luz ámbar de la farola / del escaparate / de la lámpara.
    const glow = stage.glow ?? null;
    if (glow) this.lampGlow.setPosition(glow.x, glow.y).setScale(glow.s, glow.s * 0.8).setTint(0xffa040).setAlpha(glow.a);
    else this.lampGlow.setAlpha(0);
    this.lampGlow.setData('base', glow?.a ?? 0);
    this.lampGlow.setData('x', glow?.x ?? 0);
    // Capa de oclusión: el objeto de cobertura recortado, en su sitio del fondo.
    const oc = stage.occluder;
    if (oc && this.textures.exists(oc.key)) this.occ.setTexture(oc.key).setVisible(true).setData('ox', oc.x).setData('oy', oc.y);
    else this.occ.setVisible(false);
    // Los infectados que pasan junto al objeto (ya rodeándolo) se dibujan delante; los de detrás, tapados.
    const bl = stage.view?.blocker;
    this.occ.setDepth(bl ? 1000 - (bl.near + (bl.far - bl.near) * 0.4) * 10 : OCC_DEPTH).setData('depth', this.occ.depth);
    this.barrier.setVisible(!stage.coverView);
    this.barrierBase.setVisible(!stage.coverView);
    // 0.14 · los desvíos reutilizan el fondo de la ruta con su propio tono (arte provisional).
    if (stage.tint !== undefined) this.bg.setTint(stage.tint);
    else this.bg.clearTint();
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
    this.lampGlow.setX(((this.lampGlow.getData('x') as number) || 282) - this.camX * BG_PARALLAX);
    if (this.occ.visible) {
      // Misma transformación que el fondo: un punto (tx, ty) de la textura va a bg + (t − fuga)·escala.
      const vy = v.horizonY ?? GAME_CONFIG.view.horizonY;
      const sx = this.bg.scaleX;
      const sy = this.bg.scaleY;
      this.occ.setScale(sx, sy).setPosition(this.bg.x + ((this.occ.getData('ox') as number) - vx) * sx, vy + ((this.occ.getData('oy') as number) - vy) * sy);
    }
  }

  /** Guarda el punto de control con el estado actual (al entrar en una escena o antes del jefe). */
  private saveCheckpointNow(wave: number, label?: string, stage: StageDef = this.stage): void {
    // 0.14 · los desvíos nunca son punto de control: se guarda el punto de la ruta al que se vuelve.
    if (!isMainStage(stage.id)) return;
    const cp = this.buildCheckpoint(wave, label, stage);
    this.checkpoint = cp;
    saveCheckpoint(cp);
  }

  private buildCheckpoint(wave: number, label: string | undefined, stage: StageDef): Checkpoint {
    const cp: Checkpoint = {
      stage: stage.id,
      wave,
      hp: Math.max(60, Math.ceil(this.player.hp)),
      score: this.score,
      kills: this.kills,
      arsenal: snapshotArsenal(this.arsenal),
      rewards: [...this.rewards.claimed],
      label: label ?? stage.title,
      wallet: copyWallet(this.wallet),
      difficulty: this.difficulty,
      rex: snapshotRex(this.rex, this.elapsed),
    };
    // Munición mínima razonable para el reintento (nunca se queda sin balas).
    cp.arsenal.guns.pistol.reserve = Math.max(cp.arsenal.guns.pistol.reserve, 20);
    if (cp.arsenal.unlocked.shotgun) cp.arsenal.guns.shotgun.reserve = Math.max(cp.arsenal.guns.shotgun.reserve, 6);
    return cp;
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
    if (this.waveIdx === 0) this.startEscort();
    const opening = this.waveIdx === 0 && stageIndex(this.stage.id) === 0;
    if (!opening) this.sfx.waveStart();
    const route = isRouteStage(this.stage.id);
    const g = globalWave(this.stage.id, this.waveIdx);
    const title = def.banner ?? (route ? `Oleada ${g}` : this.stage.waves.length > 1 ? `Oleada ${this.waveIdx + 1}` : this.stage.title);
    const sub = def.boss ? (this.stage.id === 'warehouse' ? 'Jefe del almacén' : this.stage.id === 'village' ? 'Jefe del bosque' : 'Primer jefe') : route ? `${this.stage.title} · ${g}/${TOTAL_WAVES}` : this.waveIdx === 0 ? this.stage.title : this.waveIdx === this.stage.waves.length - 1 ? 'Última oleada' : `${this.stage.title} · ${this.waveIdx + 1}/${this.stage.waves.length}`;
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
    if (opening) this.spawnDue();
    if (def.boss) {
      this.sfx.bossRoar();
      this.cameras.main.shake(500, 0.006);
    }
    this.emitHud(true);
  }

  private spawnDue(): void {
    const maxAlive = (this.stage.maxAlive ?? GAME_CONFIG.waves.maxAlive) + DIFFICULTY_TUNING[this.difficulty].extraAlive;
    // Una manada entra entera: sus miembros no esperan al límite de vivos una vez empieza.
    while (this.queue.length && this.elapsed >= this.nextSpawnAt && (this.aliveCount() < maxAlive || (!!this.queue[0].pack && this.queue[0].pack === this.lastPack))) {
      // Con dos lanzadores vivos, el siguiente espera su turno (no se cambia de tipo: la oleada es la diseñada).
      if (this.queue[0].kind === 'thrower' && this.countKind('thrower') >= GAME_CONFIG.waves.maxThrowers) break;
      const order = this.queue.shift()!;
      this.spawn(order);
      this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    }
  }

  /**
   * Un enemigo queda tapado por el objeto de cobertura si está detrás de él (en
   * profundidad) y alguna parte de su cabeza o de la mitad alta del cuerpo (con un
   * margen alrededor) cae sobre la parte opaca del recorte: asomar a medias no basta.
   */
  private hiddenByCover(t: Target, distance: number): boolean {
    const o = this.occ;
    if (!o.visible) return false;
    const depth = (o.getData('depth') as number | undefined) ?? OCC_DEPTH;
    if (1000 - distance * 10 > depth) return false;
    const opaqueAt = (x: number, y: number): boolean => {
      const tx = (x - o.x) / o.scaleX;
      const ty = (y - o.y) / o.scaleY;
      if (tx < 0 || ty < 0 || tx >= o.width || ty >= o.height) return false;
      return (this.textures.getPixelAlpha(Math.floor(tx), Math.floor(ty), o.texture.key) ?? 0) > 60;
    };
    const opaque = (b: Box, pad: number): boolean => {
      for (let i = 0; i <= 4; i++) {
        for (let j = 0; j <= 4; j++) {
          if (opaqueAt(b.x - pad + ((b.w + pad * 2) * i) / 4, b.y - pad + ((b.h + pad * 2) * j) / 4)) return true;
        }
      }
      return false;
    };
    const upper: Box = { x: t.body.x, y: t.body.y, w: t.body.w, h: t.body.h * 0.6 };
    return opaque(t.head, t.head.w * 0.35) || opaque(upper, t.body.w * 0.2);
  }

  /** Reparte cada objeto entre la cámara del mundo y la fija (lo que no se desplaza con el scroll). */
  private syncCameras(): void {
    const main = this.cameras.main.id;
    const ui = this.uiCam.id;
    for (const o of this.children.list) {
      const fixed = (o as unknown as { scrollFactorX?: number }).scrollFactorX === 0;
      o.cameraFilter = fixed ? main : ui;
    }
  }

  update(_time: number, deltaMs: number): void {
    this.syncCameras();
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
    this.updateRadio(now);
    this.updateRex(now);
    if (this.offer && this.offer.deadline > 0 && now >= this.offer.deadline) this.answerMission(false);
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
    for (const o of this.objectives) o.update(now);
    this.updateEscort(dt / 1000, now);
    if (this.phase === 'break' && now >= this.breakUntil && !this.holdWaves) this.nextStep();

    // Tramo de prueba del fusil (tras el jefe): entran unos pocos infectados.
    if (this.phase === 'reward') this.spawnDue();
    if (this.phase === 'spawning') {
      this.spawnDue();
      if (!this.queue.length && this.aliveCount() === 0 && this.projectiles.length === 0) this.waveCleared();
    }

    const ctx: EnemyCtx = {
      now,
      canStrike: now >= this.overlayUntil && now - this.player.lastHurtAt >= GAME_CONFIG.player.hurtGraceMs && meleeAllowed(this.director, now),
      covered: this.shielded(),
      lane: this.lane,
      lanes: this.stage.lanes,
      turn: (id) => requestTurn(this.director, id, now),
      done: (id, gap) => releaseTurn(this.director, id, now, gap),
      hidden: (t, d) => this.hiddenByCover(t, d),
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
      if (e instanceof Bear) {
        const st = e.update(dt, ctx);
        if (st.roar) this.sfx.bossRoar();
        if (st.windup) {
          // Pata alzada: aviso visible (indicador rojo) y momento de cubrirse.
          this.onTelegraph('cover', true);
          this.sfx.bossStomp();
        }
        if (st.swipe) {
          this.bearSwipe(e);
          if (this.player.hp <= 0) return;
        }
        if (st.flock) this.spawnFlock();
        continue;
      }
      if (e instanceof Foreman) {
        const st = e.update(dt, ctx);
        if (st.windup) {
          // Aviso del lanzamiento: la figura se tiñe de ámbar y el indicador se llena.
          this.onTelegraph('cover');
          this.sfx.windup(this.panFor(e.sprite.x));
        }
        if (st.release) this.launch(e, st.release, st.tool);
        if (st.duck) this.sfx.reload();
        // Una tanda como mucho por cada vez que se esconde; si no cabe, espera a la siguiente.
        if (st.summon) this.staffPending = true;
        if (this.staffPending && e.phase === 'hidden') this.summonStaff();
        this.releaseStaff();
        continue;
      }
      const step = e.update(dt, ctx);
      if (step.rage) {
        // Coloso enfurecido: ruge, se tiñe y a partir de ahora corre.
        this.colossusRages += 1;
        this.sfx.bossRoar();
        this.cameras.main.shake(380, 0.006);
        this.floatText(e.sprite.x, e.target().head.y - 30, '¡FURIA!', '#ff6a4a', 40);
      }
      if (step.blocked) {
        this.onBlocked(e.sprite.x, true, '¡BLOQUEADO! Está aturdido');
        if (e.elite) this.damageBarrier();
      }
      if (step.prep && e.elite && GAME_CONFIG.colossus.warn) {
        // Golpe anunciado del Coloso: se enseña a cubrirse (la cobertura lo detiene y lo aturde).
        this.windups += 1;
        this.teachingCover = true;
        this.sfx.bossStomp();
      }
      if (step.damage > 0) {
        this.meleeStrike(step.damage, e);
        if (this.player.hp <= 0) return;
      }
      if (step.prep && (e.kind !== 'brute' || GAME_CONFIG.colossus.warn)) this.sfx.meleePrep(this.panFor(e.sprite.x));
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
    this.updatePrepOverlay(now);
    this.updateBarrierWarning(now);

    if (now >= this.nextGroanAt && this.enemies.length) {
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (e.alive && e.kind === 'crow') this.sfx.caw(this.panFor(e.sprite.x));
      else if (e.alive) this.sfx.groan(Math.min(1, e.distance / 30), this.panFor(e.sprite.x), e.kind === 'brute' ? 0.7 : e.kind === 'runner' ? 1.25 : 1);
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
    // 0.14 · desvío: al despejar la escena, su objetivo (rescatar, recoger, comprobar).
    if (this.detour) {
      this.startObjective();
      return;
    }
    const seq = isRouteStage(this.stage.id) ? sequenceFrom(this.stage.id) : null;
    if (seq) {
      this.playSequence(seq);
      return;
    }
    const next = nextStage(this.stage.id);
    if (next) this.goToStage(next);
  }

  /**
   * Carrera / secuencia entre puntos: sin apariciones, sin daño, sin disparos.
   * Al terminar (o al saltarla) se entra en el punto siguiente con su punto de
   * control, conservando vida, munición y mejoras; tras T04, fin de fase.
   */
  private playSequence(def: SequenceDef): void {
    if (this.seq.active || this.phase === 'over') return;
    this.phase = 'moving';
    this.recallRex();
    this.releaseCover();
    this.gestures.clear();
    this.clearField();
    this.balloon?.destroy();
    this.balloon = null;
    this.rewards.balloon = null;
    this.clearOverlays();
    this.tweens.killTweensOf(this);
    this.tweens.add({ targets: this, barrierShown: 0, duration: 320, ease: 'Quad.easeIn', onUpdate: () => this.layoutCover() });
    this.seq.play(def, () => this.endSequence(def));
    this.emitHud(true);
  }

  private endSequence(def: SequenceDef): void {
    if (this.phase === 'over') return;
    this.cover = { held: false, t: 0 };
    // 0.13 · Bonus Track en la transición (antes de entrar en el punto siguiente o del final).
    const bonus = bonusBefore(def.end ? 'missionEnd' : def.to ?? '');
    if (bonus && !this.bonusSeen.has(bonus.slot)) {
      this.bonusSeen.add(bonus.slot);
      if (this.startBonus(bonus, () => this.endSequence(def))) return;
    }
    // 0.14 · misión opcional al llegar a este punto (momento seguro: sin oleada en curso).
    const side = def.to && autoOffers() ? missionAt(def.to) : null;
    if (side && !this.offerSeen.has(side.id) && canOffer(this.missionLog, side.id, this.runId)) {
      this.offerSeen.add(side.id);
      this.offerMission(side, () => this.endSequence(def));
      return;
    }
    if (def.end) {
      // T12: el oso ha caído y se entra al pueblo: fin del camino forestal (resumen).
      this.exitReady = true;
      this.exitMission();
      return;
    }
    if (!def.to) {
      this.startFinale(false);
      return;
    }
    const next = getStage(def.to);
    this.applyStage(next);
    // El plano de llegada termina con la cámara centrada: se parte de ahí y se desliza a la posición inicial.
    const target = this.camX;
    this.camX = 0;
    this.applyCamera();
    if (target !== 0) {
      const prog = { k: 0 };
      this.tweens.add({ targets: prog, k: 1, duration: 520, delay: 160, ease: 'Sine.InOut', onUpdate: () => { this.camX = target * prog.k; this.applyCamera(); } });
    }
    this.waveIdx = -1;
    this.tweens.killTweensOf(this);
    this.barrierShown = 1;
    this.layoutCover();
    this.saveCheckpointNow(0);
    this.events$.emit('stage', { title: next.title, text: next.intro, index: stageIndex(next.id), total: STAGES.length });
    this.inputArmedAt = this.elapsed + INPUT_ARM_MS;
    this.phase = 'break';
    this.breakUntil = this.elapsed + 1500;
    this.zoneRadio(next);
    this.emitHud(true);
  }

  // ---------- Bonus Track (0.13): Dead Man's Carnival ----------

  /**
   * Monta el puesto de feria si toca en esta partida: devuelve false si ya se jugó (y cobró)
   * o si el intento terminado está pendiente de cobro (se cobra ahora, sin repetirlo). Mientras
   * dura, el combate está parado: sin oleadas, sin enemigos y sin Armamento.
   */
  private startBonus(def: BonusDef, then: () => void): boolean {
    if (this.phase === 'over') return false;
    const prev = loadBonusAttempt(def.slot);
    if (prev?.settled) return false;
    if (prev?.done) {
      this.settleBonus(prev);
      return false;
    }
    const at = prev ?? newAttempt(def);
    storeBonusAttempt(at);
    this.phase = 'bonus';
    this.recallRex();
    this.releaseCover();
    this.gestures.clear();
    this.clearField();
    this.balloon?.destroy();
    this.balloon = null;
    this.rewards.balloon = null;
    this.bonusThen = then;
    this.events$.emit('subtitle', null);
    const seed = this.registry.get('bonusSeed') as number | undefined;
    this.scene.launch('Carnival', {
      def,
      attempt: at,
      seed,
      onShot: (a: BonusAttempt) => storeBonusAttempt(a),
      onDone: (a: BonusAttempt) => this.endBonus(a),
    });
    this.scene.bringToTop('Carnival');
    this.emitHud(true);
    return true;
  }

  /**
   * Cobra el premio una sola vez: suma al saldo y, en la misma escritura, cierra el intento
   * y lleva las monedas al punto de control (recargar no repite el puesto ni pierde el premio).
   */
  private settleBonus(at: BonusAttempt): void {
    if (at.settled) return;
    at.settled = true;
    if (at.coins > 0) {
      this.wallet.coins += at.coins;
      this.coinGain = { amount: at.coins, id: (this.coinGain?.id ?? 0) + 1 };
    }
    const cp = this.checkpoint;
    if (cp) {
      cp.wallet = restoreWallet(cp.wallet);
      cp.wallet.coins += at.coins;
    }
    storeBonusAttempt(at, undefined, cp ?? undefined);
    this.bonusLog.push({ slot: at.slot, coins: at.coins, skipped: at.skipped });
  }

  private endBonus(at: BonusAttempt): void {
    if (this.phase !== 'bonus') return;
    this.settleBonus(at);
    this.scene.stop('Carnival');
    const then = this.bonusThen;
    this.bonusThen = null;
    this.phase = 'moving';
    this.emitHud(true);
    then?.();
  }

  /** Solo pruebas: monta un puesto concreto ahora mismo (al cerrarlo, sigue la oleada en curso). */
  debugBonus(slot: BonusSlot): boolean {
    if (this.phase === 'idle' || this.phase === 'over' || this.phase === 'bonus') return false;
    this.bonusSeen.add(slot);
    return this.startBonus(bonusDef(slot), () => {
      this.phase = 'break';
      this.breakUntil = this.elapsed + 600;
      this.emitHud(true);
    });
  }

  /** Umbral del almacén: fin de la Fase 1, punto de control, fusil y salida. */
  private startFinale(resumed: boolean): void {
    this.finale = true;
    this.phase = 'reward';
    this.waveIdx = this.stage.waves.length - 1;
    this.clearField();
    this.occ.setVisible(false);
    this.rain.setVisible(false);
    this.lampGlow.setAlpha(0).setData('base', 0);
    this.bg.setTexture('v08-warehouse').setOrigin(0.5, 0.5).setPosition(W / 2, H / 2).setDisplaySize(W, H).setTint(0xc8d4ff);
    this.bg.setScale(this.bg.scaleX * 1.08, this.bg.scaleY * 1.08);
    this.fogFar.setAlpha(0.18).setTint(0x40506a);
    this.fogNear.setAlpha(0.08).setTint(0x40506a);
    this.tweens.killTweensOf(this);
    this.barrierShown = 0;
    this.layoutCover();
    // Fin de fase y punto de control: tras el último punto (oleada «siguiente» = fuera de rango).
    if (!resumed) this.saveCheckpointNow(this.stage.waves.length, 'Umbral del almacén');
    this.events$.emit('stage', { title: 'Umbral del almacén', text: 'Junto a la puerta hay algo. Dentro espera el almacén.', index: stageIndex('wall'), total: STAGES.length });
    const unlocked = loadSave().unlocks.rifle;
    this.time.delayedCall(1200, () => {
      if (this.phase === 'over' || !this.finale) return;
      this.pickup = new Pickup(this, 'pickup-rifle', W / 2, 760, 300, unlocked ? 'MUNICIÓN DE FUSIL\nToca para recogerla' : 'FUSIL DE ASALTO\nToca para recogerlo');
      this.sfx.balloonAppear();
      this.events$.emit('subtitle', { text: unlocked ? 'Munición de fusil junto a la puerta. Tócala.' : 'Un fusil de asalto junto a la puerta del almacén. Tócalo para recogerlo.', ms: 4200 });
      this.emitHud(true);
    });
    this.emitHud(true);
  }

  /** Salta la secuencia en curso (toque o botón). */
  skipCinematic(): void {
    if (!this.seq.active || this.seq.age < SKIP_ARM_MS) return;
    this.seq.skip();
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
      text: last && (next || sequenceFrom(this.stage.id as never)) ? `Despejado (${parts.join(', ')}). Prepárate para correr…` : `Despejado: ${parts.join(', ')}. Recarga ahora.`,
      ms: 2800,
    });
    this.emitHud(true);
  }

  /** Transición a otra escena: fundido, tarjeta de título, nueva escena y punto de control. */
  private goToStage(next: StageDef): void {
    this.phase = 'moving';
    this.recallRex();
    this.clearObjectives();
    this.clearEscort();
    this.insideView = false;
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
      // Tras un desvío (o la carrera previa) la cobertura vuelve a estar en su sitio.
      this.tweens.killTweensOf(this);
      this.barrierShown = 1;
      this.layoutCover();
      this.saveCheckpointNow(0);
      this.events$.emit('stage', this.stageCard(next));
      this.zoneRadio(next);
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
    this.enemies = [];
    this.projectiles = [];
    this.queue = [];
    this.director = createDirector();
    this.foreman = null;
    this.staffSummoned = 0;
    this.staffPending = false;
    this.staffQueue = [];
    this.bear = null;
    this.lastPack = 0;
  }

  // ---------- Cobertura y coberturas laterales ----------

  /** Botón «Cubrirse»: mantener pulsado cubre y soltar asoma (como el gesto). */
  coverButton(down: boolean): void {
    if (down) this.startCover('button');
    else this.endCover('button');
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
    // Cobertura en primer plano (capó, barrera): ocupa una fracción fija de la pantalla
    // (asomado ~12 %, a cubierto ≤ 25 %) y apenas cambia de escala: sube y baja suave.
    const cf = this.stage.coverFrame;
    const top = cf ? Phaser.Math.Linear(H * (1 - cf.peek), H * (1 - cf.covered), e) : Phaser.Math.Linear(CV.peekTop, CV.coverTop, e);
    const hidden = H + 30;
    const baseScale = W / this.barrier.width;
    const scale = baseScale * Phaser.Math.Linear(1, cf ? FRAME_COVER_SCALE : COVER_SCALE, e);
    this.barrier.setScale(scale).setPosition(W / 2 + this.barrierShift, Phaser.Math.Linear(hidden, top, this.barrierShown));
    const bottom = this.barrier.y + this.barrier.displayHeight - 4;
    this.barrierBase.setPosition(W / 2, bottom).setSize(W * 2, Math.max(0, H - bottom + 60));
    this.coverDim.setFillStyle(0x05070a, 0.32 * e);
    const cam = this.cameras.main;
    const cv = this.stage.coverView;
    if (!cv || !this.occ.visible) {
      // Agacharse: la vista baja un poco (menos con cobertura en primer plano: no se pierde el escenario).
      cam.setZoom(1).setScroll(0, (cf ? 14 : 34) * e);
      return;
    }
    // A cubierto: la cámara se agacha tras el objeto real del escenario (el mismo que se ve de lejos).
    // Solo empieza cuando ya no se puede disparar: al asomarse el encuadre es exacto (zoom 1).
    const k = Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp((this.cover.t - 0.15) / 0.85, 0, 1)) * this.barrierShown;
    const z = Phaser.Math.Linear(1, cv.zoom, k);
    const v = this.stage.view ?? {};
    const vx = v.vanishX ?? GAME_CONFIG.view.vanishX;
    const vy = v.horizonY ?? GAME_CONFIG.view.horizonY;
    // Punto del objeto (coordenadas del fondo) que queda en (centro, cv.screenY).
    const fx = this.bg.x + (cv.x - vx) * this.bg.scaleX;
    const fy = vy + (cv.y - vy) * this.bg.scaleY;
    const sx = fx - W / 2;
    const sy = fy - H / 2 - (H * cv.screenY - H / 2) / z;
    cam.setZoom(z).setScroll(Phaser.Math.Linear(0, sx, k), Phaser.Math.Linear(34 * e, sy, k));
    // Tras el objeto, todos los infectados quedan al otro lado: el objeto los tapa (asoman por encima).
    this.occ.setDepth(k > 0.3 ? COVERED_OCC_DEPTH : ((this.occ.getData('depth') as number | undefined) ?? OCC_DEPTH));
  }

  // ---------- Gestos ----------

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    // Durante una secuencia, tocar la salta (nunca dispara ni cambia de cobertura).
    if (this.seq.active) {
      this.skipCinematic();
      return;
    }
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

  /** Toque: recoger el fusil, reventar un globo o disparar exactamente al punto tocado (sin mirilla ni desvío). */
  private tap(x: number, y: number): void {
    const wy = y + this.cameras.main.scrollY;
    const obj = this.objectives.find((o) => o.active && o.contains(x, wy));
    if (obj) {
      this.collectObjective(obj);
      return;
    }
    if (this.pickup?.contains(x, wy)) {
      this.collectRifle();
      return;
    }
    // 0.15 · nunca se dispara a un aliado: si el toque cae sobre un sanitario (y no hay un
    // infectado delante de él en ese punto), no sale el disparo.
    const ally = this.escort.find((a) => a.active && a.contains(x, wy));
    if (ally && !this.enemyInFrontAt(x, wy, ally.distance)) {
      if (this.elapsed >= this.allyHintAt) {
        this.allyHintAt = this.elapsed + 2500;
        this.floatText(x, Math.max(200, wy - 80), 'Aliado: no dispares', '#9ff0c4', 30);
      }
      return;
    }
    if (!canShootFromCover(this.cover) || this.elapsed < this.laneSwitchUntil) return;
    // Granada preparada: este toque elige la zona y confirma el lanzamiento (no dispara).
    if (this.grenadeArmed) {
      this.throwGrenade(x, y);
      return;
    }
    this.fire(x, wy);
  }

  // ---------- Granada ----------

  /** Botón de granada: la prepara (el siguiente toque elige dónde cae) o la cancela sin gastarla. */
  grenade(): void {
    if (!this.active || this.shopOpen) return;
    if (this.grenadeArmed) {
      this.grenadeArmed = false;
      this.events$.emit('subtitle', { text: 'Granada guardada.', ms: 1200 });
    } else if (this.arsenal.grenades > 0) {
      this.grenadeArmed = true;
      this.sfx.switchWeapon();
      this.events$.emit('subtitle', { text: 'Granada lista: toca el suelo donde quieras lanzarla. Pulsa el botón otra vez para cancelar.', ms: 3200 });
    }
    this.emitHud(true);
  }

  /** Zona válida: suelo visible a una distancia razonable (m), o null. */
  private grenadeSpot(y: number): number | null {
    const d = groundDistanceAt(y);
    return d !== null && d >= 1.6 && d <= 26 ? d : null;
  }

  private throwGrenade(x: number, y: number): void {
    const d = this.grenadeSpot(y);
    if (d === null) {
      this.floatText(x, Math.max(200, y - 60), 'Ahí no: toca el suelo', '#ffd27a', 30);
      return;
    }
    if (!spendGrenade(this.arsenal)) {
      this.grenadeArmed = false;
      this.emitHud(true);
      return;
    }
    this.grenadeArmed = false;
    this.grenadeThrows += 1;
    const g = WC.grenade;
    const wy = y + this.cameras.main.scrollY;
    // Aviso en el punto elegido: un anillo ámbar que se cierra hasta la explosión.
    const ppm = project(d, 0).pxPerMeter;
    const r = g.radiusM * ppm;
    const mark = this.add.ellipse(x, wy, r * 2, r * 0.5, 0xffa040, 0.12).setStrokeStyle(4, 0xffc070, 0.9).setDepth(1404);
    this.tweens.add({ targets: mark, scaleX: 0.25, scaleY: 0.25, alpha: 0.9, duration: g.flightMs, ease: 'Quad.easeIn', onComplete: () => mark.destroy() });
    // La granada vuela desde abajo en arco hasta el punto.
    const shell = this.add.circle(W / 2 + 80, H + 20, 14, 0x3a3f2c).setStrokeStyle(3, 0xc9a24a).setDepth(1408).setScrollFactor(0);
    const sy = y;
    const arc = { k: 0 };
    this.tweens.add({
      targets: arc,
      k: 1,
      duration: g.flightMs,
      onUpdate: () => {
        const k = arc.k;
        shell.setPosition(Phaser.Math.Linear(W / 2 + 80, x, k), Phaser.Math.Linear(H + 20, sy, k) - Math.sin(Math.PI * k) * 260).setScale(1 - 0.6 * k);
      },
      onComplete: () => {
        shell.destroy();
        if (this.phase === 'over') return;
        this.grenadeBlast(x, wy, d);
      },
    });
    this.sfx.whoosh(this.panFor(x));
    this.emitHud(true);
  }

  /** Explosión de la granada: cada infectado del radio recibe daño una sola vez según su distancia al centro. */
  private grenadeBlast(x: number, y: number, d: number): void {
    const g = WC.grenade;
    const pan = this.panFor(x);
    const ppm = project(d, 0).pxPerMeter;
    const r = g.radiusM * ppm;
    this.explosions += 1;
    this.sfx.explosion(pan * 0.5);
    this.time.delayedCall(90, () => this.sfx.explosion(pan * 0.3));
    this.cameras.main.shake(320, 0.014);
    const flash = this.add.image(x, y - r * 0.2, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(r / 50).setDepth(1432);
    this.tweens.add({ targets: flash, alpha: 0, scale: r / 30, duration: 380, onComplete: () => flash.destroy() });
    const ring = this.add.ellipse(x, y, 20, 6, 0xffa040, 0.4).setStrokeStyle(8, 0xffe0a0, 0.95).setDepth(1431).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, width: r * 2.2, height: r * 0.6, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
    for (let i = 0; i < 6; i++) {
      const puff = this.add.circle(x + (Math.random() - 0.5) * r, y - Math.random() * r * 0.4, r * (0.18 + Math.random() * 0.12), 0x55524c, 0.55).setDepth(1433);
      this.tweens.add({ targets: puff, y: puff.y - r * 0.6, scale: 2.2, alpha: 0, duration: 1400 + i * 120, ease: 'Sine.easeOut', onComplete: () => puff.destroy() });
    }
    this.sparks.explode(40, x, y - 10);
    this.debris.explode(24, x, y - this.cameras.main.scrollY);
    // Lo que vuela por el aire cerca de la explosión también cae.
    for (const p of this.projectiles) if (Phaser.Math.Distance.Between(p.x, p.y, x, y) <= r) this.shatter(p, pan);
    for (const e of [...this.enemies]) {
      if (!e.alive) continue;
      const b = e.target().body;
      const meters = Math.hypot((b.x + b.w / 2 - x) / ppm, e.distance - d);
      const big = e.kind === 'brute';
      const dmg = grenadeDamage(meters, big);
      if (dmg <= 0) continue;
      const real = this.damageFor(e, dmg, false);
      const died = e.hit(real, this.elapsed, big ? 0.3 : 1.2);
      this.blood.setParticleScale(0.6, 0.08);
      this.blood.explode(10, b.x + b.w / 2, b.y + b.h * 0.4);
      if (e instanceof Infected && e.elite) this.bossHitText(b.x + b.w / 2, b.y + b.h * 0.3, real, false);
      if (died) {
        this.grenadeKills += 1;
        this.onKill(e, false, pan, 1.2);
      }
    }
    this.emitHud(true);
  }

  // ---------- Armamento ----------

  /** Se puede abrir Armamento: partida en curso, sin secuencia ni final. */
  get shopReady(): boolean {
    return (this.phase === 'spawning' || this.phase === 'break' || this.phase === 'reward') && !this.seq?.active;
  }

  private get shopTier(): number {
    return this.testShop ? TEST_TIER : this.stage.phase === 2 ? PHASE_TWO_TIER : PHASE_ONE_TIER;
  }

  /** Abre o cierra el panel. La pausa la aplica el controlador; al cerrar, el toque no dispara. */
  setShopOpen(open: boolean): boolean {
    if (open && !this.shopReady) return false;
    this.shopOpen = open;
    this.grenadeArmed = open ? false : this.grenadeArmed;
    this.gestures.clear();
    this.releaseCover();
    if (!open) this.inputArmedAt = this.elapsed + 250;
    else this.emitShop();
    this.emitHud(true);
    return true;
  }

  private emitShop(): void {
    const a = this.arsenal;
    const state: ShopState = {
      wallet: copyWallet(this.wallet),
      tier: this.shopTier,
      testMode: this.testShop,
      owned: {
        rifle: a.unlocked.rifle,
        mg: a.unlocked.mg,
        mods: { ...a.mods },
        equipped: [...a.equipped],
        special: { ...a.special },
        ammoType: a.ammoType,
        grenades: a.grenades,
        guns: Object.fromEntries(GUNS.map((g) => [g, { unlocked: a.unlocked[g], reserve: a.guns[g].reserve, max: gunSpec(g).maxReserve }])) as ShopState['owned']['guns'],
      },
    };
    this.events$.emit('shop', state);
  }

  /** Compra atómica; el `nonce` repetido (doble toque) se ignora. */
  buy(id: ItemId, nonce: number): void {
    if (nonce === this.lastBuyNonce) return;
    this.lastBuyNonce = nonce;
    const r = purchase(this.wallet, this.arsenal, id, this.shopTier, this.elapsed);
    if (!r.ok) {
      const st = r.status;
      const text = st.kind === 'short' ? `Faltan ${st.missing} monedas.` : st.kind === 'locked' ? `Disponible en ${st.where}.` : st.kind === 'needs' ? (st.what === 'rifle' ? 'Necesitas el fusil.' : 'Necesitas la ametralladora.') : st.kind === 'full' ? st.reason + '.' : 'Ya lo tienes.';
      this.events$.emit('shopResult', { ok: false, id, text });
      this.emitShop();
      return;
    }
    this.sfx.weaponPickup();
    this.keepPurchaseInCheckpoint(id);
    const kit = id === 'hollow' || id === 'explosiveKit' || id === 'piercingKit';
    const onRifle = this.arsenal.active === 'rifle';
    const text = kit
      ? `${r.item.name}: comprado y cargado en el fusil.${onRifle ? ' Sale con el próximo disparo.' : ' Cambia al fusil para usarlo.'}`
      : `${r.item.name}: comprado.`;
    this.events$.emit('shopResult', { ok: true, id, text });
    this.emitShop();
    this.emitHud(true);
  }

  /**
   * 0.13 · venta atómica de balas especiales de la reserva (lote de 1, 10, 50 o 100, o lo que
   * se tenga). Valida existencias y precio; el `nonce` repetido (doble toque) se ignora. La
   * venta se conserva en el punto de control igual que una compra.
   */
  /** 0.13.1 · compra atómica de munición normal; se conserva en el punto de control. */
  buyAmmo(id: GunId, n: number, nonce: number): void {
    if (nonce === this.lastAmmoNonce) return;
    this.lastAmmoNonce = nonce;
    const r = buyGunAmmo(this.wallet, this.arsenal, id, n);
    if (!r.ok) {
      const st = r.status;
      const text = st.kind === 'short' ? `Faltan ${st.missing} monedas.` : st.kind === 'full' ? 'La reserva ya está llena.' : st.kind === 'locked' ? 'Aún no tienes esa arma.' : 'No se puede comprar eso.';
      this.events$.emit('shopResult', { ok: false, id: 'ammo', text });
      this.emitShop();
      return;
    }
    this.sfx.reload();
    const cp = this.checkpoint;
    if (cp) {
      cp.wallet = restoreWallet(cp.wallet);
      cp.wallet.coins = Math.max(0, cp.wallet.coins - r.price);
      const g = cp.arsenal.unlocked?.[id] ? cp.arsenal.guns?.[id] : undefined;
      if (g) g.reserve = Math.min(gunSpec(id).maxReserve, g.reserve + r.n);
      saveCheckpoint(cp);
    }
    this.events$.emit('shopResult', { ok: true, id: 'ammo', text: `+${r.n} balas de ${gunSpec(id).label.toLowerCase()}: −${r.price} monedas.` });
    this.emitShop();
    this.emitHud(true);
  }

  sell(kind: SpecialAmmo, n: number, nonce: number): void {
    if (nonce === this.lastSellNonce) return;
    this.lastSellNonce = nonce;
    const r = sellAmmo(this.wallet, this.arsenal, kind, n);
    if (!r.ok) {
      const st = r.status;
      const text = st.kind === 'short' ? `No tienes tantas balas (te quedan ${st.have}).` : st.kind === 'zero' ? 'Ese lote no vale ni una moneda: vende más balas.' : 'No se puede vender eso.';
      this.events$.emit('shopResult', { ok: false, id: 'sell', text });
      this.emitShop();
      return;
    }
    this.sfx.reload();
    const cp = this.checkpoint;
    if (cp) {
      cp.wallet = restoreWallet(cp.wallet);
      cp.wallet.coins += r.price;
      const snap = snapshotArsenal(this.arsenal);
      cp.arsenal = { ...cp.arsenal, special: snap.special, ammoType: snap.ammoType };
      saveCheckpoint(cp);
    }
    this.events$.emit('shopResult', { ok: true, id: 'sell', text: `Vendidas ${r.n} bala${r.n === 1 ? '' : 's'}: +${r.price} monedas.` });
    this.emitShop();
    this.emitHud(true);
  }

  /**
   * La compra confirmada se conserva al reanudar o reintentar: el punto de control guarda
   * el artículo y descuenta su precio de su saldo (sin bajar de 0).
   */
  private keepPurchaseInCheckpoint(id: ItemId): void {
    const cp = this.checkpoint;
    if (!cp) return;
    const item = itemById(id);
    cp.wallet = restoreWallet(cp.wallet);
    cp.wallet.coins = Math.max(0, cp.wallet.coins - item.price);
    cp.wallet.bought[id] = this.wallet.bought[id];
    const snap = snapshotArsenal(this.arsenal);
    cp.arsenal = { ...cp.arsenal, special: snap.special, ammoType: snap.ammoType, grenades: snap.grenades, mods: snap.mods, equipped: snap.equipped, upgrades: { ...cp.arsenal.upgrades, mgMag: snap.upgrades.mgMag } };
    if (id === 'mg') {
      cp.arsenal.unlocked = { ...cp.arsenal.unlocked, mg: true };
      cp.arsenal.guns = { ...cp.arsenal.guns, mg: { ...snap.guns.mg } };
    }
    saveCheckpoint(cp);
  }

  equipMod(mod: RifleMod, on: boolean): void {
    if (!equipRifleMod(this.arsenal, mod, on)) return;
    if (this.checkpoint) {
      this.checkpoint.arsenal = { ...this.checkpoint.arsenal, equipped: [...this.arsenal.equipped] };
      saveCheckpoint(this.checkpoint);
    }
    this.sfx.switchWeapon();
    this.emitShop();
    this.emitHud(true);
  }

  /** Munición del fusil: la indicada o la siguiente disponible. */
  selectAmmo(kind?: AmmoType): void {
    const before = this.arsenal.ammoType;
    const now = selectRifleAmmo(this.arsenal, kind ?? nextAmmo(this.arsenal));
    if (now !== before) this.sfx.switchWeapon();
    if (this.shopOpen) this.emitShop();
    this.emitHud(true);
  }

  // ---------- Ataque físico en primera persona ----------

  /** Preparación: el primer panel aparece tenue según la embestida más avanzada. */
  private updatePrepOverlay(now: number): void {
    let prep = 0;
    for (const e of this.enemies) {
      if (e.kind === 'crow' || e.kind === 'wolf') continue;
      if (e instanceof Infected && !e.warns) continue;
      const p = e.meleePrep(now);
      prep = Math.max(prep, p ?? 0);
    }
    const busy = now < this.overlayUntil;
    const target = busy ? 0 : prep * LG.prepAlpha;
    const a = this.lungePrep.alpha;
    this.lungePrep.setAlpha(target < a ? target : a + (target - a) * 0.25);
  }

  /** Golpe completado: daño, sonido, imagen central, marca de quién golpea y su dirección. */
  private meleeStrike(damage: number, attacker: Enemy): void {
    if (attacker.kind === 'wolf') {
      this.beastStrike(damage, attacker, 'lobo');
      return;
    }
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
    this.lungeHit.setAlpha(0.9).setScale(sx * 1.08, sy * 1.08);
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

  /**
   * Mordisco o zarpazo de un animal (lobo, oso): arañazos, sacudida y marca de dirección,
   * sin el fotograma de embestida humano. `fixed` = daño exacto (no lo escala la dificultad).
   */
  private beastStrike(damage: number, attacker: Enemy, label: string, fixed = false): number {
    const applied = this.takeDamage(damage, attacker.kind, true, fixed);
    if (!applied) return 0;
    noteMelee(this.director, this.elapsed);
    this.strikes += 1;
    this.sfx.meleeStrike();
    const x = attacker.sprite.x;
    const big = attacker instanceof Bear;
    const g = this.add.graphics().setDepth(1810).setScrollFactor(0);
    g.lineStyle(big ? 22 : 11, 0x9b1a12, 0.88);
    const n = big ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const ox = (big ? -230 : -130) + i * (big ? 120 : 60);
      g.lineBetween(x + ox, H * 0.26 + i * 22, x + ox + (big ? 170 : 90), H * (big ? 0.7 : 0.56) + i * 22);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: big ? 900 : 560, delay: 140, onComplete: () => g.destroy() });
    this.cameras.main.shake(big ? 520 : 240, big ? 0.03 : 0.014);
    this.blood.setParticleScale(1.2, 0.2);
    this.blood.explode(big ? 40 : 14, Phaser.Math.Clamp(x, 100, W - 100), H * 0.5);
    this.hitMarker(x, `−${Math.round(applied)} ${label}`);
    if (this.player.hp <= 0) this.finish('dead');
    return applied;
  }

  /** Zarpazo del oso: media vida máxima exacta si no estás cubierto; cubierto, se estrella. */
  private bearSwipe(bear: Bear): void {
    const covered = this.shielded();
    const dmg = bearSwipeDamage(GAME_CONFIG.player.maxHp, covered, GAME_CONFIG.bear.swipeFraction);
    if (dmg <= 0) {
      bear.blocks += 1;
      this.bearSwipesBlocked += 1;
      this.onBlocked(bear.sprite.x, true, '¡Zarpazo bloqueado!');
      return;
    }
    const applied = this.beastStrike(dmg, bear, 'zarpazo del oso', true);
    if (applied > 0) {
      bear.landed += 1;
      this.bearSwipesLanded += 1;
    }
  }

  /** Bandada de cuervos que acompaña la retirada del oso (con un máximo a la vez). */
  private spawnFlock(): void {
    const BE = GAME_CONFIG.bear;
    const crows = this.enemies.filter((e) => e.alive && e.kind === 'crow').length;
    const room = Math.max(0, BE.maxCrows - crows);
    const n = Math.min(BE.flock, room);
    if (n <= 0) return;
    this.flocks += 1;
    const speed = DIFFICULTY_TUNING[this.difficulty].speed;
    for (let i = 0; i < n; i++) {
      this.time.delayedCall(i * 380, () => {
        if (this.phase === 'over' || !this.bear?.alive) return;
        this.enemies.push(new Crow(this, (this.flocks + i) % 2 === 0 ? -1 : 1, speed));
        this.spawnedTotal += 1;
      });
    }
    this.sfx.caw(0, true);
    this.events$.emit('subtitle', { text: 'Se retira… y llegan los cuervos.', ms: 1800 });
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

  /** Saldo y compras de la última fase terminada (guardado `carry`). */
  private applyCarry(): void {
    const carry = loadSave().carry;
    if (!carry) return;
    // 0.14 · las mejoras de Rex son del perro, no de la partida: pasan a la siguiente.
    const bought: Wallet['bought'] = {};
    for (const item of CATALOG) if (item.group === 'rex' && carry.wallet.bought[item.id]) bought[item.id] = 1;
    this.wallet = { coins: carry.wallet.coins, bought };
    const prev = restoreArsenal(carry.arsenal);
    const a = this.arsenal;
    a.special = { ...prev.special };
    a.ammoType = prev.ammoType;
    a.grenades = prev.grenades;
    a.mods = { ...prev.mods };
    a.equipped = [...prev.equipped];
    a.upgrades.mgMag = prev.upgrades.mgMag;
    if (prev.unlocked.mg && !a.unlocked.mg) unlockGun(a, 'mg', 0, false);
    switchGun(a, 0, 'pistol');
  }

  /** Protegido de verdad: a cubierto y con la cobertura en pie (la barrera rota no protege). */
  private shielded(): boolean {
    return isProtected(this.cover) && !this.coverBroken;
  }

  /** La cobertura de la escena es la barrera física de hormigón (el capó no se rompe). */
  private barrierBreakable(): boolean {
    return /barrier/.test(this.stage.cover) && !this.stage.coverView;
  }

  /**
   * 0.13 · el Coloso golpea la barrera de hormigón: intacta → agrietada → destruida (tres
   * golpes). Destruida ya no protege y no se puede volver a usar en este encuentro (hasta el
   * siguiente punto de la ruta).
   */
  private damageBarrier(): void {
    if (!this.barrierBreakable() || this.coverBroken) return;
    const max = GAME_CONFIG.colossus.barrierHits;
    this.barrierHits = Math.min(max, this.barrierHits + 1);
    const key = this.stage.cover;
    if (this.barrierHits >= max) {
      this.coverBroken = true;
      if (this.textures.exists(`${key}-broken`)) this.barrier.setTexture(`${key}-broken`);
      this.barrier.setTint(0xffffff);
      this.debris.explode(60, W / 2, this.barrier.y + 30);
      this.cameras.main.shake(600, 0.02);
      this.sfx.bossBlocked();
      this.floatText(W / 2, H * 0.5, '¡LA BARRERA CEDE!', '#ff8a5a', 46);
      this.events$.emit('subtitle', { text: 'La barrera ha cedido: ya no te cubre. Dispárale a la cabeza o cambia de posición.', ms: 4200 });
    } else {
      if (this.textures.exists(`${key}-cracked`)) this.barrier.setTexture(`${key}-cracked`);
      const left = max - this.barrierHits;
      this.time.delayedCall(500, () => this.floatText(W / 2, H * 0.5, left === 1 ? '¡Un golpe más y cede!' : 'La barrera se agrieta', '#ffb07a', 34));
    }
    this.emitHud(true);
  }

  /** Aviso visual: con la barrera a un golpe de ceder, late en rojo mientras el Coloso prepara el golpe. */
  private updateBarrierWarning(now: number): void {
    if (!GAME_CONFIG.colossus.warn || !this.barrierBreakable() || this.coverBroken) return;
    const danger = this.barrierHits >= GAME_CONFIG.colossus.barrierHits - 1 && this.enemies.some((e) => e instanceof Infected && e.elite && e.alive && e.meleePrep(now) !== null);
    if (danger) {
      const k = 0.5 + 0.5 * Math.sin(now / 70);
      this.barrier.setTint(Phaser.Display.Color.GetColor(255, Math.round(140 + 115 * (1 - k)), Math.round(120 + 135 * (1 - k))));
      this.barrierWarned = true;
    } else if (this.barrierWarned) {
      this.barrier.setTint(0xffffff);
      this.barrierWarned = false;
    }
  }

  /** Un ataque se estrella contra la cobertura: golpe, chispas, cascotes y rótulo. */
  private onBlocked(x: number, big: boolean, label = '¡Bloqueado!'): void {
    this.blocked += 1;
    if (big) this.sfx.bossBlocked();
    else this.sfx.block();
    this.cameras.main.shake(big ? 320 : 130, big ? 0.014 : 0.006);
    const bx = Phaser.Math.Clamp(x, 120, W - 120);
    const top = this.stage.coverView ? H * this.stage.coverView.screenY : this.barrier.y;
    this.debris.explode(big ? 34 : 14, bx, top + 18);
    const wp = this.cameras.main.getWorldPoint(bx, top + 10);
    this.sparks.explode(big ? 30 : 12, wp.x, wp.y);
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
  }

  private onWindup(e: Infected, kind: 'rock' | 'shot' | 'charge'): void {
    this.onTelegraph('cover');
    if (kind === 'shot') this.sfx.reload();
    else this.sfx.windup(this.panFor(e.sprite.x));
  }

  private launch(e: Infected | Foreman, r: { x: number; y: number; distance: number; lane: number; kind: 'rock' | 'shot'; miss?: boolean }, tool?: ForemanTool): void {
    if (r.kind === 'shot') {
      // Disparo del cazador: fogonazo en la boca del cañón y proyectil rápido. El fallo
      // deliberado se abre a un lado y no puede dañar.
      this.hunterShots += 1;
      if (r.miss) this.hunterMisses += 1;
      this.projectiles.push(new Projectile(this, r.distance, r.lane, 'shot', undefined, undefined, !!r.miss));
      const fl = this.add.image(r.x, r.y, 'flash').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd27a).setScale(0.35).setDepth(1452);
      this.tweens.add({ targets: fl, alpha: 0, scale: 0.6, duration: 160, onComplete: () => fl.destroy() });
      this.sfx.shot(this.panFor(e.sprite.x) * 0.8);
      return;
    }
    this.throws += 1;
    if (tool) {
      // Herramienta de El Encargado: sprite propio, mismo vuelo y mismas reglas de cobertura.
      this.projectiles.push(new Projectile(this, r.distance, r.lane, 'rock', `v10-tool-${tool}`, TOOL_SIZE_M[tool]));
      this.sfx.whoosh(this.panFor(e.sprite.x));
      return;
    }
    // 0.16 · la clienta de la farmacia lanza frascos de cristal (mismo vuelo y reglas que el ladrillo).
    const tex = e instanceof Infected ? e.projectileTex : undefined;
    this.projectiles.push(tex ? new Projectile(this, r.distance, r.lane, 'rock', tex, 0.2) : new Projectile(this, r.distance, r.lane, 'rock'));
    this.sfx.whoosh(this.panFor(e.sprite.x));
  }

  private arrive(p: Projectile): void {
    if (p.kind === 'shot') {
      if (p.miss) {
        // Fallo deliberado: silba al pasar, nunca daña.
        this.dodged += 1;
        this.floatText(W / 2, H * 0.4, '¡Ha fallado!', '#d8e4ff', 32);
      } else if (this.shielded()) {
        this.onBlocked(W / 2, false, '¡Bloqueado!');
      } else {
        this.hunterHits += 1;
        this.takeDamage(GAME_CONFIG.hunter.damage, 'shot');
      }
      p.destroy();
      return;
    }
    const dmg = this.shielded() ? 0 : GAME_CONFIG.projectile.damage;
    if (dmg === 0) {
      this.onBlocked(p.x, false);
    } else {
      this.debris.explode(10, W / 2, H * 0.55);
      this.takeDamage(dmg, p.texture?.startsWith('v10-tool') ? 'tool' : 'rock');
    }
    p.destroy();
  }




  // ---------- Armas ----------

  /** Dispara el arma activa hacia (x, y) del mundo. */
  private fire(x: number, y: number): void {
    const now = this.elapsed;
    const result = tryFire(this.arsenal, now);
    if (result === 'empty') {
      this.sfx.dryFire();
      this.ammoHint();
      this.emitHud(true);
      return;
    }
    if (result !== 'fired') return;
    const gun = this.arsenal.active;
    const rounds = this.arsenal.lastRounds;
    this.shots += rounds;
    const pan = this.panFor(x);
    this.shotKick(gun === 'shotgun');
    const pellets = gun === 'shotgun' ? pelletPoints(x, y) : null;
    // El globo se acierta como un enemigo: con el disparo del arma activa (centro o perdigones).
    const balloonHit = !!this.balloon && (this.balloon.contains(x, y) || (pellets?.some((pt) => this.balloon!.contains(pt.x, pt.y)) ?? false));
    if (balloonHit) {
      if (gun === 'shotgun') this.sfx.shotgun(pan * 0.4);
      else this.sfx.shot(pan * 0.4);
      this.hits += 1;
      this.impactFx(x, y, 'hit');
      this.claimReward();
    } else if (pellets) this.fireShotgun(x, y, pan, pellets);
    else if (gun === 'rifle' || gun === 'mg') {
      // Ráfaga (fusil 3, ametralladora 5): cada bala con algo de dispersión. La munición
      // especial se cuenta por bala realmente disparada (también en ráfagas incompletas).
      const gap = burstOf(gun).gapMs;
      const sp = burstSpreadOf(this.arsenal, gun);
      for (let i = 0; i < rounds; i++) {
        const round = takeRound(this.arsenal, gun);
        if (round.type !== 'normal') this.specialShots[round.type] = (this.specialShots[round.type] ?? 0) + 1;
        if (round.switched) {
          this.events$.emit('subtitle', { text: 'Munición especial agotada: sigues con munición normal.', ms: 2600 });
          this.floatText(W / 2, H * 0.36, 'Munición especial agotada', '#ffb8a8', 30);
        }
        this.time.delayedCall(i * gap, () => {
          if (this.phase === 'over') return;
          if (i > 0) this.shotKick(false);
          this.fireBullet(x + (i ? (Math.random() - 0.5) * sp * 2 : 0), y + (i ? (Math.random() - 0.7) * sp * 2 : 0), pan, gun, round.type);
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
    // El disparo del cazador no se puede derribar (solo cubrirse).
    return this.projectiles.find((p) => !p.done && p.kind !== 'shot' && p.progress > 0.08 && Phaser.Math.Distance.Between(p.x, p.y, x, y) <= p.radius + 18);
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
  private damageFor(enemy: Enemy, damage: number, head: boolean, shotgun = false): number {
    if (enemy instanceof Bear) return enemy.adjustDamage(damage, head, shotgun);
    return damage;
  }

  private fireBullet(x: number, y: number, pan: number, gun: 'pistol' | 'rifle' | 'mg', ammo: AmmoType = 'normal'): void {
    if (gun !== 'pistol') this.sfx.rifle(pan * 0.4);
    else this.sfx.shot(pan * 0.4);
    const explosive = gun === 'pistol' && this.arsenal.upgrades.explosive;
    const rifleBlast = ammo === 'explosive';
    const proj = this.projectileAt(x, y);
    if (proj) {
      this.hits += 1;
      this.shatter(proj, pan);
      this.impactFx(x, y, 'hit');
      return;
    }
    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const result = resolveShot(targets, x, y, { body: bulletDamage(gun, false), head: bulletDamage(gun, true) });
    if (!result) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      this.impactFx(x, y, 'miss');
      if (explosive || rifleBlast) {
        const d = groundDistanceAt(y);
        if (d !== null && d < 30) this.explode(x, y, d, null, pan, rifleBlast ? 'rifle' : 'pistol');
      }
      return;
    }
    const enemy = this.enemies.find((e) => e.id === result.targetId)!;
    this.hits += 1;
    if (result.headshot) this.headshots += 1;
    let base = result.damage;
    // Punta hueca: más daño al cuerpo de caminantes y corredores (nada extra contra el Coloso).
    if (ammo === 'hollow' && !result.headshot) base = hollowBodyDamage(base, enemy.kind, enemy instanceof Infected && enemy.elite);
    let dmg = this.damageFor(enemy, base, result.headshot);
    if (explosive) dmg += this.damageFor(enemy, WC.pistol.explosiveDirect, false);
    const died = enemy.hit(dmg, this.elapsed);
    this.sfx.hit(result.headshot, pan);
    this.bloodFx(x, y, result.headshot || ammo === 'hollow', enemy.sprite.displayHeight * (ammo === 'hollow' ? 1.5 : 1));
    this.impactFx(x, y, result.headshot ? 'head' : 'hit');
    if (ammo !== 'normal') this.specialImpactFx(x, y, ammo);
    if (enemy instanceof Bear) this.bossHitText(x, y, dmg, result.headshot);
    if (explosive || rifleBlast) this.explode(x, y, enemy.distance, enemy, pan, rifleBlast ? 'rifle' : 'pistol');
    if (ammo === 'piercing') this.pierce(x, y, enemy, base, pan);
    if (died) this.onKill(enemy, result.headshot, pan);
  }

  /** Perforante: el impacto sigue y alcanza a otro infectado alineado detrás (daño reducido). */
  private pierce(x: number, y: number, first: Enemy, damage: number, pan: number): void {
    const slop = WC.special.pierceSlopPx;
    const next = this.enemies
      .filter((e) => e.alive && e !== first && e.distance > first.distance)
      .map((e) => ({ e, b: e.target().body }))
      .filter(({ b }) => x >= b.x - slop && x <= b.x + b.w + slop)
      .sort((a, b) => a.e.distance - b.e.distance)[0];
    if (!next) return;
    const b = next.b;
    const tx = Phaser.Math.Clamp(x, b.x, b.x + b.w);
    const ty = Phaser.Math.Clamp(y, b.y + b.h * 0.15, b.y + b.h * 0.6);
    const line = this.add.line(0, 0, x, y, tx, ty, 0x9cc8ff, 0.85).setOrigin(0, 0).setLineWidth(3).setDepth(1406).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: line, alpha: 0, duration: 220, onComplete: () => line.destroy() });
    this.specialImpactFx(tx, ty, 'piercing');
    this.pierces += 1;
    const dmg = this.damageFor(next.e, damage * WC.special.pierceFactor, false);
    const died = next.e.hit(dmg, this.elapsed);
    this.blood.setParticleScale(0.45, 0.06);
    this.blood.explode(8, tx, ty);
    if (died) this.onKill(next.e, false, pan);
  }

  /** Destello propio de cada munición especial en el punto alcanzado (breve). */
  private specialImpactFx(x: number, y: number, ammo: AmmoType): void {
    const color = ammo === 'hollow' ? 0xc0182a : ammo === 'explosive' ? 0xffa040 : 0x8fc2ff;
    const ring = this.add.circle(x, y, 6, color, 0.5).setStrokeStyle(3, color, 0.95).setDepth(1407).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, radius: ammo === 'hollow' ? 26 : 34, alpha: 0, duration: 200, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
  }

  /** Disparo explosivo: destello naranja, onda visible y daño a los cercanos. */
  private explode(x: number, y: number, distance: number, direct: Enemy | null, pan: number, source: 'pistol' | 'rifle' = 'pistol'): void {
    this.explosions += 1;
    this.sfx.explosion(pan * 0.5);
    const ppm = project(distance, 0).pxPerMeter;
    const radiusM = source === 'rifle' ? WC.special.explosiveRadiusM : WC.pistol.explosiveRadiusM;
    const r = radiusM * ppm;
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
      const dmg = source === 'rifle' ? rifleSplashDamage(meters) : splashDamage(meters);
      if (dmg <= 0) continue;
      const real = this.damageFor(e, dmg, false);
      const died = e.hit(real, this.elapsed, 0.6);
      this.blood.setParticleScale(0.5, 0.08);
      this.blood.explode(8, ex, t.y + t.h * 0.4);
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
        // Perdigón perdido: impacto en el escenario donde cae (sin marcas de apuntado).
        this.impactFx(pt.x, pt.y, 'pellet');
        continue;
      }
      anyHit = true;
      const enemy = this.enemies.find((e) => e.id === r.targetId)!;
      const dmg = this.damageFor(enemy, r.damage * shotgunFalloff(enemy.distance), r.headshot, true);
      const acc = damageBy.get(r.targetId) ?? { dmg: 0, head: false, pellets: 0 };
      acc.dmg += dmg;
      acc.head ||= r.headshot;
      acc.pellets += 1;
      damageBy.set(r.targetId, acc);
      this.blood.setParticleScale(0.35, 0.05);
      this.blood.explode(4, pt.x, pt.y);
    }
    void spec;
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
      if (enemy instanceof Bear) this.bossHitText(x, y, d.dmg, d.head);
      if (died) this.onKill(enemy, d.head, pan);
    }
  }

  private onKill(enemy: Enemy, headshot: boolean, pan: number, bonus = 1): void {
    this.kills += 1;
    this.earnCoins(enemy);
    this.killsByKind[enemy.kind] = (this.killsByKind[enemy.kind] ?? 0) + 1;
    this.score += Math.round(enemy.stats.score * (headshot ? 2 : 1) * bonus);
    releaseTurn(this.director, enemy.id, this.elapsed, 300);
    this.time.delayedCall(60, () => this.sfx.kill(pan));
    if (enemy instanceof Foreman) this.onForemanDefeated();
    if (enemy instanceof Bear) this.onBearDefeated();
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
    const urgency = (e: Enemy) => e.meleePrep(now) ?? -1;
    const targets = meleeTargets(this.enemies, spec.range, spec.targets, urgency);
    spendMelee(this.arsenal, now, targets.length > 0);
    const first = targets[0]?.target().body;
    const sx = first ? first.x + first.w / 2 : W * 0.5;
    const sy = first ? first.y + first.h * 0.35 - this.cameras.main.scrollY : H * 0.6;
    void sx;
    void sy;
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
        // Infectados normales: el cuchillo los abate en 3 golpes y el hacha en 2. Colosos: daño fijo.
        const normal = target instanceof Infected && target.kind !== 'brute' && !target.elite;
        const dmg = normal ? (target as Infected).maxHp / spec.hits + 1e-6 : this.damageFor(target, spec.damage, false);
        const died = target.meleeHit(this.elapsed, dmg, spec.knockback, spec.staggerMs);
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

  /** Retroceso del disparo: solo una sacudida breve de cámara (no hay arma ni fogonazo en pantalla). */
  private shotKick(big: boolean): void {
    this.cameras.main.shake(big ? 120 : 60, big ? 0.005 : 0.002);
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

  /**
   * Impacto de bala justo en el punto alcanzado (dura menos de medio segundo: no es una marca de apuntado).
   * En un infectado: destello breve y salpicadura (la sangre la pone bloodFx). En el escenario: chispa,
   * agujero oscuro que se apaga y, en el suelo mojado, salpicadura de agua.
   */
  private impactFx(x: number, y: number, kind: 'hit' | 'head' | 'miss' | 'pellet'): void {
    const d = groundDistanceAt(y - this.cameras.main.scrollY);
    const size = d ? Phaser.Math.Clamp(project(d, 0).pxPerMeter / 190, 0.3, 2.2) : 0.6;
    if (kind === 'hit' || kind === 'head') {
      const f = this.add.circle(x, y, kind === 'head' ? 14 : 10, kind === 'head' ? 0xffd2b0 : 0xfff2e0, 0.9).setDepth(1405).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: f, scale: 0.2, alpha: 0, duration: 110, onComplete: () => f.destroy() });
      return;
    }
    const big = kind === 'miss';
    this.sparks.explode(big ? 5 : 2, x, y);
    const hole = this.add.circle(x, y, (big ? 5 : 3) * size, 0x0b0a09, 0.75).setDepth(1395);
    this.tweens.add({ targets: hole, alpha: 0, duration: 420, delay: 60, onComplete: () => hole.destroy() });
    if (d !== null && d < 40) {
      // Suelo mojado: salpicadura de agua y barro.
      this.dust.setParticleScale(0.35 * size, 0.8 * size);
      this.dust.explode(big ? 8 : 3, x, y);
    }
  }

  // ---------- Jefe y recompensa ----------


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
    this.sfx.weaponPickup();
    this.events$.emit('unlock', { title: 'Fusil de asalto desbloqueado', text: first ? 'Guardado: queda en tu arsenal. Cada toque dispara una ráfaga de tres.' : 'Ya estaba en tu arsenal: munición recargada.' });
    this.pickup = null;
    this.exitReady = true;
    if (this.finale) {
      // Umbral: con el fusil, el jugador decide cuándo entrar en el almacén (T05).
      this.time.delayedCall(2200, () => this.events$.emit('subtitle', { text: 'Cuando estés listo, pulsa «Entrar en el almacén».', ms: 5200 }));
      this.emitHud(true);
      return;
    }
    // Tramo breve de prueba (0.7, tras el jefe): unos infectados lentos por el portón.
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
    if (this.finale) {
      // 0.9.1: «Entrar en el almacén» — animación de entrada y última parte de la fase.
      this.finale = false;
      this.exitReady = false;
      this.pickup?.destroy();
      this.pickup = null;
      this.playSequence(SEQUENCES.T05);
      return;
    }
    this.completed = true;
    recordCompletion(undefined, { wallet: copyWallet(this.wallet), arsenal: snapshotArsenal(this.arsenal), difficulty: this.difficulty });
    this.finish('complete');
  }

  // ---------- Daño y fin ----------

  private takeDamage(damage: number, source: string, melee = false, exact = false): number {
    // `exact`: daño definido como fracción de la vida (zarpazo del oso), igual en toda dificultad.
    const scaled = source === 'debug' || exact ? damage : damage * DIFFICULTY_TUNING[this.difficulty].damage;
    const applied = hurtPlayer(this.player, scaled, this.elapsed);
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
    this.recallRex();
    this.clearObjectives();
    this.closeOffer();
    silence(this.radio, this.elapsed);
    this.events$.emit('radio', null);
    this.clearEscort();
    if (this.detour) {
      // Caer en un desvío no bloquea nada: la misión queda fallida y se reintenta desde la ruta.
      transition(this.missionLog, this.detour.def.id, 'failed', this.runId);
      storeMissions(this.missionLog);
      this.detour = null;
    }
    this.queue = [];
    this.gestures.clear();
    this.balloon?.destroy();
    this.balloon = null;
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
      missionsDone: completedCount(this.missionLog),
      rexInterventions: this.rex.interventions,
      lore: this.lore.map((id) => missionDef(id).reward.lore),
    });
  }

  /** URL del fondo en pantalla (para los márgenes integrados de la interfaz). */
  private bgUrl(): string {
    const key = this.bg?.texture?.key;
    const urls = this.registry.get('assetUrls') as Record<string, string> | undefined;
    return (key && urls?.[key]) || '';
  }

  // ---------- 0.14 · Rex ----------

  /** Rex puede salir: en combate o en el objetivo de un desvío, nunca en secuencias, feria u ofertas. */
  private rexCanAct(): boolean {
    return this.active && !this.seq?.active && !this.offer && this.elapsed >= this.inputArmedAt;
  }

  setRexAuto(on: boolean): void {
    this.rexAuto = on;
    this.emitHud(true);
  }

  /** Botón de huella / tecla H: orden manual (comparte la recuperación con el automático). */
  rexCommand(): void {
    if (this.phase === 'over' || this.paused) return;
    if (!this.rexCanAct()) return;
    const now = this.elapsed;
    const res = rexCommandOf(this.rex, now, this.rexCandidates(), 'manual', rexUpgradesOf(this.wallet));
    if (res.ok) {
      this.onRexOut(false);
      return;
    }
    if (res.reason === 'cooldown') this.events$.emit('subtitle', { text: `Rex se recupera: ${Math.ceil(cooldownLeft(this.rex, now) / 1000)} s.`, ms: 1400 });
    else if (res.reason === 'none') this.events$.emit('subtitle', { text: 'Rex: no hay nadie a su alcance.', ms: 1300 });
  }

  private onRexOut(auto: boolean): void {
    this.sfx.growl();
    this.time.delayedCall(180, () => this.sfx.bark(-0.4, true));
    if (auto) this.floatText(150, 960, 'REX', '#ffd27a', 28);
    this.emitHud(true);
  }

  /** Lo que Rex sabe de cada enemigo (vivo, a la vista, peligroso, especial o jefe). */
  private rexCandidates(): RexCandidate[] {
    const now = this.elapsed;
    const out: RexCandidate[] = [];
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const boss = e instanceof Bear || e instanceof Foreman || (e instanceof Infected && e.elite);
      const t = e.target();
      const cx = t.body.x + t.body.w / 2;
      const onScreen = cx > -40 && cx < W + 40;
      const hidden = !(e instanceof Foreman) && this.hiddenByCover(t, e.distance);
      out.push({
        id: e.id,
        distance: e.distance,
        alive: true,
        visible: onScreen && !hidden,
        threat: e.meleePrep(now) !== null || (e instanceof Infected && e.windingUp) || e.distance < 4,
        special: !boss && (e.kind === 'brute' || e.kind === 'thrower' || e.kind === 'hunter'),
        boss,
        distractable: boss,
        airborne: e instanceof Crow,
      });
    }
    return out;
  }

  /** Pies y altura del objetivo en pantalla (la cámara del mundo puede estar acercada). */
  private screenAim(e: Enemy): RexAim {
    const b = e.target().body;
    const cam = this.cameras.main;
    const z = cam.zoom || 1;
    return { x: (b.x + b.w / 2 - cam.worldView.x) * z, y: (b.y + b.h - cam.worldView.y) * z, h: b.h * z };
  }

  private updateRex(now: number): void {
    const view = this.rexView;
    const hide = this.phase === 'idle' || this.phase === 'moving' || this.phase === 'bonus' || !!this.seq?.active;
    view?.setHidden(hide);
    if (hide) return;
    if (this.active && !this.offer) {
      const auto = autoCheck(this.rex, now, this.rexCandidates(), this.rexAuto && this.rexCanAct(), rexUpgradesOf(this.wallet));
      if (auto?.ok) this.onRexOut(true);
    }
    const step = stepRex(this.rex, now);
    if (step.entered.includes('jump')) this.sfx.bark(0, false);
    if (step.impact) this.rexImpact(step.impact);
    if (step.entered.includes('idle')) this.emitHud(true);
    // Dónde está ahora el primer objetivo (si sigue vivo); si no, Rex usa la última posición.
    const first = this.rex.targets.find((id) => this.enemies.some((e) => e.id === id && e.alive));
    const enemy = first !== undefined ? this.enemies.find((e) => e.id === first) : undefined;
    const aim = enemy ? this.screenAim(enemy) : null;
    const total = rexCooldownMs(rexUpgradesOf(this.wallet));
    view?.update(this.rex, now, aim, 1 - cooldownLeft(this.rex, now) / Math.max(1, total));
  }

  /** La mordida: se resuelve una vez y solo contra objetivos que siguen vivos. */
  private rexImpact(ids: number[]): void {
    const now = this.elapsed;
    const up = rexUpgradesOf(this.wallet);
    let bruised = false;
    for (const id of ids) {
      const e = this.enemies.find((x) => x.id === id);
      if (!e || !e.alive) continue;
      const boss = e instanceof Bear || e instanceof Foreman || (e instanceof Infected && e.elite);
      const special = !boss && (e.kind === 'brute' || e.kind === 'thrower' || e.kind === 'hunter');
      const effect = effectFor({ boss, special });
      const t = e.target().body;
      const cx = t.x + t.w / 2;
      const cy = t.y + t.h * 0.45;
      this.sfx.bite(this.panFor(cx));
      this.blood.explode(14, cx, cy);
      if (effect === 'distract') {
        (e as Bear | Foreman | Infected).distract(now, distractMs(up));
        this.floatText(cx, t.y - 20, '¡DISTRAÍDO!', '#ffd27a', 32);
        continue;
      }
      if (effect === 'wound') {
        const died = e.meleeHit(now, woundDamage((e as Infected).maxHp ?? e.stats.hp, up), 0.6, 700);
        this.floatText(cx, t.y - 20, '¡MORDIDO!', '#ffd27a', 30);
        if (died) this.onKill(e, false, this.panFor(cx));
        if (!bruised) bruised = bruise(this.rex, up);
        continue;
      }
      // Normal: neutralizado (la baja cuenta y da sus monedas una sola vez, como cualquier otra).
      if (e.meleeHit(now, e.hp + 1, 0.8, 500)) this.onKill(e, false, this.panFor(cx));
    }
    if (bruised) this.time.delayedCall(500, () => this.events$.emit('subtitle', { text: 'Rex se ha llevado un golpe: tardará algo más en recuperarse.', ms: 2600 }));
    this.emitHud(true);
  }

  /** Rex vuelve a su sitio sin morder (secuencias, cambio de escena, fin). La recuperación sigue. */
  private recallRex(): void {
    recall(this.rex, this.elapsed);
    this.rexView?.snapHome();
  }

  // ---------- 0.14 · Radio de la Comandante Vega ----------

  private say(line: RadioLine, key: string, priority: RadioPriority = PRIORITY.normal, sticky = false): void {
    pushRadio(this.radio, { key, text: line.text, mood: line.mood, kind: line.kind, priority, voice: line.voice, sticky }, this.elapsed);
  }

  private sayText(text: string, mood: VegaMood, kind: RadioKind, key: string, priority: RadioPriority = PRIORITY.high): void {
    pushRadio(this.radio, { key, text, mood, kind, priority, sticky: true }, this.elapsed);
  }

  /** Al empezar o continuar: Rex en su sitio, radio en marcha y misiones a medias resueltas. */
  private startCompanions(resumed: boolean): void {
    if (!this.runId) this.runId = loadSave().bonus.run;
    if (settleInterrupted(this.missionLog, this.runId).length) storeMissions(this.missionLog);
    this.rexView?.snapHome();
    this.radioOnline = stageIndex(this.stage.id) >= 1;
    if (!resumed && this.stage.id === 'car') this.time.delayedCall(4200, () => this.say(STATIC_LINE, 'static', PRIORITY.low));
    else this.zoneRadio(this.stage);
  }

  /** Llegada a un punto: línea de zona (una vez por partida) y apoyo de misiones completadas. */
  private zoneRadio(stage: StageDef): void {
    if (stage.id !== 'car') this.radioOnline = true;
    const line = ZONE_RADIO[stage.id];
    if (line) this.say(line, `zone:${stage.id}`, PRIORITY.normal);
    for (const echo of MISSION_ECHOES) {
      if (echo.at !== stage.id || this.missionLog[echo.mission]?.status !== 'completed') continue;
      const key = `echo:${echo.mission}`;
      if (!pushRadio(this.radio, { key, text: echo.line.text, mood: echo.line.mood, kind: echo.line.kind, priority: PRIORITY.normal, voice: echo.line.voice, sticky: true }, this.elapsed)) continue;
      if (echo.heal > 0) this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + echo.heal);
    }
  }

  private threatRadio(order: MissionSpawn): void {
    if (!this.radioOnline) return;
    // 0.16 · los infectados propios de una misión tienen su aviso (el sargento no es «el Coloso»).
    const skin = order.kind === 'crow' ? (this.stage.birdTexture === BAT_TEXTURE ? 'bat' : null) : (order.skin ?? this.stage.skins?.[order.kind] ?? null);
    const own = skin ? SKIN_THREAT_RADIO[skin] : undefined;
    if (own) {
      this.say(own, `threat:${skin}`, own.critical ? PRIORITY.critical : PRIORITY.high);
      return;
    }
    const k = order.elite ? 'elite' : order.pack ? 'pack' : order.kind;
    const line = THREAT_RADIO[k];
    if (line) this.say(line, `threat:${k}`, line.critical ? PRIORITY.critical : PRIORITY.high);
  }

  private updateRadio(now: number): void {
    if (this.radioOnline && now >= this.nextRadioCheckAt && (this.phase === 'spawning' || this.phase === 'break')) {
      this.nextRadioCheckAt = now + 1000;
      const a = this.arsenal;
      const g = a.guns[a.active];
      if (g.reserve <= GAME_CONFIG.radio.lowReserve && g.mag <= Math.ceil(magazineOf(a, a.active) / 3)) this.say(ammoLine(gunSpec(a.active).label.toLowerCase()), `ammo:${a.active}`, PRIORITY.normal);
    }
    const st = stepRadio(this.radio, now);
    if (!st.changed) return;
    if (st.started) this.sfx.radioOpen(st.started.priority >= PRIORITY.high);
    else this.sfx.radioClose();
    this.events$.emit('radio', this.radio.current);
  }

  // ---------- 0.14 · Misiones narrativas opcionales ----------

  private offerMission(def: SideMissionDef, then: () => void): void {
    transition(this.missionLog, def.id, 'offered', this.runId);
    storeMissions(this.missionLog);
    const ms = GAME_CONFIG.sideMissions.decideMs;
    this.offer = { def, then, deadline: ms > 0 ? this.elapsed + ms : 0 };
    this.offerSeq += 1;
    this.sfx.radioOpen(true);
    this.events$.emit('missionOffer', { id: def.id, title: def.title, text: def.offer.text, mood: def.offer.mood, thumb: `/assets/misiones/${def.thumb}.webp`, accept: def.acceptLabel ?? 'Aceptar misión', ms, key: this.offerSeq });
    this.emitHud(true);
  }

  private closeOffer(): void {
    if (!this.offer) return;
    this.offer = null;
    this.events$.emit('missionOffer', null);
  }

  /** Respuesta a Vega: aceptar entra en el desvío; seguir continúa la ruta en el mismo punto. */
  answerMission(accept: boolean): void {
    const o = this.offer;
    if (!o || this.phase === 'over') return;
    this.closeOffer();
    const id = o.def.id;
    if (!accept) {
      transition(this.missionLog, id, 'declined', this.runId);
      storeMissions(this.missionLog);
      this.sayText(o.def.declined, 'neutral', 'mission', `mission:${id}:declined`);
      o.then();
      return;
    }
    transition(this.missionLog, id, 'accepted', this.runId);
    const returnTo = getStage(o.def.at as StageId);
    // Punto de vuelta guardado antes de salir: lo principal no se pierde pase lo que pase.
    this.saveCheckpointNow(0, undefined, returnTo);
    transition(this.missionLog, id, 'active', this.runId);
    this.missionLog[id]!.step = 0;
    storeMissions(this.missionLog);
    this.detour = { def: o.def, step: 0, returnTo };
    this.sayText(o.def.accepted, 'decided', 'mission', `mission:${id}:accepted`);
    this.goToStage(getStage(o.def.stages[0] as StageId));
  }

  private stageCard(next: StageDef): { title: string; text: string; index: number; total: number } {
    const d = this.detour;
    if (d && !isMainStage(next.id)) return { title: next.title, text: next.intro, index: d.def.stages.indexOf(next.id as never), total: d.def.stages.length };
    return { title: next.title, text: next.intro, index: stageIndex(next.id), total: STAGES.length };
  }

  /** Escena del desvío despejada: aparece lo que hay que rescatar o recoger. */
  private startObjective(): void {
    const st = detourStage(this.stage.id);
    if (!st || this.phase === 'over') return;
    this.phase = 'reward';
    this.queue = [];
    const obj = st.objective;
    // Escolta: la cumplen los aliados al llegar (pueden seguir andando con la escena ya limpia).
    if (obj.kind === 'escort') {
      this.emitHud(true);
      return;
    }
    this.clearObjectives();
    if (obj.allies?.length) {
      const place = () => {
        if (this.phase !== 'reward' || !this.detour) return;
        this.objectives = obj.allies!.map((a) => new Ally(this, a.id, ALLY_LOOKS[a.look], 1, 'place', { x: a.x, y: a.y, h: a.h }));
        this.sayText('Los veo. Están bien. Tócalos para sacarlos de ahí.', 'info', 'mission', `obj:${st.id}:allies`, PRIORITY.high);
        this.emitHud(true);
      };
      if (obj.bg) this.showObjectiveBg(obj.bg, place);
      else place();
      return;
    }
    if (!obj.spots.length) {
      this.sayText(obj.done, 'info', 'mission', `obj:${st.id}`);
      this.emitHud(true);
      this.time.delayedCall(1500, () => this.advanceDetour());
      return;
    }
    const label = obj.label;
    // 0.16 · cada objeto con su propia imagen (diario, terminal, dos lotes de medicinas distintos).
    this.objectives = obj.spots.map((p) => new Pickup(this, p.tex && this.textures.exists(p.tex) ? p.tex : `obj-${obj.kind}`, p.x, p.y, p.w ?? 130, p.label ?? label));
    this.sfx.balloonAppear();
    // Sin subtítulo: el objetivo lleva su propia etiqueta y la insignia del desvío dice qué hacer.
    this.emitHud(true);
  }

  /** 0.15 · fundido al fondo del momento del objetivo (asomarse al interior de la ambulancia). */
  private showObjectiveBg(key: string, then: () => void): void {
    if (!this.textures.exists(key)) {
      then();
      return;
    }
    this.tweens.add({ targets: this.blackout, fillAlpha: 1, duration: 420, ease: 'Quad.easeIn', onComplete: () => {
      this.bg.setTexture(key).clearTint();
      this.insideView = true;
      this.barrier.setVisible(false);
      this.barrierBase.setVisible(false);
      this.occ.setVisible(false);
      this.lampGlow.setAlpha(0);
      this.fogFar.setAlpha(0.05);
      this.fogNear.setAlpha(0.03);
      this.emitHud(true);
      this.tweens.add({ targets: this.blackout, fillAlpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: then });
    } });
  }

  private objectiveText(): string {
    const st = detourStage(this.stage.id);
    if (!st) return '';
    const obj = st.objective;
    if (obj.kind === 'escort') {
      const n = obj.escort?.length ?? 0;
      const safe = this.escort.filter((a) => !a.active && !a.down).length;
      return this.escort.length ? `Escolta · a salvo ${safe}/${n}` : obj.clearText ?? 'Escolta a los sanitarios';
    }
    if (obj.allies?.length) {
      const total = obj.allies.length;
      const done = this.objectives.length ? total - this.objectives.filter((o) => o.active).length : 0;
      return this.objectives.length ? `Rescata ${done}/${total}` : obj.clearText ?? 'Despeja las puertas';
    }
    if (obj.kind === 'clear') return obj.clearText ?? 'Despeja la carretera';
    // 0.16 · mientras se despeja la escena, qué hay que despejar (luego, el objetivo).
    if (!this.objectives.length && obj.clearText) return obj.clearText;
    const total = obj.spots.length;
    const done = total - this.objectives.filter((o) => o.active).length;
    const verb = { rescue: 'Evacua', medicine: 'Recoge las medicinas', intel: 'Recupera la información', signal: 'Comprueba' }[obj.kind];
    return total > 1 ? `${verb} ${done}/${total}` : verb;
  }

  private collectObjective(o: Pickup | Ally): void {
    if (!o.collect()) return;
    this.sfx.pickup();
    const st = detourStage(this.stage.id);
    if (this.objectives.some((x) => x.active) || !st) {
      this.emitHud(true);
      return;
    }
    this.sayText(st.objective.done, 'info', 'mission', `obj:${st.id}`);
    this.emitHud(true);
    this.time.delayedCall(1500, () => this.advanceDetour());
  }

  // ---------- 0.15 · escolta de los sanitarios ----------

  private startEscort(): void {
    const st = detourStage(this.stage.id);
    const list = st?.objective.escort;
    if (!list?.length || !this.detour || this.escort.length) return;
    const hp = this.escortCfg().allyHp;
    this.escortDone = false;
    this.escort = list.map((e) => new Ally(this, e.id, ALLY_LOOKS[e.look], hp, 'escort', { distance: e.from.distance, lane: e.from.lane }));
    this.emitHud(true);
  }

  private updateEscort(dt: number, now: number): void {
    if (!this.escort.length || !this.detour || this.escortDone) return;
    if (this.phase === 'over' || this.phase === 'moving') return;
    const paths = detourStage(this.stage.id)?.objective.escort;
    if (!paths) return;
    const cfg = this.escortCfg();
    let pending = 0;
    for (const a of this.escort) {
      if (!a.active) continue;
      const path = paths.find((p) => p.id === a.id)!;
      let touching = 0;
      for (const e of this.enemies) {
        if (!(e instanceof Infected) || !e.alive) continue;
        if (Math.abs(e.distance - a.distance) < cfg.contactM && Math.abs(e.lane - a.lane) < cfg.contactLane) touching += 1;
      }
      a.stopped = touching > 0;
      if (touching) {
        if (a.hurt(cfg.allyDps * touching * dt, now)) {
          this.failDetour('ally');
          return;
        }
        if (now >= this.allyAlertAt) {
          this.allyAlertAt = now + 6000;
          this.sayText('¡Tienen uno encima! ¡Quítaselo!', 'alert', 'alert', 'escort:hit', PRIORITY.critical);
        }
      }
      const span = Math.max(0.1, path.from.distance - path.to.distance);
      a.walk((span * dt * 1000) / cfg.escortMs);
      const k = Phaser.Math.Clamp(1 - (a.distance - path.to.distance) / span, 0, 1);
      a.lane = path.from.lane + (path.to.lane - path.from.lane) * k;
      if (a.distance <= path.to.distance + 0.01) a.arrive();
      else pending += 1;
    }
    for (const a of this.escort) a.update(now);
    if (!pending) this.completeEscort();
  }

  /** Han llegado todos: suben al vehículo, la carretera queda atrás y la misión se cierra. */
  private completeEscort(): void {
    if (this.escortDone) return;
    this.escortDone = true;
    const st = detourStage(this.stage.id);
    this.queue = [];
    this.clearField();
    this.phase = 'reward';
    if (st) this.sayText(st.objective.done, 'decided', 'mission', `obj:${st.id}`, PRIORITY.high);
    this.emitHud(true);
    this.time.delayedCall(1800, () => this.advanceDetour());
  }

  /** 0.16 · reglas de la escolta: las de la ambulancia, con los ajustes propios de la casa. */
  private escortCfg() {
    const SM = GAME_CONFIG.sideMissions;
    return this.detour?.def.id === 'casa' ? { ...SM.ambulancia, allyHp: SM.casa.allyHp, escortMs: SM.casa.escortMs } : SM.ambulancia;
  }

  private clearEscort(): void {
    for (const a of this.escort) a.destroy();
    this.escort = [];
    this.escortDone = false;
  }

  /** ¿Hay un infectado más cerca que `distance` bajo el punto (x, y)? (para no bloquear su disparo). */
  private enemyInFrontAt(x: number, y: number, distance: number): boolean {
    const inBox = (b: Box) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    return this.enemies.some((e) => {
      if (!e.alive || e.distance >= distance) return false;
      const t = e.target();
      return inBox(t.body) || inBox(t.head);
    });
  }

  /**
   * Fracaso del desvío sin morir: caen los sanitarios o el jugador abandona desde la pausa.
   * Misión fallida (se puede volver a ofrecer en otra partida), sin recompensa, y vuelta al
   * punto de la ruta con la salud, la munición y las monedas que se llevaban.
   */
  private failDetour(reason: 'ally' | 'abandon'): void {
    const d = this.detour;
    if (!d || this.phase === 'over') return;
    const id = d.def.id;
    transition(this.missionLog, id, 'failed', this.runId);
    storeMissions(this.missionLog);
    this.detour = null;
    this.clearObjectives();
    this.clearEscort();
    this.queue = [];
    const line = reason === 'abandon' ? 'Entendido, abandonas la misión. Vuelve a la ruta.' : d.def.failed;
    this.sayText(line, 'worried', 'mission', `mission:${id}:failed`, PRIORITY.critical);
    this.events$.emit('unlock', {
      title: `Misión fallida · ${d.def.title}`,
      text: reason === 'ally' ? 'Han caído los sanitarios. Vuelves a la ruta con lo que llevabas.' : 'Vuelves a la ruta con lo que llevabas.',
    });
    this.goToStage(d.returnTo);
  }

  /** Pausa › «Abandonar misión» (solo dentro de un desvío). */
  abandonMission(): void {
    if (!this.detour || this.phase === 'over') return;
    this.failDetour('abandon');
  }

  private clearObjectives(): void {
    for (const o of this.objectives) o.destroy();
    this.objectives = [];
  }

  private advanceDetour(): void {
    const d = this.detour;
    if (!d || this.phase === 'over' || this.phase === 'moving') return;
    this.clearObjectives();
    d.step += 1;
    if (d.step < d.def.stages.length) {
      const rec = this.missionLog[d.def.id];
      if (rec) rec.step = d.step;
      storeMissions(this.missionLog);
      this.goToStage(getStage(d.def.stages[d.step] as StageId));
      return;
    }
    this.completeDetour();
  }

  /**
   * Fin del desvío: misión completada, recompensa (una sola vez para siempre) y vuelta al punto
   * de la ruta. La misión cerrada, la recompensa y el punto de control van en la misma escritura.
   */
  private completeDetour(): void {
    const d = this.detour!;
    const id = d.def.id;
    transition(this.missionLog, id, 'completed', this.runId);
    const parts: string[] = [];
    if (claimReward(this.missionLog, id)) {
      const r = d.def.reward;
      this.wallet.coins += r.coins;
      this.coinGain = { amount: r.coins, id: (this.coinGain?.id ?? 0) + 1 };
      parts.push(`+${r.coins} monedas`);
      const p = addReserve(this.arsenal, 'pistol', r.pistol);
      if (p) parts.push(`+${p} balas`);
      const sg = this.arsenal.unlocked.shotgun ? addReserve(this.arsenal, 'shotgun', r.shotgun) : 0;
      if (sg) parts.push(`+${sg} cartuchos`);
      const before = this.player.hp;
      this.player.hp = Math.min(GAME_CONFIG.player.maxHp, this.player.hp + r.heal);
      if (this.player.hp > before) parts.push(`+${Math.round(this.player.hp - before)} de salud`);
      if (r.grenades && addGrenade(this.arsenal, r.grenades)) parts.push(`+${r.grenades} granada`);
      if (!this.lore.includes(id)) this.lore.push(id);
    }
    this.detour = null;
    const cp = this.buildCheckpoint(0, undefined, d.returnTo);
    this.checkpoint = cp;
    storeMissions(this.missionLog, undefined, { lore: this.lore, checkpoint: cp });
    this.sayText(d.def.complete, 'decided', 'mission', `mission:${id}:complete`, PRIORITY.critical);
    this.events$.emit('unlock', { title: `Misión completada · ${d.def.title}`, text: parts.length ? parts.join(' · ') : 'Ya se había cobrado antes.' });
    this.sfx.weaponPickup();
    this.goToStage(d.returnTo);
  }

  // ---------- 0.14 · depuración ----------

  debugRex() {
    const now = this.elapsed;
    return { state: this.rex.state, ready: rexReady(this.rex, now), cooldownLeft: cooldownLeft(this.rex, now), interventions: this.rex.interventions, auto: this.rexAuto, targets: [...this.rex.targets], candidates: this.rexCandidates().length };
  }

  debugRexReady(): void {
    this.rex.readyAt = this.elapsed;
    this.emitHud(true);
  }

  debugRadio() {
    return { current: this.radio.current, queue: this.radio.queue.map((q) => q.key), online: this.radioOnline };
  }

  /** Solo pruebas: ofrece ahora la misión (como al llegar a su punto). */
  debugOffer(id: MissionId): boolean {
    if (this.phase === 'over' || this.offer || this.detour) return false;
    const def = missionDef(id);
    this.offerSeen.add(id);
    if (!canOffer(this.missionLog, id, this.runId)) return false;
    this.clearField();
    this.phase = 'moving';
    this.offerMission(def, () => {
      this.phase = 'break';
      this.breakUntil = this.elapsed + 600;
      this.emitHud(true);
    });
    return true;
  }

  debugDetour() {
    return this.detour ? { id: this.detour.def.id, step: this.detour.step, stage: this.stage.id, phase: this.phase, returnTo: this.detour.returnTo.id } : null;
  }

  debugObjectives() {
    return this.objectives.filter((o) => o.active).map((o) => {
      const p = o.position;
      return { x: p.x, y: p.y - this.cameras.main.scrollY };
    });
  }

  debugAllies() {
    const list = this.escort.length ? this.escort : this.objectives.filter((o): o is Ally => o instanceof Ally);
    return list.map((a) => ({ id: a.id, hp: a.hp, active: a.active, down: a.down, distance: a.distance, lane: a.lane, stopped: a.stopped, x: a.position.x, y: a.position.y - this.cameras.main.scrollY }));
  }

  /** Solo pruebas: los sanitarios llegan ya (o bajan a `hp` de vida). */
  debugEscort(o: { arrive?: boolean; hp?: number; near?: number }): void {
    for (const a of this.escort) {
      if (o.hp !== undefined) a.hp = o.hp;
      if (o.near !== undefined) a.distance = o.near;
      if (o.arrive) a.distance = 0;
    }
  }

  /** Solo pruebas (0.16): tipo, aspecto y textura de los enemigos vivos. */
  debugEnemies() {
    return this.enemies.filter((e) => e.alive).map((e) => ({
      kind: e.kind,
      skin: e instanceof Infected ? e.skin : null,
      elite: e instanceof Infected ? e.elite : false,
      texture: (e as { sprite?: Phaser.GameObjects.Image }).sprite?.texture.key ?? '',
      distance: e.distance,
    }));
  }

  debugCollectObjectives(): void {
    for (const o of [...this.objectives]) if (o.active) this.collectObjective(o);
  }

  // ---------- Utilidades ----------

  private spawn(order: MissionSpawn): void {
    const distance = order.distance ?? this.stage.spawnDistance;
    // Puntos de la 0.8: los infectados llegan por el asfalto libre, no por detrás del objeto de cobertura.
    const path = this.stage.path;
    if (path) order = { ...order, lane: Phaser.Math.Clamp(order.lane * path.spread + path.shift, -1, 1) };
    const speed = DIFFICULTY_TUNING[this.difficulty].speed;
    if (order.kind === 'crow') this.enemies.push(new Crow(this, order.lane < 0 ? -1 : 1, speed, this.stage.birdTexture));
    else if (order.kind === 'bear') {
      if (this.bear?.alive) return;
      this.bear = new Bear(this, order.distance ?? GAME_CONFIG.bear.enterDistance, speed);
      this.enemies.push(this.bear);
      this.floatText(W / 2, H * 0.3, GAME_CONFIG.bear.name.toUpperCase(), '#ffd27a', 52);
      this.cameras.main.shake(700, 0.012);
    } else if (order.kind === 'foreman') {
      if (this.foreman?.alive) return;
      this.foreman = new Foreman(this, order.distance ?? GAME_CONFIG.foreman.distance);
      this.staffSummoned = 0;
      this.foremanStartAt = this.elapsed;
      this.staffPending = false;
      this.staffQueue = [];
      this.staffBatches = [];
      this.enemies.push(this.foreman);
      this.announceForeman();
    } else {
      // 0.16 · los desvíos visten a sus infectados (mismo comportamiento, otras poses).
      const inf = new Infected(this, order.kind, order.lane, speed, distance, order.elite === true, order.skin ?? this.stage.skins?.[order.kind]);
      inf.pack = order.pack ?? 0;
      this.enemies.push(inf);
      if (order.pack && order.pack !== this.lastPack) {
        // Primer lobo de una manada: aullido.
        this.lastPack = order.pack;
        this.packsSpawned += 1;
        this.sfx.groan(0.2, this.panFor(inf.sprite.x), 1.6);
      }
      if (inf.elite) this.announceColossus(inf);
    }
    this.spawnedTotal += 1;
    this.threatRadio(order);
    this.emitHud(true);
  }

  /** El Encargado se planta tras su cajón al fondo del almacén. */
  private announceForeman(): void {
    this.sfx.bossStomp();
  }

  /** Empleado zombi por un pasillo lateral (el jefe lo pide al agacharse; límite a la vez). */
  /** Tanda de empleados por los accesos laterales: 1, 2 o 3 según el tiempo de combate. */
  private summonStaff(): void {
    const F = GAME_CONFIG.foreman;
    const alive = this.enemies.filter((e) => e.alive && (e.kind === 'worker' || e.kind === 'clerk')).length + this.staffQueue.length;
    const size = staffBatchSize(this.elapsed - this.foremanStartAt, F.batchAtMs);
    const plan = planStaffBatch(this.staffSummoned, size, alive, F.maxStaff, F.staffLane, F.staffInnerLane);
    if (!plan) return;
    this.staffPending = false;
    this.staffSummoned += plan.length;
    this.staffBatches.push(plan.length);
    plan.forEach((p, i) => this.staffQueue.push({ at: this.elapsed + i * F.batchGapMs, kind: p.kind, lane: p.lane }));
  }

  /** Entradas de la tanda, separadas para que se lean las siluetas (tiempo de juego: la pausa las congela). */
  private releaseStaff(): void {
    const F = GAME_CONFIG.foreman;
    const speed = DIFFICULTY_TUNING[this.difficulty].speed;
    let any = false;
    while (this.staffQueue.length && this.staffQueue[0].at <= this.elapsed) {
      const p = this.staffQueue.shift()!;
      this.enemies.push(new Infected(this, p.kind, p.lane, speed, F.staffDistance));
      this.spawnedTotal += 1;
      any = true;
    }
    if (any) this.emitHud(true);
  }

  /** El Encargado cae: sin más lanzamientos ni empleados; la oleada se cierra y sigue el flujo. */
  private onForemanDefeated(): void {
    this.queue = [];
    this.staffQueue = [];
    this.staffPending = false;
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
    for (const e of this.enemies) if (e.alive && (e.kind === 'worker' || e.kind === 'clerk')) e.hit(999, this.elapsed, 0);
    this.director = createDirector();
    this.sfx.bossRoar();
    this.cameras.main.shake(500, 0.01);
    this.events$.emit('wave', { title: 'El Encargado cae', sub: 'Jefe del almacén derrotado' });
    this.events$.emit('subtitle', { text: 'Se acabó el turno. Por detrás del almacén empieza el bosque.', ms: 3200 });
    this.foreman = null;
    this.emitHud(true);
  }

  /** El oso cae: sin más bandadas ni apariciones; la oleada se cierra y se entra al pueblo. */
  private onBearDefeated(): void {
    this.queue = [];
    for (const p of this.projectiles) p.destroy();
    this.projectiles = [];
    for (const e of this.enemies) if (e.alive && e !== this.bear) e.hit(999, this.elapsed, 0);
    this.director = createDirector();
    this.bossDefeated = true;
    this.sfx.bossRoar();
    this.cameras.main.shake(700, 0.014);
    this.events$.emit('wave', { title: 'El Oso cae', sub: 'Jefe del bosque derrotado' });
    this.events$.emit('subtitle', { text: 'Se desploma en el barro. El camino al pueblo queda libre.', ms: 3200 });
    this.bear = null;
    this.emitHud(true);
  }

  /** El Coloso final sale de la niebla: rugido, sacudida y barra de jefe. */
  private announceColossus(inf?: Infected): void {
    this.sfx.bossRoar();
    this.cameras.main.shake(700, 0.012);
    // 0.16 · un jefe con aspecto propio (el sargento del búnker) se presenta con su nombre.
    const own = inf?.skin ? bossName(inf.skin) : null;
    this.floatText(W / 2, H * 0.3, (own ?? GAME_CONFIG.colossus.name).toUpperCase(), '#ffd27a', 52);
    this.events$.emit('subtitle', { text: own ? `${own}: aguanta mucho más que los otros. A la cabeza, y cúbrete cuando cargue.` : 'El Coloso vuelve a por ti. Aguanta mucho más que los otros: a la cabeza, y el hacha cuando prepare el golpe.', ms: 4200 });
  }

  /**
   * Monedas por una baja real (una sola vez por enemigo: onKill solo llega cuando muere
   * por un ataque del jugador). Las secuencias y la limpieza de escena no pasan por aquí.
   */
  private earnCoins(enemy: Enemy): void {
    if (this.phase === 'over' || this.phase === 'moving') return;
    const elite = enemy instanceof Infected && enemy.elite;
    const n = coinsFor(enemy.kind, elite, this.difficulty);
    if (n <= 0) return;
    this.wallet.coins += n;
    this.coinGain = { amount: n, id: (this.coinGain?.id ?? 0) + 1 };
    if (!this.coinHinted) {
      this.coinHinted = true;
      this.time.delayedCall(900, () => this.events$.emit('subtitle', { text: 'Cada baja da monedas. Gástalas en «Armamento», arriba a la derecha (el juego se pausa).', ms: 4200 }));
    }
    this.emitHud(true);
  }

  /** Coloso final vivo (si lo hay). */
  private eliteAlive(): Infected | null {
    for (const e of this.enemies) if (e instanceof Infected && e.elite && e.alive) return e;
    return null;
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
      if (a.active !== 'pistol') switchGun(a, this.elapsed, 'pistol');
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
    if (this.shielded()) return null;
    const cover = this.projectiles.length > 0 || this.enemies.some((e) => e.alive && (
      (e instanceof Infected && e.windingUp) ||
      (e instanceof Infected && e.elite && (e.meleePrep(this.elapsed) ?? 0) > 0.2) ||
      (e instanceof Crow && e.attacking) ||
      (e instanceof Bear && e.threatening)
    ));
    return cover ? 'cover' : null;
  }

  private promptNow(threat: 'cover' | 'move' | null): Prompt {
    if (this.pickup?.active) return 'pickup';
    if (threat === 'move') return 'move';
    if (threat === 'cover' && !this.cover.held) {
      if (this.teachingCover) return 'cover';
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
    const fm = this.foreman?.alive ? this.foreman : null;
    const br = this.bear?.alive ? this.bear : null;
    const elite = fm || br ? null : this.eliteAlive();
    const ammo = (id: GunId) => ({ ...a.guns[id], magazine: magazineOf(a, id) });
    const det = this.detour;
    const rexLeft = cooldownLeft(this.rex, now);
    const hud: HudState = {
      stageId: this.stage.id,
      stageTitle: this.finale ? 'Umbral del almacén' : this.stage.title,
      stageIndex: det ? det.step : stageIndex(this.stage.id),
      stageCount: det ? det.def.stages.length : STAGES.length,
      hp: Math.ceil(this.player.hp),
      maxHp: GAME_CONFIG.player.maxHp,
      wave: Math.max(1, this.waveIdx + 1),
      totalWaves: this.stage.waves.length,
      globalWave: isRouteStage(this.stage.id) ? globalWave(this.stage.id, Math.max(0, this.waveIdx)) : Math.max(1, this.waveIdx + 1),
      globalWaves: isRouteStage(this.stage.id) ? TOTAL_WAVES : this.stage.waves.length,
      cinematic: this.seq?.active ?? false,
      bonus: this.phase === 'bonus',
      finale: this.finale,
      score: this.score,
      kills: this.kills,
      alive: this.aliveCount(),
      weapon: a.active,
      weapons: unlockedGuns(a),
      nextWeapon: nextGun(a),
      ammo: { pistol: ammo('pistol'), shotgun: ammo('shotgun'), rifle: ammo('rifle'), mg: ammo('mg') },
      capacity: a.upgrades.capacity,
      explosive: a.upgrades.explosive,
      reloading: a.reload ? { gun: a.reload.gun, ms: reloadMsOf(a, a.reload.gun), id: this.reloadId } : null,
      canReload: canReload(a),
      lowAmmo: lowAmmo(a),
      melee: a.melee,
      hasAxe: a.hasAxe,
      meleeReady: canMelee(a, now),
      meleeInRange: this.enemies.some((e) => e.inKnifeRange),
      meleeThreat: this.enemies.some((e) => e.inKnifeRange && (e.meleePrep(now) !== null || (e instanceof Bear && e.threatening))),
      covered: this.cover.held,
      threat,
      prompt: this.promptNow(threat),
      lane: this.lane,
      lanes: this.stage.lanes,
      coverName: this.insideView ? 'Puertas traseras' : this.coverBroken ? `${this.stage.coverName} · destruida` : this.stage.coverName,
      boss: fm
          ? { name: GAME_CONFIG.foreman.name, hp: Math.ceil(fm.hp), max: fm.maxHp, state: fm.phase, enraged: fm.enraged }
        : br
          ? { name: GAME_CONFIG.bear.name, hp: Math.ceil(br.hp), max: br.maxHp, state: br.phase, enraged: br.enraged }
        : elite
          ? { name: elite.skin ? bossName(elite.skin) : GAME_CONFIG.colossus.name, hp: Math.ceil(elite.hp), max: elite.maxHp, state: now < elite.stunUntil ? 'stunned' : elite.state, enraged: elite.hp < elite.maxHp / 3 }
          : null,
      exitReady: this.exitReady && this.phase !== 'over',
      balloon: rb ? { reward: rb.reward, secondsLeft: Math.ceil((GAME_CONFIG.balloon.fallMs - rb.age) / 1000) } : null,
      coins: this.wallet.coins,
      coinGain: this.coinGain,
      difficulty: this.difficulty,
      ammoType: a.ammoType,
      special: { ...a.special },
      grenades: a.grenades,
      grenadeArmed: this.grenadeArmed,
      shopReady: this.shopReady && this.phase !== 'over',
      rex: {
        state: this.rex.state,
        ready: rexReady(this.rex, now) && this.rexCanAct(),
        // Redondeo a décimas de segundo: el HUD no se reemite en cada fotograma por esto.
        cooldownLeft: Math.ceil(rexLeft / 100) * 100,
        cooldownTotal: rexCooldownMs(rexUpgradesOf(this.wallet)),
        auto: this.rexAuto,
        hasTarget: this.rexCanAct() && pickTargets(this.rexCandidates(), 1).length > 0,
        upgrades: rexUpgradesOf(this.wallet),
      },
      backdrop: this.bgUrl(),
      detour: det
        ? {
            id: det.def.id,
            title: det.def.title,
            step: det.step + 1,
            steps: det.def.stages.length,
            objective: this.objectives.length || this.escort.length ? this.objectiveText() : null,
          }
        : null,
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
    this.projectiles = [];
    this.director = createDirector();
  }

  debugSpawn(kind: InfectedKind, distance: number, lane = 0, elite = false): void {
    this.spawn({ kind, lane, delayMs: 0, distance, ...(elite ? { elite: true } : {}) });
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

  /** Solo pruebas: reproduce una secuencia (T01–T04) como si se hubiera despejado su punto. */
  debugSequence(id: SequenceId): void {
    if (this.phase === 'idle' || this.phase === 'over' || this.seq.active) return;
    const def = SEQUENCES[id];
    if (this.stage.id !== def.from) this.applyStage(getStage(def.from));
    this.debugClearWave();
    this.waveIdx = this.stage.waves.length - 1;
    this.playSequence(def);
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

  /** Solo pruebas: fija el saldo. */
  debugCoins(n: number): void {
    this.wallet.coins = n;
    this.emitHud(true);
  }

  /** Solo pruebas: vida del jefe. */
  debugBossHp(hp: number): void {
    if (this.foreman?.alive) this.foreman.hp = hp;
    if (this.bear?.alive) this.bear.hp = hp;
    const el = this.eliteAlive();
    if (el && !this.foreman?.alive && !this.bear?.alive) el.hp = hp;
    this.emitHud(true);
  }

  /** Solo pruebas: abate a todos los vivos salvo jefes (Coloso, Encargado, oso). */
  debugKillOthers(): void {
    for (const e of this.enemies) {
      if (!e.alive || e === this.bear || e === this.foreman || (e instanceof Infected && e.elite)) continue;
      e.hit(999, this.elapsed, 0);
    }
  }

  /** Solo pruebas: adelanta la siguiente aparición de la cola. */
  debugSpawnNow(): void {
    this.nextSpawnAt = this.elapsed;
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
      guns: { pistol: { ...a.guns.pistol }, shotgun: { ...a.guns.shotgun }, rifle: { ...a.guns.rifle }, mg: { ...a.guns.mg } },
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
      blocked: this.blocked,
      dodged: this.dodged,
      windups: this.windups,
      throws: this.throws,
      explosions: this.explosions,
      introAudio: this.sfx.introActive,
      killsByKind: { ...this.killsByKind },
      balloon: this.balloon ? { ...this.balloon.position, reward: this.balloon.reward } : null,
      rewardsClaimed: [...this.rewards.claimed],
      bossDefeated: this.bossDefeated,
      /** 0.11 · bosque: disparos del cazador (y sus fallos), zarpazos del oso, bandadas y manadas. */
      forest: {
        hunterShots: this.hunterShots,
        hunterMisses: this.hunterMisses,
        hunterHits: this.hunterHits,
        flocks: this.flocks,
        bearSwipesLanded: this.bearSwipesLanded,
        bearSwipesBlocked: this.bearSwipesBlocked,
        packs: this.packsSpawned,
        bear: this.bear ? { hp: this.bear.hp, max: this.bear.maxHp, phase: this.bear.phase, distance: this.bear.distance, retreats: this.bear.retreats, swipes: this.bear.swipes } : null,
      },
      shopTier: this.shopTier,
      colossusRages: this.colossusRages,
      bonus: { active: this.phase === 'bonus', log: [...this.bonusLog], coins: this.wallet.coins },
      queueElite: this.queue.some((s) => !!s.elite),
      barrierHits: this.barrierHits,
      coverBroken: this.coverBroken,
      shielded: this.shielded(),
      staff: { batches: [...this.staffBatches], pending: this.staffPending, queued: this.staffQueue.length, activeMs: this.foreman?.alive ? this.elapsed - this.foremanStartAt : 0 },
      elite: (() => {
        const el = this.eliteAlive();
        return el ? { hp: el.hp, max: el.maxHp, state: el.state, distance: el.distance, stunned: this.elapsed < el.stunUntil, blocks: el.blocks, prep: el.meleePrep(this.elapsed), headX: el.target().head.x + el.target().head.w / 2 } : null;
      })(),
      pickup: this.pickup?.active ? this.pickup.position : null,
      rifleCollected: this.rifleCollected,
      exitReady: this.exitReady,
      checkpoint: this.checkpoint ? { stage: this.checkpoint.stage, wave: this.checkpoint.wave, label: this.checkpoint.label } : null,
      /** 0.8: no hay arma en pantalla ni mirilla (las pruebas lo comprueban). */
      weaponView: null,
      crosshair: false,
      globalWave: isRouteStage(this.stage.id) ? globalWave(this.stage.id, Math.max(0, this.waveIdx)) : this.waveIdx + 1,
      totalGlobalWaves: TOTAL_WAVES,
      cinematic: this.seq.active ? { id: this.seq.id, shot: this.seq.shot, age: this.seq.age } : null,
      sequenceLog: [...this.seq.log],
      finale: this.finale,
      occluder: this.occ.visible ? { key: this.occ.texture.key, depth: this.occ.depth, x: this.occ.x, y: this.occ.y } : null,
      bg: this.bg.texture.key,
      director: { holder: this.director.holder },
      bossWave: BOSS_WAVE,
      coins: this.wallet.coins,
      wallet: copyWallet(this.wallet),
      difficulty: this.difficulty,
      ammoType: a.ammoType,
      special: { ...a.special },
      grenades: a.grenades,
      grenadeArmed: this.grenadeArmed,
      grenadeThrows: this.grenadeThrows,
      grenadeKills: this.grenadeKills,
      specialShots: { ...this.specialShots },
      pierces: this.pierces,
      mods: { ...a.mods },
      equipped: [...a.equipped],
      shopOpen: this.shopOpen,
      shopReady: this.shopReady,
      testShop: this.testShop,
      reloadMs: reloadMsOf(a, a.active),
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
        alpha: e.sprite.alpha,
        windingUp: e.windingUp,
        windup: e instanceof Infected ? e.windup : null,
        prep: e.meleePrep(now),
        inKnife: e.inKnifeRange,
        threatening: e instanceof Bear ? e.threatening : false,
        phase: e instanceof Foreman || e instanceof Bear ? e.phase : null,
        distance: e.distance,
        lane: e.lane,
        pack: e instanceof Infected ? e.pack : 0,
        rage: e instanceof Infected && e.kind === 'brute' ? e.rage : null,
        missPlan: e instanceof Infected && e.missPlan ? { ...e.missPlan } : null,
        bear: e instanceof Bear ? { swipes: e.swipes, landed: e.landed, blocks: e.blocks, retreats: e.retreats, maxHp: e.maxHp } : null,
        exposed: e instanceof Foreman ? e.exposed : null,
        hidden: this.hiddenByCover(e.target(), e.distance),
      }));
  }

  projectilesInfo() {
    return {
      projectiles: this.projectiles.map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, r: p.radius, progress: p.progress, miss: p.miss })),
    };
  }
}
