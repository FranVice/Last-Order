import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { PRIORITY, createRadio, durationFor, pushRadio, silence, stepRadio, type RadioMessage } from '../src/game/systems/radio.ts';
import { canOffer, claimReward, completedCount, restoreLore, restoreMissions, settleInterrupted, transition, type MissionLog } from '../src/game/systems/sidequests.ts';
import { DETOUR_STAGES, MISSION_IDS, SIDE_MISSIONS, detourStage, isDetourStage, missionAt } from '../src/game/data/misiones/misiones.ts';
import { ZONE_RADIO } from '../src/game/data/misiones/radio.ts';
import { STAGES, getStage, isMainStage, isRouteStage, phaseOf } from '../src/game/mission.ts';
import { emptySave, loadSave, saveCheckpoint, storeMissions, writeSave, SAVE_KEY, type Checkpoint, type StorageLike } from '../src/game/systems/save.ts';
import { createArsenal, snapshotArsenal } from '../src/game/systems/weapons.ts';
import { emptyWallet } from '../src/game/systems/economy.ts';

const RC = GAME_CONFIG.radio;
const msg = (key: string, priority: RadioMessage['priority'] = PRIORITY.normal, o: Partial<RadioMessage> = {}): RadioMessage => ({ key, text: `Mensaje ${key}`, mood: 'info', kind: 'info', priority, ...o });

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function cp(stage: Checkpoint['stage'] = 'van'): Checkpoint {
  return { stage, wave: 0, hp: 100, score: 0, kills: 0, arsenal: snapshotArsenal(createArsenal()), rewards: [], label: 'x', wallet: emptyWallet(), difficulty: 'normal' };
}

// ---------- Radio ----------

test('radio: un mensaje cada vez, con pausa entre mensajes y duración según el texto', () => {
  const r = createRadio();
  pushRadio(r, msg('a'), 0);
  pushRadio(r, msg('b'), 0);
  let st = stepRadio(r, 0);
  assert.equal(st.started?.key, 'a');
  const until = r.current!.until;
  assert.equal(until, durationFor('Mensaje a'));
  assert.equal(stepRadio(r, until - 1).changed, false);
  st = stepRadio(r, until);
  assert.equal(r.current, null, 'termina');
  assert.equal(stepRadio(r, until + RC.gapMs - 1).started, undefined, 'respeta la cadencia');
  assert.equal(stepRadio(r, until + RC.gapMs).started?.key, 'b');
});

test('radio: deduplica por clave (en cola, sonando y durante un tiempo después)', () => {
  const r = createRadio();
  assert.ok(pushRadio(r, msg('ammo'), 0));
  assert.equal(pushRadio(r, msg('ammo'), 10), false);
  stepRadio(r, 20);
  assert.equal(pushRadio(r, msg('ammo'), 30), false);
  stepRadio(r, RC.dedupeMs - 1);
  assert.equal(r.current, null, 'ya terminó de sonar');
  assert.equal(pushRadio(r, msg('ammo'), RC.dedupeMs - 1), false, 'pero aún no puede repetirse');
  assert.ok(pushRadio(r, msg('ammo'), RC.dedupeMs + 1));
});

test('radio: prioridad, críticos que cortan lo normal, caducidad y tope de cola', () => {
  const r = createRadio();
  pushRadio(r, msg('low', PRIORITY.low), 0);
  pushRadio(r, msg('high', PRIORITY.high), 1);
  assert.equal(stepRadio(r, 2).started?.key, 'high');
  // Un crítico corta lo que suena (prioridad normal o baja).
  const r2 = createRadio();
  pushRadio(r2, msg('n', PRIORITY.normal), 0);
  stepRadio(r2, 0);
  pushRadio(r2, msg('boss', PRIORITY.critical), 100);
  assert.equal(stepRadio(r2, 100).started?.key, 'boss');
  // Caduca lo que espera demasiado; los de misión no.
  const r3 = createRadio();
  pushRadio(r3, msg('long', PRIORITY.high, { ms: 60000 }), 0);
  stepRadio(r3, 0);
  pushRadio(r3, msg('old'), 1);
  pushRadio(r3, msg('mission', PRIORITY.normal, { sticky: true }), 2);
  stepRadio(r3, 60001);
  assert.deepEqual(r3.queue.map((q) => q.key), ['mission']);
  // Tope de cola: se descarta lo menos urgente.
  const r4 = createRadio();
  for (let i = 0; i < RC.maxQueue + 3; i++) pushRadio(r4, msg(`m${i}`, i === 0 ? PRIORITY.critical : PRIORITY.low), i);
  assert.equal(r4.queue.length, RC.maxQueue);
  assert.equal(r4.queue[0].key, 'm0');
  silence(r4, 100);
  assert.equal(r4.queue.length, 0);
  assert.equal(r4.current, null);
});

test('radio: cada punto de la ruta tiene línea de Vega salvo la carretera (la radio calla)', () => {
  for (const s of STAGES) {
    if (s.id === 'car') assert.equal(ZONE_RADIO[s.id], undefined);
    else assert.ok(ZONE_RADIO[s.id], `línea de zona para ${s.id}`);
  }
});

