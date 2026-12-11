/**
 * Puente tipado entre la interfaz web (React) y el juego (Phaser).
 * El juego emite estado; la interfaz envía órdenes a través del controlador.
 */

import type { AmmoType, GunId, MeleeId, RifleMod, SpecialAmmo } from './systems/weapons';
import type { Difficulty, ItemId, Wallet } from './systems/economy';
import type { RewardId, StageId } from './mission';
import type { RexStateName, RexUpgrades } from './systems/rex';
import type { OnAir, VegaMood } from './systems/radio';
import type { MissionId } from './data/misiones/misiones';
export type { RexStateName, RexUpgrades } from './systems/rex';
export type { OnAir, VegaMood, RadioKind } from './systems/radio';
export type { MissionId } from './data/misiones/misiones';
export type { AmmoType, GunId, MeleeId, RifleMod, SpecialAmmo } from './systems/weapons';
export type { Difficulty, ItemId } from './systems/economy';

export type Prompt = 'cover' | 'reload' | 'move' | 'pickup' | null;

export interface HudState {
  stageId: StageId;
  stageTitle: string;
  stageIndex: number;
  stageCount: number;
  hp: number;
  maxHp: number;
  /** Oleada dentro de la escena (1..total). */
  wave: number;
  totalWaves: number;
  /** Oleada de la fase (1..13 en la Fase 1) y total de la fase. */
  globalWave: number;
  globalWaves: number;
  /** Secuencia cinematográfica en curso (se puede saltar tocando). */
  cinematic: boolean;
  /** 0.13 · puesto de feria (Bonus Track) en pantalla: el HUD de combate se oculta. */
  bonus: boolean;
  /** Fin de fase: umbral del almacén. */
  finale: boolean;
  score: number;
  kills: number;
  /** Infectados vivos. */
  alive: number;
  /** Arma activa, armas disponibles y munición de cada arma (cargador / reserva / capacidad). */
  weapon: GunId;
  weapons: GunId[];
  nextWeapon: GunId;
  ammo: Record<GunId, { mag: number; reserve: number; magazine: number }>;
  /** Mejoras de la pistola. */
  capacity: boolean;
  explosive: boolean;
  /** Recarga en curso: arma y duración total (para la animación). */
  reloading: { gun: GunId; ms: number; id: number } | null;
  /** Se puede iniciar una recarga del arma activa. */
  canReload: boolean;
  /** Cargador bajo o vacío con reserva. */
  lowAmmo: boolean;
  /** Arma cuerpo a cuerpo equipada y si se tiene el hacha. */
  melee: MeleeId;
  hasAxe: boolean;
  meleeReady: boolean;
  /** Hay un infectado al alcance del cuerpo a cuerpo. */
  meleeInRange: boolean;
  /** Un infectado al alcance está preparando una embestida (córtala). */
  meleeThreat: boolean;
  /** A cubierto. */
  covered: boolean;
  /** Ataque anunciado en curso: cubrirse o cambiar de posición. */
  threat: 'cover' | 'move' | null;
  /** Aviso táctil principal (uno cada vez). */
  prompt: Prompt;
  /** Cobertura lateral actual y número de coberturas. */
  lane: number;
  lanes: number;
  coverName: string;
  /** Jefe en pantalla. */
  boss: { name: string; hp: number; max: number; state: string; enraged: boolean } | null;
  /** Tras recoger el fusil: se puede salir de la misión. */
  exitReady: boolean;
  /** Globo en pantalla y segundos antes de que toque el suelo. */
  balloon: { reward: RewardId; secondsLeft: number } | null;
  /** 0.9 · monedas, dificultad y Armamento. */
  coins: number;
  /** Última ganancia de monedas (para el aviso corto junto al saldo). */
  coinGain: { amount: number; id: number } | null;
  difficulty: Difficulty;
  /** Munición del fusil seleccionada y balas especiales que quedan. */
  ammoType: AmmoType;
  special: Record<SpecialAmmo, number>;
  grenades: number;
  /** Granada preparada: el siguiente toque en el escenario elige dónde cae. */
  grenadeArmed: boolean;
  /** Se puede abrir Armamento ahora (no en secuencias ni al terminar). */
  shopReady: boolean;
  /** 0.14 · Rex: estado, recuperación (ms que faltan y total) y ataque automático. */
  rex: RexHud;
  /** 0.14 · desvío de una misión opcional en curso (o null en la ruta). */
  detour: DetourHud | null;
  /** 0.14 · fondo en pantalla (URL): los márgenes de PC y tablet lo muestran desenfocado. */
  backdrop: string;
}

