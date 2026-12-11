/**
 * 0.14 · Rex, el pastor belga malinois. Máquina de estados y reglas, sin motor
 * (la escena dibuja y aplica el efecto; esto decide y lo prueban los tests).
 *
 *   IDLE ─orden/auto→ ALERT → RUN → JUMP → ATTACK (mordida: evento de impacto, una vez)
 *        → RETURN → RECOVERY (descanso) → IDLE (en guardia; la recuperación sigue)
 *
 * - La recuperación es compartida (automático y manual) y empieza al dar la orden.
 * - Solo se elige a enemigos vivos, a la vista y al alcance. La escena vuelve a comprobar
 *   en el impacto que el objetivo sigue vivo (si ya cayó, no hay efecto ni recompensa).
 * - Efecto: un infectado normal queda neutralizado; a uno especial se le hace un daño
 *   reducido; a un jefe compatible solo se le distrae (nunca se elimina un jefe).
 * - Todo por tiempo del juego (ms): pausar congela a Rex y reiniciar no deja nada pendiente.
 */
import { GAME_CONFIG } from '../config.ts';

export type RexStateName = 'idle' | 'alert' | 'run' | 'jump' | 'attack' | 'return' | 'recovery';
export const REX_STATES: readonly RexStateName[] = ['idle', 'alert', 'run', 'jump', 'attack', 'return', 'recovery'];

export type RexUpgrade = 'rexVest' | 'rexRecovery' | 'rexMulti' | 'rexTactical';
export type RexUpgrades = Record<RexUpgrade, boolean>;

export function noUpgrades(): RexUpgrades {
  return { rexVest: false, rexRecovery: false, rexMulti: false, rexTactical: false };
}

export type RexTrigger = 'auto' | 'manual';

export interface Rex {
  state: RexStateName;
  /** Momento (ms del juego) en que entró en el estado. */
  since: number;
  /** Momento a partir del cual puede volver a intervenir. */
  readyAt: number;
  /** Objetivos de la intervención en curso (ids). */
  targets: number[];
  /** La mordida de esta intervención ya se resolvió (el impacto sale una sola vez). */
  struck: boolean;
  trigger: RexTrigger | null;
  /** Intervenciones hechas (estadística). */
  interventions: number;
}

/** Lo que Rex necesita saber de cada enemigo (lo prepara la escena). */
export interface RexCandidate {
  id: number;
  distance: number;
  alive: boolean;
  /** A la vista (no tapado por la cobertura ni fuera del encuadre). */
  visible: boolean;
  /** Atacando o a punto de hacerlo: prioridad. */
  threat: boolean;
  /** Especial: coloso no jefe, lanzador, cazador… (daño reducido). */
  special: boolean;
  /** Jefe (Coloso final, El Encargado, El Oso): solo distracción. */
  boss: boolean;
  /** Jefe al que Rex puede distraer (no todos: p. ej. uno a cubierto tras su cajón). */
  distractable?: boolean;
  /** Vuela (cuervo): Rex no lo alcanza. */
  airborne?: boolean;
}

export type RexEffect = 'neutralize' | 'wound' | 'distract';

type RexCfg = typeof GAME_CONFIG.rex;
const CFG: RexCfg = GAME_CONFIG.rex;

export function createRex(now = 0, cooldownLeftMs = 0): Rex {
  return { state: 'idle', since: now, readyAt: now + Math.max(0, cooldownLeftMs), targets: [], struck: false, trigger: null, interventions: 0 };
}

export function cooldownMs(up: RexUpgrades, cfg: RexCfg = CFG): number {
  return up.rexRecovery ? cfg.fastCooldownMs : cfg.cooldownMs;
}

/** Puede intervenir ahora (en guardia y recuperado). */
export function rexReady(rex: Rex, now: number): boolean {
  return rex.state === 'idle' && now >= rex.readyAt;
}

export function cooldownLeft(rex: Rex, now: number): number {
  return Math.max(0, rex.readyAt - now);
}

/** Fuera de la caseta: corriendo, saltando, mordiendo o volviendo. */
export function rexBusy(rex: Rex): boolean {
  return rex.state !== 'idle' && rex.state !== 'recovery';
}

/** Amenazas cercanas (vivas, a pie y a menos de `nearM`). */
export function nearThreats(cands: readonly RexCandidate[], cfg: RexCfg = CFG): number {
  return cands.filter((c) => c.alive && !c.airborne && c.distance <= cfg.nearM).length;
}

function reachable(c: RexCandidate, rangeM: number): boolean {
  return c.alive && c.visible && !c.airborne && c.distance <= rangeM && (!c.boss || c.distractable !== false);
}

/**
 * Objetivos, por prioridad: primero los que atacan o van a atacar, luego los normales antes
 * que los especiales, y los jefes solo si no hay nadie más; dentro de cada grupo, el más
 * cercano. Nunca repite un objetivo. Un jefe va siempre solo (no se combina con otros).
 */
export function pickTargets(cands: readonly RexCandidate[], max: number, rangeM: number = CFG.rangeM): number[] {
  const pool = cands.filter((c) => reachable(c, rangeM));
  const rank = (c: RexCandidate) => (c.boss ? 3 : 0) + (c.threat ? 0 : 1) + (c.special ? 0.5 : 0);
  pool.sort((a, b) => rank(a) - rank(b) || a.distance - b.distance || a.id - b.id);
  const out: number[] = [];
  for (const c of pool) {
    if (out.length >= Math.max(1, max)) break;
    if (out.includes(c.id)) continue;
    if (c.boss && out.length) continue;
    out.push(c.id);
    if (c.boss) break;
  }
  return out;
}