// ---------- Misiones opcionales ----------

test('misiones: cuatro, una por punto real de la ruta, con desvíos jugables propios', () => {
  assert.equal(SIDE_MISSIONS.length, 4);
  const at = new Set<string>();
  for (const m of SIDE_MISSIONS) {
    assert.ok(isRouteStage(m.at), `${m.id} se ofrece en un punto existente`);
    assert.ok(!at.has(m.at), 'una misión por punto');
    at.add(m.at);
    assert.equal(missionAt(m.at)?.id, m.id);
    assert.equal(phaseOf(m.at as never), m.phase);
    assert.ok(m.stages.length >= 2);
    for (const sid of m.stages) {
      const st = detourStage(sid)!;
      assert.ok(st, sid);
      assert.equal(st.mission, m.id);
      assert.ok(st.waves.length >= 1 && st.waves.every((w) => w.spawns.length > 0));
      // Algo que hacer al despejar: recoger, rescatar o escoltar (o, en la llegada, solo despejar).
      const o = st.objective;
      assert.ok(o.spots.length >= 1 || (o.allies?.length ?? 0) >= 1 || (o.escort?.length ?? 0) >= 1 || o.kind === 'clear', sid);
      assert.ok(!isMainStage(st.id), 'un desvío nunca es punto de la ruta');
      assert.equal(getStage(st.id).id, st.id);
      // Reutiliza enemigos existentes: nada de tipos nuevos.
      for (const w of st.waves) for (const sp of w.spawns) assert.ok(sp.kind in GAME_CONFIG.infected);
    }
    assert.ok(m.reward.coins > 0 && m.reward.lore.length > 0);
  }
  assert.equal(DETOUR_STAGES.filter((s) => isDetourStage(s.id)).length, DETOUR_STAGES.length);
  assert.equal(missionAt('car'), null, 'la carretera no ofrece nada');
});

test('misiones: estados offered → accepted → active → completed; transiciones inválidas se ignoran', () => {
  const log: MissionLog = {};
  assert.equal(transition(log, 'casa', 'active', 'r1'), false, 'no se activa sin ofrecer');
  assert.ok(transition(log, 'casa', 'offered', 'r1'));
  assert.equal(transition(log, 'casa', 'completed', 'r1'), false);
  assert.ok(transition(log, 'casa', 'accepted', 'r1'));
  assert.ok(transition(log, 'casa', 'active', 'r1'));
  assert.ok(transition(log, 'casa', 'completed', 'r1'));
  assert.equal(transition(log, 'casa', 'failed', 'r1'), false, 'completada es final');
  assert.equal(completedCount(log), 1);
});

test('misiones: completada no se repite nunca; rechazada o fallida vuelve en otra partida', () => {
  const log: MissionLog = {};
  transition(log, 'farmacia', 'offered', 'r1');
  transition(log, 'farmacia', 'declined', 'r1');
  assert.equal(canOffer(log, 'farmacia', 'r1'), false, 'no se insiste en la misma partida');
  assert.ok(canOffer(log, 'farmacia', 'r2'));
  transition(log, 'patrulla', 'offered', 'r1');
  transition(log, 'patrulla', 'accepted', 'r1');
  transition(log, 'patrulla', 'active', 'r1');
  transition(log, 'patrulla', 'failed', 'r1');
  assert.ok(canOffer(log, 'patrulla', 'r2'), 'fracasar no bloquea');
  transition(log, 'casa', 'offered', 'r1');
  transition(log, 'casa', 'accepted', 'r1');
  transition(log, 'casa', 'active', 'r1');
  transition(log, 'casa', 'completed', 'r1');
  assert.equal(canOffer(log, 'casa', 'r2'), false);
  assert.equal(transition(log, 'casa', 'offered', 'r9'), false);
});

test('misiones: recompensa idempotente', () => {
  const log: MissionLog = {};
  transition(log, 'ambulancia', 'offered', 'r');
  assert.equal(claimReward(log, 'ambulancia'), false, 'sin completar no se cobra');
  transition(log, 'ambulancia', 'accepted', 'r');
  transition(log, 'ambulancia', 'active', 'r');
  transition(log, 'ambulancia', 'completed', 'r');
  assert.equal(claimReward(log, 'ambulancia'), true);
  assert.equal(claimReward(log, 'ambulancia'), false);
});

test('misiones: un desvío interrumpido (recarga, «Continuar») cuenta como fallido y la oferta abierta como rechazada', () => {
  const log: MissionLog = {};
  transition(log, 'casa', 'offered', 'r');
  transition(log, 'casa', 'accepted', 'r');
  transition(log, 'casa', 'active', 'r');
  transition(log, 'farmacia', 'offered', 'r');
  transition(log, 'patrulla', 'offered', 'old');
  const changed = settleInterrupted(log, 'r');
  assert.deepEqual(changed.sort(), ['casa', 'farmacia']);
  assert.equal(log.casa?.status, 'failed');
  assert.equal(log.farmacia?.status, 'declined');
  assert.equal(log.patrulla?.status, 'offered', 'no toca otras partidas');
});

