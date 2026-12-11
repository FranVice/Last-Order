/**
 * 0.14 · Estado de las misiones narrativas opcionales (sin motor; lo prueban los tests).
 *
 *   (sin ver) → offered → accepted → active → completed
 *                  │                    └──→ failed   (muerte o partida interrumpida en el desvío)
 *                  └──→ declined                     (rechazo o sin respuesta)
 *
 * - `completed` es para siempre: no se vuelve a ofrecer y su recompensa se cobra una sola
 *   vez (`rewarded`, en la misma escritura que el punto de control de vuelta).
 * - El resto vale para la partida en curso (`run`): en una partida nueva se vuelve a ofrecer.
 *   Ni rechazar ni fracasar bloquean la campaña: la ruta sigue en el mismo punto.
 * - Guardados antiguos (sin `missions`) empiezan sin ninguna vista.
 */
import { MISSION_IDS, type MissionId } from '../data/misiones/misiones.ts';

export type MissionStatus = 'offered' | 'accepted' | 'active' | 'completed' | 'failed' | 'declined';
export const MISSION_STATUSES: readonly MissionStatus[] = ['offered', 'accepted', 'active', 'completed', 'failed', 'declined'];

export interface MissionRecord {
  status: MissionStatus;
  /** Partida en la que se decidió (para lo que no es `completed`). */
  run: string;
  /** Recompensa ya cobrada (nunca se vuelve a cobrar). */
  rewarded: boolean;
  /** Escena del desvío en curso (índice) mientras está activa. */
  step?: number;
}

export type MissionLog = Partial<Record<MissionId, MissionRecord>>;

/** Diario: entradas de información sobre la infección desbloqueadas (para siempre). */
export type LoreLog = MissionId[];

export function restoreMissions(raw: unknown): MissionLog {
  const out: MissionLog = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of MISSION_IDS) {
    const r = (raw as Record<string, unknown>)[id] as Partial<MissionRecord> | undefined;
    if (!r || typeof r !== 'object' || !MISSION_STATUSES.includes(r.status as MissionStatus)) continue;
    const rec: MissionRecord = { status: r.status as MissionStatus, run: typeof r.run === 'string' ? r.run : '', rewarded: !!r.rewarded };
    // Una recompensa cobrada implica misión completada (coherencia ante un guardado a medias).
    if (rec.rewarded) rec.status = 'completed';
    if (Number.isInteger(r.step) && (r.step as number) >= 0) rec.step = r.step;
    out[id] = rec;
  }
  return out;
}

export function restoreLore(raw: unknown): LoreLog {
  if (!Array.isArray(raw)) return [];
  return MISSION_IDS.filter((id) => raw.includes(id));
}

/** ¿Se puede ofrecer en esta partida? */
export function canOffer(log: MissionLog, id: MissionId, run: string): boolean {
  const r = log[id];
  if (!r) return true;
  if (r.status === 'completed' || r.rewarded) return false;
  return r.run !== run;
}

/** Transiciones válidas (cualquier otra se ignora y devuelve false). */
const NEXT: Record<MissionStatus, MissionStatus[]> = {
  offered: ['accepted', 'declined'],
  accepted: ['active', 'failed'],
  active: ['completed', 'failed'],
  completed: [],
  failed: [],
  declined: [],
};

export function transition(log: MissionLog, id: MissionId, to: MissionStatus, run: string): boolean {
  const r = log[id];
  if (to === 'offered') {
    if (!canOffer(log, id, run)) return false;
    log[id] = { status: 'offered', run, rewarded: false };
    return true;
  }
  if (!r || r.run !== run || !NEXT[r.status].includes(to)) return false;
  r.status = to;
  if (to !== 'active') delete r.step;
  return true;
}

/**
 * Al cargar una partida (continuar o reintentar), un desvío que quedó a medias en esta
 * partida cuenta como fracaso (el punto de control está en la ruta, no dentro del desvío);
 * una oferta sin responder cuenta como rechazada. No toca lo de otras partidas.
 */
export function settleInterrupted(log: MissionLog, run: string): MissionId[] {
  const changed: MissionId[] = [];
  for (const id of MISSION_IDS) {
    const r = log[id];
    if (!r || r.run !== run) continue;
    if (r.status === 'accepted' || r.status === 'active') {
      r.status = 'failed';
      delete r.step;
      changed.push(id);
    } else if (r.status === 'offered') {
      r.status = 'declined';
      changed.push(id);
    }
  }
  return changed;
}

/** Marca la recompensa como cobrada. Devuelve true solo la primera vez (idempotente). */
export function claimReward(log: MissionLog, id: MissionId): boolean {
  const r = log[id];
  if (!r || r.status !== 'completed' || r.rewarded) return false;
  r.rewarded = true;
  return true;
}

export function completedCount(log: MissionLog): number {
  return MISSION_IDS.filter((id) => log[id]?.status === 'completed').length;
}
