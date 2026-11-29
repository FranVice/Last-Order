/**
 * Puente tipado entre la interfaz web (React) y el juego (Phaser).
 * El juego emite estado; la interfaz envía órdenes a través del controlador.
 */

import type { GunId } from './systems/weapons';
export type { GunId } from './systems/weapons';

export interface HudState {
  missionId: 'm1' | 'm2';
  nextWeapon: GunId;
  hp: number;
  maxHp: number;
  wave: number;
  totalWaves: number;
  score: number;
  kills: number;
  /** Infectados vivos en la carretera. */
  alive: number;
  /** Arma activa y munición de cada arma (cargador / reserva). */
  weapon: GunId;
  ammo: Record<GunId, { mag: number; reserve: number; magazine: number }>;
  /** Recarga en curso: arma y duración total (para la animación). */
  reloading: { gun: GunId; ms: number; id: number } | null;
  /** Se puede iniciar una recarga del arma activa. */
  canReload: boolean;
  /** El cuchillo está listo (no en recuperación). */
  knifeReady: boolean;
  /** Hay un infectado dentro del alcance del cuchillo. */
  knifeInRange: boolean;
  /** Un infectado está preparando una embestida. */
  meleeThreat: boolean;
  /** A cubierto tras la barrera. */
  covered: boolean;
  /** Hay un objeto a punto de salir o en el aire y no estás protegido. */
  threat: boolean;
  /** Aún no se ha usado la cobertura en esta partida. */
  coverHint: boolean;
  /** Se puede avanzar a la siguiente cobertura ahora. */
  canAdvance: boolean;
  /** Desplazándose entre coberturas. */
  moving: boolean;
  /** Posición actual (0 = la primera) y su nombre. */
  position: number;
  positionName: string;
  /** Multiplicador de puntos de la posición. */
  multiplier: number;
  smgUnlocked: boolean;
  /** Nivel de potencia (0 = sin mejora) y máximo. */
  powerLevel: number;
  maxPower: number;
  /** Patio: próximo umbral de puntos para un globo (null si no quedan o fuera del patio). */
  nextReward: number | null;
  /** Patio: globo en pantalla y segundos antes de que toque el suelo. */
  balloon: { reward: 'smg' | 'damage' | 'ammo'; secondsLeft: number } | null;
}

export interface RunSummary {
  missionId: 'm1' | 'm2';
  missionTitle: string;
  completeText: string;
  outcome: 'dead' | 'complete';
  score: number;
  wave: number;
  totalWaves: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  knifeKills: number;
  /** Posición más avanzada alcanzada (1 = la primera). */
  reached: number;
  /** Objetos detenidos con la barrera o derribados en el aire. */
  blocked: number;
  best: number;
  newBest: boolean;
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
  /** Comienza una oleada (aviso en pantalla). */
  wave: { wave: number; total: number };
  /** El jugador recibe un golpe. */
  hurt: { damage: number; hp: number };
  gameOver: RunSummary;
  /** Subtítulo narrativo breve (opcional, no bloquea). */
  subtitle: { text: string; ms: number } | null;
  /** Introducción: fotograma actual y final. */
  intro: IntroFrame;
  introEnd: void;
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
   * se carga la misión una sola vez.
   */
  startMission(opts: { intro: boolean }): void;
  /** Salta la introducción en curso. */
  skipIntro(): void;
  /** Reinicia la misión de inmediato (sin introducción). */
  restart(): void;
  /** Vuelve al menú principal (partida detenida y limpia). */
  toMenu(): void;
  setPaused(paused: boolean): void;
  /** Avanza a la siguiente cobertura si está disponible. */
  advance(): void;
  knife(): void;
  reload(): void;
  toggleCover(): void;
  enterPatio(): void;
  switchWeapon(): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}