test('guardado: partidas antiguas sin misiones ni Rex cargan bien; lo guardado se valida', () => {
  const store = memory();
  // Guardado de la 0.13 (sin missions, lore ni rex).
  const old = { ...emptySave(), checkpoint: cp('van') } as Record<string, unknown>;
  delete old.missions;
  delete old.lore;
  store.setItem(SAVE_KEY, JSON.stringify(old));
  const sv = loadSave(store);
  assert.deepEqual(sv.missions, {});
  assert.deepEqual(sv.lore, []);
  assert.equal(sv.checkpoint?.stage, 'van');
  assert.equal(sv.checkpoint?.rex, undefined);
  // Basura en el guardado: se ignora sin romper.
  store.setItem(SAVE_KEY, JSON.stringify({ ...old, missions: { casa: { status: 'raro' }, farmacia: { status: 'completed', run: 1, rewarded: 'si' } }, lore: ['casa', 'nada', 3] }));
  const sv2 = loadSave(store);
  assert.equal(sv2.missions.casa, undefined);
  assert.equal(sv2.missions.farmacia?.status, 'completed');
  assert.equal(sv2.missions.farmacia?.run, '');
  assert.deepEqual(sv2.lore, ['casa']);
  assert.deepEqual(restoreMissions(null), {});
  assert.deepEqual(restoreLore('x'), []);
  // Recompensa cobrada implica completada.
  assert.equal(restoreMissions({ casa: { status: 'active', run: 'r', rewarded: true } }).casa?.status, 'completed');
});

test('guardado: misión, diario y punto de vuelta van en la misma escritura; un desvío nunca es punto de control', () => {
  const store = memory();
  writeSave(emptySave(), store);
  const log: MissionLog = {};
  transition(log, 'casa', 'offered', 'r');
  transition(log, 'casa', 'accepted', 'r');
  transition(log, 'casa', 'active', 'r');
  transition(log, 'casa', 'completed', 'r');
  claimReward(log, 'casa');
  let writes = 0;
  const counting: StorageLike = { getItem: store.getItem, setItem: (k, v) => { writes += 1; store.setItem(k, v); } };
  storeMissions(log, counting, { lore: ['casa'], checkpoint: { ...cp('descent'), rex: { cooldownLeftMs: 12000 } } });
  assert.equal(writes, 1);
  const sv = loadSave(store);
  assert.equal(sv.missions.casa?.rewarded, true);
  assert.deepEqual(sv.lore, ['casa']);
  assert.equal(sv.checkpoint?.stage, 'descent');
  assert.equal(sv.checkpoint?.rex?.cooldownLeftMs, 12000);
  // Un punto de control en un desvío (no debería existir) se descarta al cargar.
  saveCheckpoint({ ...cp('van'), stage: 'casa-habitacion' as never }, store);
  assert.equal(loadSave(store).checkpoint, null);
  assert.equal(loadSave(store).missions.casa?.status, 'completed', 'y se conserva lo demás');
  assert.ok(MISSION_IDS.length === 4);
});

// ---------- 0.15 · «Señal de emergencia» ----------

test('ambulancia 0.15: llegada, rescate (interior, dos sanitarios) y evacuación (escolta)', async () => {
  const { ALLY_LOOKS } = await import('../src/game/data/misiones/misiones.ts');
  const amb = SIDE_MISSIONS.find((m) => m.id === 'ambulancia')!;
  assert.deepEqual(amb.stages, ['amb-llegada', 'amb-rescate', 'amb-evacuacion']);
  assert.equal(amb.acceptLabel, 'Investigar');
  assert.match(amb.offer.text, /dos sanitarios atrapados/);
  const [llegada, rescate, evac] = amb.stages.map((id) => detourStage(id)!);
  assert.equal(llegada.objective.kind, 'clear');
  assert.equal(rescate.objective.bg, 'amb-interior');
  assert.deepEqual(rescate.objective.allies!.map((a) => a.look).sort(), ['medica', 'medico']);
  assert.equal(evac.objective.kind, 'escort');
  for (const e of evac.objective.escort!) {
    assert.ok(e.from.distance > e.to.distance, 'caminan hacia el jugador');
    assert.ok(ALLY_LOOKS[e.look]);
  }
  // Fondos propios (no los de la ruta) y dificultad creciente en la evacuación.
  assert.ok([llegada, rescate, evac].every((s) => s.bg.startsWith('amb-')));
  const sizes = evac.waves.map((w) => w.spawns.length);
  assert.ok(sizes.every((n, i) => i === 0 || n >= sizes[i - 1]), String(sizes));
  // Recompensa moderada, desde la configuración.
  const r = GAME_CONFIG.sideMissions.ambulancia.reward;
  assert.equal(amb.reward.coins, r.coins);
  assert.ok(r.coins > 0 && r.coins <= 100);
});
