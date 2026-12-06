import type { Target } from '../systems/combat';
/** Contexto que la escena pasa a cada enemigo en cada paso de simulación. */
export interface EnemyCtx {
  now: number;
  /** Puede aplicarse ya un golpe cuerpo a cuerpo (separación entre golpes y sin otro fotograma en curso). */
  canStrike: boolean;
  /** El jugador está protegido por la cobertura. */
  covered: boolean;
  /** Cobertura lateral actual del jugador (índice). */
  lane: number;
  /** Número de coberturas de la escena. */
  lanes: number;
  /** Pide el turno de ataque anunciado. */
  turn(id: number): boolean;
  /** Devuelve el turno (con una pausa opcional antes del siguiente aviso). */
  done(id: number, gapMs?: number): void;
  /** El cuerpo queda tapado por el objeto de cobertura (no se puede abatir desde aquí). */
  hidden?(target: Target, distance: number): boolean;
}

/** Lo que pide un enemigo a la escena en un paso de simulación. */
export interface EnemyStep {
  /** Golpe cuerpo a cuerpo al jugador (se aplica una sola vez por ataque). */
  damage: number;
  /** Empieza a preparar una embestida (aviso visible). */
  prep?: boolean;
  /** Empieza a preparar un ataque a distancia o un salto (aviso). */
  windup?: 'rock' | 'spit' | 'lob' | 'shot' | 'leap' | 'charge';
  /** Suelta un objeto desde esta posición. */
  release?: { x: number; y: number; distance: number; lane: number; kind: 'rock' | 'spit' | 'lob' | 'shot'; miss?: boolean };
  /** El ataque se estrelló contra la cobertura. */
  blocked?: boolean;
  /** Empieza el salto / la carrera (sonido). */
  launch?: boolean;
  /** Coloso: ruge y se enfurece (aviso de que va a acelerar). */
  rage?: boolean;
}
