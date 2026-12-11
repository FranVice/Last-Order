/**
 * Guardado local (localStorage): punto de control y desbloqueos permanentes.
 *
 * - Punto de control: al entrar en cada escena y justo antes del jefe. Guarda
 *   escena, oleada, vida, puntos y el arsenal (armas, munición y mejoras que
 *   corresponden a ese momento). Reintentar o «Continuar» lo restablece.
 * - Desbloqueos: el fusil de asalto queda disponible para siempre al
 *   recogerlo (se registra una sola vez).
 * Sin dependencias de motor: el almacenamiento se inyecta (pruebas).
 *
 * 0.8 (guardado v2): la ruta cambia (coche → contenedor → furgón → murete). Un
 * punto de control de la 0.7 (salón, dormitorio, patio…) no corresponde a ningún
 * punto activo: se descarta de forma segura y se conservan los desbloqueos y las
 * estadísticas. El guardado v1 no se borra (se puede volver a una versión anterior).
 *
 * 0.9: el punto de control guarda también el monedero (saldo y compras) y la dificultad
 * de la partida. Un guardado anterior se migra con saldo 0 y dificultad Normal; el fusil
 * desbloqueado se conserva. Al terminar la fase, saldo y equipo quedan en `carry` (para
 * la Fase 2).
 */
import type { ArsenalSnapshot } from './weapons.ts';
import { DIFFICULTIES, restoreWallet, type Difficulty, type Wallet } from './economy.ts';
import { isRouteStage, type RewardId, type StageId } from '../mission.ts';
import { BONUS_SLOTS, restoreAttempt, type BonusAttempt, type BonusSlot } from './carnival.ts';
import { restoreLore, restoreMissions, type LoreLog, type MissionLog } from './sidequests.ts';

export const SAVE_KEY = 'lastorder.save.v2';
/** Guardado de la 0.7 (se lee una vez para migrarlo; nunca se escribe). */
export const LEGACY_SAVE_KEY = 'lastorder.save.v1';

export interface Checkpoint {
  stage: StageId;
  /** Oleada (índice 0) en la que se reanuda. */
  wave: number;
  hp: number;
  score: number;
  kills: number;
  arsenal: ArsenalSnapshot;
  /** Globos ya cobrados (no vuelven a salir). */
  rewards: RewardId[];
  /** Nombre visible del punto («Patio · antes del jefe»). */
  label: string;
  /** 0.9: monedas y compras de la partida, y su dificultad (fija durante la partida). */
  wallet: Wallet;
  difficulty: Difficulty;
  /** 0.14 · recuperación de Rex que quedaba (ms). Falta en guardados anteriores: Rex listo. */
  rex?: { cooldownLeftMs: number };
}

/** Lo que queda al terminar la Fase 1 para la siguiente (saldo y equipo). */
export interface Carry {
  wallet: Wallet;
  arsenal: ArsenalSnapshot;
  difficulty: Difficulty;
}

/**
 * 0.13 · Bonus Track: intentos de la partida en curso (`run`). Una partida nueva (empezar
 * sin «Continuar») estrena `run` y vuelve a haber puesto de feria en cada transición; un
 * reintento o «Continuar» conserva la misma partida, así que un intento terminado no se repite.
 */
export interface BonusLog {
  run: string;
  attempts: Partial<Record<BonusSlot, BonusAttempt>>;
}

