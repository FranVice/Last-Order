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
 */
import type { ArsenalSnapshot } from './weapons.ts';
import { isRouteStage, type RewardId, type StageId } from '../mission.ts';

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
}

export interface SaveData {
  version: 2;
  checkpoint: Checkpoint | null;
  unlocks: { rifle: boolean };
  /** Victorias sobre el jefe y misiones completadas (estadística). */
  bossDefeats: number;
  completions: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function emptySave(): SaveData {
  return { version: 2, checkpoint: null, unlocks: { rifle: false }, bossDefeats: 0, completions: 0 };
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
      checkpoint: valid ? cp! : null,
      unlocks: { rifle: !!d.unlocks?.rifle },
      bossDefeats: Number(d.bossDefeats) || base.bossDefeats,
      completions: Number(d.completions) || base.completions,
    };
  } catch {
    return emptySave();
  }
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

export function recordCompletion(store: StorageLike | null = storage()): void {
  const d = loadSave(store);
  d.completions += 1;
  d.checkpoint = null;
  writeSave(d, store);
}
