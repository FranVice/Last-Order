/**
 * 0.14 · Radio de la Comandante Vega: cola de mensajes con prioridad, cadencia y
 * deduplicación. Sin motor y por tiempo del juego (la pausa congela la radio).
 *
 * - Un mensaje con la misma clave no se repite antes de `dedupeMs` (ni si ya espera en cola).
 * - Sale primero el de más prioridad; entre iguales, el más antiguo.
 * - Entre dos mensajes hay una pausa (`gapMs`); los críticos solo esperan `criticalGapMs`
 *   y pueden cortar uno de baja prioridad que esté sonando.
 * - Lo que espera demasiado caduca (un aviso de amenaza que llega tarde confunde); los
 *   mensajes de misión (`sticky`) no caducan. La cola tiene tope y descarta lo menos urgente.
 * - Nunca detiene el combate: solo decide qué se muestra y cuándo.
 */
import { GAME_CONFIG } from '../config.ts';

/** Retratos de Vega. */
export type VegaMood = 'neutral' | 'info' | 'alert' | 'worried' | 'decided';
export const VEGA_MOODS: readonly VegaMood[] = ['neutral', 'info', 'alert', 'worried', 'decided'];

export type RadioPriority = 0 | 1 | 2 | 3;
export const PRIORITY = { low: 0, normal: 1, high: 2, critical: 3 } as const;

/** Tipo de mensaje (icono y color del panel). */
export type RadioKind = 'info' | 'alert' | 'ammo' | 'zone' | 'sos' | 'lore' | 'mission';

export interface RadioMessage {
  /** Clave de deduplicación (p. ej. «threat:brute»). */
  key: string;
  text: string;
  mood: VegaMood;
  priority: RadioPriority;
  kind: RadioKind;
  /** No caduca en la cola (misión, decisión). */
  sticky?: boolean;
  /** Identificador de la voz grabada (futuro): /assets/voz/vega/<voice>.mp3. */
  voice?: string;
  /** Duración forzada en pantalla (ms). */
  ms?: number;
}

export interface OnAir extends RadioMessage {
  id: number;
  until: number;
}

export interface Radio {
  queue: (RadioMessage & { at: number })[];
  current: OnAir | null;
  /** Última vez que se aceptó cada clave. */
  said: Record<string, number>;
  /** Fin del último mensaje (para la cadencia). */
  lastEnd: number;
  seq: number;
}

type RadioCfg = typeof GAME_CONFIG.radio;
const CFG: RadioCfg = GAME_CONFIG.radio;

export function createRadio(): Radio {
  return { queue: [], current: null, said: {}, lastEnd: -Infinity, seq: 0 };
}

export function durationFor(text: string, cfg: RadioCfg = CFG): number {
  return Math.min(cfg.maxMs, cfg.baseMs + text.length * cfg.perCharMs);
}

/** Encola un mensaje. Devuelve false si se descarta por repetido. */
export function pushRadio(radio: Radio, msg: RadioMessage, now: number, cfg: RadioCfg = CFG): boolean {
  const last = radio.said[msg.key];
  if (last !== undefined && now - last < cfg.dedupeMs) return false;
  if (radio.current?.key === msg.key || radio.queue.some((q) => q.key === msg.key)) return false;
  radio.said[msg.key] = now;
  radio.queue.push({ ...msg, at: now });
  radio.queue.sort((a, b) => b.priority - a.priority || a.at - b.at);
  while (radio.queue.length > cfg.maxQueue) {
    // Se descarta lo menos urgente (y, entre iguales, lo más reciente): nunca un mensaje de misión.
    let drop = -1;
    for (let i = radio.queue.length - 1; i >= 0; i--) {
      if (!radio.queue[i].sticky) {
        drop = i;
        break;
      }
    }
    if (drop < 0) break;
    radio.queue.splice(drop, 1);
  }
  return true;
}

export interface RadioStep {
  /** Cambió lo que se muestra (empieza, termina o se corta un mensaje). */
  changed: boolean;
  /** Mensaje que empieza ahora (para el sonido de transmisión). */
  started?: OnAir;
}

/** Avanza la radio: termina el mensaje en curso, descarta lo caducado y saca el siguiente. */
export function stepRadio(radio: Radio, now: number, cfg: RadioCfg = CFG): RadioStep {
  const step: RadioStep = { changed: false };
  if (radio.current && now >= radio.current.until) {
    radio.current = null;
    radio.lastEnd = now;
    step.changed = true;
  }
  radio.queue = radio.queue.filter((q) => q.sticky || now - q.at <= cfg.staleMs);
  const head = radio.queue[0];
  if (!head) return step;
  // Un crítico corta lo que suene de prioridad baja o normal.
  if (radio.current && head.priority === PRIORITY.critical && radio.current.priority <= PRIORITY.normal) {
    radio.current = null;
    radio.lastEnd = now - cfg.gapMs;
  }
  if (radio.current) return step;
  const gap = head.priority === PRIORITY.critical ? cfg.criticalGapMs : cfg.gapMs;
  if (now < radio.lastEnd + gap) return step;
  radio.queue.shift();
  radio.seq += 1;
  const { at: _at, ...msg } = head;
  void _at;
  radio.current = { ...msg, id: radio.seq, until: now + (msg.ms ?? durationFor(msg.text, cfg)) };
  step.changed = true;
  step.started = radio.current;
  return step;
}

/** Corta lo que suena y vacía la cola (cambio de escena brusco, fin de partida). Conserva la deduplicación. */
export function silence(radio: Radio, now: number, keepSticky = false): void {
  radio.current = null;
  radio.queue = keepSticky ? radio.queue.filter((q) => q.sticky) : [];
  radio.lastEnd = now;
}