export interface RexHud {
  state: RexStateName;
  /** Listo para una orden ahora mismo. */
  ready: boolean;
  /** Recuperación que falta (ms) y su duración total. */
  cooldownLeft: number;
  cooldownTotal: number;
  auto: boolean;
  /** Hay a quién mandarle (algún enemigo al alcance). */
  hasTarget: boolean;
  upgrades: RexUpgrades;
}

export interface DetourHud {
  id: MissionId;
  title: string;
  /** Escena del desvío (1..total). */
  step: number;
  steps: number;
  /** Objetivo pendiente de la escena («Evacua a los supervivientes 1/2») o null mientras se combate. */
  objective: string | null;
}

/** 0.14 · Oferta de misión opcional (Vega espera respuesta; el combate está parado). */
export interface MissionOffer {
  id: MissionId;
  title: string;
  text: string;
  mood: VegaMood;
  thumb: string;
  /** 0.15 · texto del botón de aceptar («Investigar»). */
  accept: string;
  /** Tiempo para decidir (ms); sin respuesta, se sigue la ruta. */
  ms: number;
  /** Para reiniciar la cuenta atrás en la interfaz. */
  key: number;
}

/** Estado de Armamento que necesita el panel (solo mientras está abierto). */
export interface ShopState {
  wallet: Wallet;
  tier: number;
  testMode: boolean;
  owned: {
    rifle: boolean;
    mg: boolean;
    mods: Record<RifleMod, boolean>;
    equipped: RifleMod[];
    special: Record<SpecialAmmo, number>;
    ammoType: AmmoType;
    grenades: number;
    /** 0.13.1 · reserva de cada arma (para comprar munición). */
    guns: Record<GunId, { unlocked: boolean; reserve: number; max: number }>;
  };
}

export type ShopResult = { ok: true; id: ItemId | 'sell' | 'ammo'; text: string } | { ok: false; id: ItemId | 'sell' | 'ammo'; text: string };

export interface RunSummary {
  missionTitle: string;
  completeText: string;
  outcome: 'dead' | 'complete';
  stageTitle: string;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  meleeKills: number;
  /** Ataques detenidos con la cobertura (o derribados en el aire) y esquivados. */
  blocked: number;
  dodged: number;
  best: number;
  newBest: boolean;
  /** Punto de control desde el que se puede reintentar (nombre) o null. */
  checkpoint: string | null;
  rifleUnlocked: boolean;
  bossDefeated: boolean;
  /** 0.14 · misiones opcionales completadas en total, intervenciones de Rex en la partida e información descubierta. */
  missionsDone: number;
  rexInterventions: number;
  lore: string[];
}

/** Fotograma de la introducción que se está mostrando. */
export interface IntroFrame {
  index: number;
  total: number;
  /** Subtítulo (texto de interfaz) y quién habla, si procede. */
  caption: string;
  speaker?: string;
}

export interface GameEvents {
  /** Recursos cargados: se puede empezar. */
  ready: void;
  loadProgress: number;
  hud: HudState;
  /** Aviso grande de oleada / encuentro. */
  wave: { title: string; sub: string };
  /** Tarjeta de transición al entrar en una escena. */
  stage: { title: string; text: string; index: number; total: number };
  /** Desbloqueo destacado (arma nueva, mejora). */
  unlock: { title: string; text: string };
  /** El jugador recibe un golpe (y de quién). */
  hurt: { damage: number; hp: number; source: string };
  gameOver: RunSummary;
  /** Subtítulo narrativo breve (opcional, no bloquea). */
  subtitle: { text: string; ms: number } | null;
  /** Introducción: fotograma actual y final. */
  intro: IntroFrame;
  introEnd: void;
  /** Armamento: estado del panel y resultado de una compra. */
  shop: ShopState;
  shopResult: ShopResult;
  /** 0.14 · transmisión de Vega en curso (o null al terminar). */
  radio: OnAir | null;
  /** 0.14 · oferta de misión opcional (o null al responder). */
  missionOffer: MissionOffer | null;
}

