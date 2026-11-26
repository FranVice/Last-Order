/**
 * Puente tipado entre la interfaz web (React) y el juego (Phaser).
 * El juego emite estado; la interfaz envía órdenes a través del controlador.
 */

export interface HudState {
  hp: number;
  maxHp: number;
  wave: number;
  score: number;
  kills: number;
  /** Infectados vivos en la carretera. */
  alive: number;
  /** Balas en el cargador y capacidad. */
  ammo: number;
  magazine: number;
  /** A cubierto tras la barrera. */
  covered: boolean;
  /** Recargando (a cubierto con el cargador incompleto). */
  reloading: boolean;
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
}

export interface RunSummary {
  score: number;
  wave: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  /** Posición más avanzada alcanzada (1 = la primera). */
  reached: number;
  /** Objetos detenidos con la barrera o derribados en el aire. */
  blocked: number;
  best: number;
  newBest: boolean;
}

export interface GameEvents {
  /** Recursos cargados: se puede empezar. */
  ready: void;
  loadProgress: number;
  hud: HudState;
  /** Comienza una oleada (aviso en pantalla). */
  wave: { wave: number };
  /** El jugador recibe un golpe. */
  hurt: { damage: number; hp: number };
  gameOver: RunSummary;
  /** Subtítulo narrativo breve (opcional, no bloquea). */
  subtitle: { text: string; ms: number } | null;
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
  /** Empieza una partida (debe llamarse desde un gesto para desbloquear el audio). */
  start(): void;
  /** Reinicia de inmediato tras el fin de partida. */
  restart(): void;
  setPaused(paused: boolean): void;
  /** Avanza a la siguiente cobertura si está disponible. */
  advance(): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}