export function effectFor(c: Pick<RexCandidate, 'boss' | 'special'>): RexEffect {
  if (c.boss) return 'distract';
  return c.special ? 'wound' : 'neutralize';
}

/** Daño de una mordida a un especial (fracción de su vida máxima). */
export function woundDamage(maxHp: number, up: RexUpgrades, cfg: RexCfg = CFG): number {
  return maxHp * (up.rexTactical ? cfg.tacticalSpecialFraction : cfg.specialFraction);
}

export function distractMs(up: RexUpgrades, cfg: RexCfg = CFG): number {
  return up.rexTactical ? cfg.tacticalBossDistractMs : cfg.bossDistractMs;
}

export type CommandResult = { ok: true; targets: number[] } | { ok: false; reason: 'busy' | 'cooldown' | 'none' };

/**
 * Orden de intervención (botón de huella, tecla o automática). Si no puede, no cambia nada.
 * La recuperación empieza aquí: el ataque automático y el manual la comparten.
 */
export function command(rex: Rex, now: number, cands: readonly RexCandidate[], trigger: RexTrigger, up: RexUpgrades, cfg: RexCfg = CFG): CommandResult {
  if (rex.state !== 'idle') return { ok: false, reason: 'busy' };
  if (now < rex.readyAt) return { ok: false, reason: 'cooldown' };
  const targets = pickTargets(cands, up.rexMulti ? cfg.multiTargets : 1, cfg.rangeM);
  if (!targets.length) return { ok: false, reason: 'none' };
  rex.state = 'alert';
  rex.since = now;
  rex.targets = targets;
  rex.struck = false;
  rex.trigger = trigger;
  rex.readyAt = now + cooldownMs(up, cfg);
  rex.interventions += 1;
  return { ok: true, targets };
}

/** Ataque automático: con `autoThreshold` o más amenazas cercanas, si está listo. */
export function autoCheck(rex: Rex, now: number, cands: readonly RexCandidate[], enabled: boolean, up: RexUpgrades, cfg: RexCfg = CFG): CommandResult | null {
  if (!enabled || !rexReady(rex, now)) return null;
  if (nearThreats(cands, cfg) < cfg.autoThreshold) return null;
  return command(rex, now, cands, 'auto', up, cfg);
}

/** Contragolpe de un especial sin chaleco: la recuperación se alarga. */
export function bruise(rex: Rex, up: RexUpgrades, cfg: RexCfg = CFG): boolean {
  if (up.rexVest) return false;
  rex.readyAt += cfg.bruisedExtraMs;
  return true;
}

function stateMs(state: RexStateName, cfg: RexCfg): number {
  switch (state) {
    case 'alert':
      return cfg.alertMs;
    case 'run':
      return cfg.runMs;
    case 'jump':
      return cfg.jumpMs;
    case 'attack':
      return cfg.attackMs;
    case 'return':
      return cfg.returnMs;
    case 'recovery':
      return cfg.restMs;
    default:
      return Infinity;
  }
}

const NEXT: Partial<Record<RexStateName, RexStateName>> = { alert: 'run', run: 'jump', jump: 'attack', attack: 'return', return: 'recovery', recovery: 'idle' };

export interface RexStep {
  /** Mordida: objetivos a resolver ahora (una sola vez por intervención). */
  impact?: number[];
  /** Estados por los que ha pasado en este paso (para sonido y animación). */
  entered: RexStateName[];
}

/** Avanza la máquina de estados hasta `now`. Un paso largo atraviesa varios estados sin perder la mordida. */
export function stepRex(rex: Rex, now: number, cfg: RexCfg = CFG): RexStep {
  const step: RexStep = { entered: [] };
  for (let guard = 0; guard < 8; guard++) {
    if (rex.state === 'attack' && !rex.struck && now - rex.since >= cfg.impactAtMs) {
      rex.struck = true;
      step.impact = [...rex.targets];
    }
    const ms = stateMs(rex.state, cfg);
    if (now - rex.since < ms) break;
    const next = NEXT[rex.state];
    if (!next) break;
    if (rex.state === 'attack' && !rex.struck) {
      rex.struck = true;
      step.impact = [...rex.targets];
    }
    rex.since += ms;
    rex.state = next;
    step.entered.push(next);
    if (next === 'idle') {
      rex.targets = [];
      rex.trigger = null;
    }
  }
  return step;
}

/**
 * Corta la intervención en curso (cambio de escena, secuencia, fin de partida): Rex vuelve a
 * su sitio sin morder; la recuperación ya empezada se conserva.
 */
export function recall(rex: Rex, now: number): void {
  if (rex.state === 'idle') return;
  rex.state = 'idle';
  rex.since = now;
  rex.targets = [];
  rex.struck = true;
  rex.trigger = null;
}

/** Para el guardado: lo que queda de recuperación (ms). */
export function snapshotRex(rex: Rex, now: number): { cooldownLeftMs: number } {
  return { cooldownLeftMs: Math.round(cooldownLeft(rex, now)) };
}

export function restoreRex(raw: unknown, now = 0): Rex {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { cooldownLeftMs?: unknown };
  const left = Number(r.cooldownLeftMs);
  return createRex(now, Number.isFinite(left) ? Math.min(Math.max(0, left), CFG.cooldownMs + CFG.bruisedExtraMs) : 0);
}