type Handler<T> = (payload: T) => void;

export class Emitter<E extends object> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(event: K, fn: Handler<E[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  emit<K extends keyof E>(event: K, ...payload: E[K] extends void ? [] : [E[K]]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const fn of [...set]) (fn as Handler<E[K] | undefined>)(payload[0]);
  }

  listenerCount(): number {
    let n = 0;
    for (const s of this.handlers.values()) n += s.size;
    return n;
  }

  clear(): void {
    this.handlers.clear();
  }
}

export interface GameController {
  events: Emitter<GameEvents>;
  /**
   * Empieza la misión desde el menú (debe llamarse desde un gesto para el audio).
   * Con `intro`, primero se reproduce la introducción; al terminarla o saltarla
   * se carga la misión una sola vez. Con `continue`, se reanuda desde el punto de control.
   */
  startMission(opts: { intro: boolean; continue?: boolean; difficulty?: Difficulty }): void;
  /** Salta la introducción en curso. */
  skipIntro(): void;
  /** Reinicia: desde el punto de control si existe (`fromCheckpoint`), o desde el principio. */
  restart(fromCheckpoint?: boolean): void;
  /** Vuelve al menú principal (partida detenida y limpia). */
  toMenu(): void;
  setPaused(paused: boolean): void;
  melee(): void;
  swapMelee(): void;
  reload(): void;
  /** Botón «Cubrirse»: a cubierto mientras está pulsado; al soltar, asoma. */
  coverButton(down: boolean): void;
  switchWeapon(): void;
  /** Cambia de cobertura lateral (−1 izquierda, 1 derecha). */
  shiftLane(dir: -1 | 1): void;
  /** Sale de la misión al terminar la fase (resumen final). */
  exitMission(): void;
  /** Salta la secuencia cinematográfica en curso (sin perder sus efectos). */
  skipCinematic(): void;
  setMuted(muted: boolean): void;
  /** Armamento: abre (pausa el juego) o cierra (lo reanuda sin disparar). */
  setShopOpen(open: boolean): void;
  /** Compra (el `nonce` evita la doble compra por doble toque). */
  buy(id: ItemId, nonce: number): void;
  /** 0.13 · vende `n` balas especiales de la reserva (el `nonce` evita la doble venta). */
  sell(kind: SpecialAmmo, n: number, nonce: number): void;
  /** Equipa o quita una mejora del fusil. */
  equipMod(mod: RifleMod, on: boolean): void;
  /** Selecciona la munición del fusil (o la siguiente si no se indica). */
  selectAmmo(kind?: AmmoType): void;
  /** 0.13.1 · compra de munición normal por lotes (atómica, `nonce` contra doble toque). */
  buyAmmo(id: GunId, n: number, nonce: number): void;
  /** Botón de granada: prepara (el siguiente toque elige la zona) o cancela sin gastar. */
  grenade(): void;
  /** 0.14 · orden a Rex (botón de huella, tecla H). */
  rexCommand(): void;
  /** 0.14 · ataque automático de Rex (Opciones). */
  setRexAuto(on: boolean): void;
  /** 0.14 · sonidos de radio (los subtítulos se ven siempre). */
  setRadioSound(on: boolean): void;
  /** 0.14 · respuesta a la oferta de misión: aceptar o seguir la ruta. */
  answerMission(accept: boolean): void;
  /** 0.15 · Pausa › «Abandonar misión»: falla el desvío y vuelve a la ruta (sin perder nada). */
  abandonMission(): void;
  destroy(): void;
}