export interface SaveData {
  version: 2;
  checkpoint: Checkpoint | null;
  unlocks: { rifle: boolean };
  /** Victorias sobre el jefe y misiones completadas (estadística). */
  bossDefeats: number;
  completions: number;
  carry: Carry | null;
  bonus: BonusLog;
  /** 0.14 · misiones narrativas opcionales y diario de la infección. */
  missions: MissionLog;
  lore: LoreLog;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function emptySave(): SaveData {
  return { version: 2, checkpoint: null, unlocks: { rifle: false }, bossDefeats: 0, completions: 0, carry: null, bonus: { run: '', attempts: {} }, missions: {}, lore: [] };
}

function restoreBonus(raw: unknown): BonusLog {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Partial<BonusLog>;
  const attempts: BonusLog['attempts'] = {};
  for (const slot of BONUS_SLOTS) {
    const at = restoreAttempt(b.attempts?.[slot], slot);
    if (at) attempts[slot] = at;
  }
  return { run: typeof b.run === 'string' ? b.run : '', attempts };
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSave(store: StorageLike | null = storage()): SaveData {
  if (!store) return emptySave();
  try {
    const raw = store.getItem(SAVE_KEY) ?? store.getItem(LEGACY_SAVE_KEY);
    if (!raw) return emptySave();
    const d = JSON.parse(raw) as Partial<Omit<SaveData, 'version'>> & { version?: number };
    const base = emptySave();
    const cp = d.checkpoint;
    // Solo vale un punto de control de un punto activo con datos coherentes.
    const valid = !!cp && isRouteStage(cp.stage) && Number.isInteger(cp.wave) && cp.wave >= 0 && !!cp.arsenal && typeof cp.hp === 'number';
    return {
      version: 2,
      checkpoint: valid ? migrateCheckpoint(cp!) : null,
      carry: d.carry && d.carry.arsenal ? { ...d.carry, wallet: restoreWallet(d.carry.wallet), difficulty: difficultyOf(d.carry.difficulty) } : null,
      unlocks: { rifle: !!d.unlocks?.rifle },
      bossDefeats: Number(d.bossDefeats) || base.bossDefeats,
      completions: Number(d.completions) || base.completions,
      bonus: restoreBonus(d.bonus),
      missions: restoreMissions(d.missions),
      lore: restoreLore(d.lore),
    };
  } catch {
    return emptySave();
  }
}

export function difficultyOf(v: unknown): Difficulty {
  return DIFFICULTIES.includes(v as Difficulty) ? (v as Difficulty) : 'normal';
}

/** Punto de control anterior a la 0.9: saldo 0 y Normal. */
function migrateCheckpoint(cp: Partial<Checkpoint> & Omit<Checkpoint, 'wallet' | 'difficulty'>): Checkpoint {
  const out: Checkpoint = { ...cp, wallet: restoreWallet(cp.wallet), difficulty: difficultyOf(cp.difficulty) };
  const left = Number(cp.rex?.cooldownLeftMs);
  if (Number.isFinite(left) && left > 0) out.rex = { cooldownLeftMs: left };
  else delete out.rex;
  return out;
}

export function writeSave(data: SaveData, store: StorageLike | null = storage()): void {
  if (!store) return;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    /* sin almacenamiento: se ignora */
  }
}

export function saveCheckpoint(cp: Checkpoint, store: StorageLike | null = storage()): SaveData {
  const d = loadSave(store);
  d.checkpoint = cp;
  writeSave(d, store);
  return d;
}

export function clearCheckpoint(store: StorageLike | null = storage()): SaveData {
  const d = loadSave(store);
  d.checkpoint = null;
  writeSave(d, store);
  return d;
}

/** Registra el fusil. Devuelve true solo la primera vez. */
export function unlockRifle(store: StorageLike | null = storage()): boolean {
  const d = loadSave(store);
  if (d.unlocks.rifle) return false;
  d.unlocks.rifle = true;
  writeSave(d, store);
  return true;
}

export function recordBossDefeat(store: StorageLike | null = storage()): void {
  const d = loadSave(store);
  d.bossDefeats += 1;
  writeSave(d, store);
}

export function recordCompletion(store: StorageLike | null = storage(), carry: Carry | null = null): void {
  const d = loadSave(store);
  d.completions += 1;
  if (carry) d.carry = carry;
  d.checkpoint = null;
  writeSave(d, store);
}

// ---------- 0.13 · Bonus Track ----------

/** Estrena partida: los puestos de feria vuelven a estar disponibles. Devuelve el identificador. */
export function startRun(store: StorageLike | null = storage(), id: string = Date.now().toString(36) + Math.random().toString(36).slice(2, 7)): string {
  const d = loadSave(store);
  d.bonus = { run: id, attempts: {} };
  writeSave(d, store);
  return id;
}

/** Intento guardado de un puesto en la partida en curso (o null si aún no se ha jugado). */
export function loadBonusAttempt(slot: BonusSlot, store: StorageLike | null = storage()): BonusAttempt | null {
  return loadSave(store).bonus.attempts[slot] ?? null;
}

/**
 * Guarda el intento (tiro a tiro) en una sola escritura. Con `checkpoint`, en esa misma
 * escritura queda también el punto de control (el premio cobrado y el intento cerrado van
 * juntos: no se puede cobrar dos veces ni perder el premio al recargar).
 */
export function storeBonusAttempt(at: BonusAttempt, store: StorageLike | null = storage(), checkpoint?: Checkpoint | null): SaveData {
  const d = loadSave(store);
  const prev = d.bonus.attempts[at.slot];
  // Un intento cobrado no se reescribe nunca con otro sin cobrar.
  if (prev?.settled && !at.settled) return d;
  d.bonus.attempts[at.slot] = { ...at, hits: [...at.hits] };
  if (checkpoint !== undefined) d.checkpoint = checkpoint;
  writeSave(d, store);
  return d;
}

// ---------- 0.14 · Misiones narrativas ----------

/**
 * Guarda el estado de las misiones (y, si se pasa, el diario y el punto de control) en una
 * sola escritura: completar, cobrar la recompensa y fijar el punto de vuelta van juntos.
 */
export function storeMissions(missions: MissionLog, store: StorageLike | null = storage(), extra: { lore?: LoreLog; checkpoint?: Checkpoint | null } = {}): SaveData {
  const d = loadSave(store);
  d.missions = JSON.parse(JSON.stringify(missions)) as MissionLog;
  if (extra.lore) d.lore = [...extra.lore];
  if (extra.checkpoint !== undefined) d.checkpoint = extra.checkpoint;
  writeSave(d, store);
  return d;
}
