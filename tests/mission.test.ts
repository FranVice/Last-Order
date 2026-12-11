import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { project, setView, setCameraX, parallaxFactor, avoidLateral, blockerWeight } from '../src/game/systems/perspective.ts';
import { readFileSync } from 'node:fs';
import { STAGES as ALL_STAGES, FIRST_INFECTED, BOSS_WAVE, TOTAL_WAVES, getStage, globalWave, nextStage } from '../src/game/mission.ts';
import { SEQUENCES, sequenceFrom, sequenceMs } from '../src/game/data/sequences.ts';
import { ANIMS, walkPose } from '../src/game/data/comun/animations.ts';
import { FOREMAN_FRAMES } from '../src/game/data/fase1/foremanFrames.ts';
import { ENEMY_FRAMES } from '../src/game/data/comun/enemyFrames.ts';
import { FOREST_FRAMES } from '../src/game/data/fase2/forestFrames.ts';
import { beginGesture, moveGesture, tickGesture, endGesture } from '../src/game/systems/gesture.ts';
import { createDirector, requestTurn, releaseTurn, meleeAllowed, noteMelee } from '../src/game/systems/director.ts';
import { emptySave, loadSave, saveCheckpoint, clearCheckpoint, unlockRifle, recordCompletion, SAVE_KEY, LEGACY_SAVE_KEY, type StorageLike, type Checkpoint } from '../src/game/systems/save.ts';
import { createRewardTrack, offer, claim, stepBalloon, pendingRetry } from '../src/game/systems/rewards.ts';
import { createArsenal, snapshotArsenal } from '../src/game/systems/weapons.ts';

const G = GAME_CONFIG.gesture;
/** Fase 1 (carretera y almacén): las pruebas de la 0.8–0.10 siguen valiendo sobre estos puntos. */
const STAGES = ALL_STAGES.filter((s) => s.phase !== 2);

test('fase 1: cinco puntos en orden coche → barrera → furgón → murete → almacén; El Encargado cierra el almacén', () => {
  assert.deepEqual(STAGES.map((s) => s.id), ['car', 'container', 'van', 'wall', 'warehouse']);
  assert.equal(nextStage('car')?.id, 'container');
  assert.equal(nextStage('wall')?.id, 'warehouse');
  // 0.11: el almacén ya no cierra el flujo, da paso al bosque (Fase 2, 12 oleadas más).
  assert.equal(nextStage('warehouse')?.id, 'trail');
  assert.equal(nextStage('village'), null);
  assert.equal(TOTAL_WAVES, 17 + 12);
  assert.deepEqual(STAGES.map((s) => s.waves.length), [4, 3, 3, 3, 4]);
  // 0.10: el único jefe es El Encargado, en la última oleada del almacén (punto de control antes).
  assert.equal(BOSS_WAVE, 16);
  const last = getStage('warehouse').waves.at(-1)!;
  assert.ok(last.boss);
  assert.deepEqual(last.spawns.map((sp) => sp.kind), ['foreman']);
});

test('0.11.1: los cinco puntos con cobertura baja en primer plano (≤ 25 % a cubierto) y fondos nuevos de carretera', () => {
  for (const id of ['car', 'container', 'van', 'wall', 'warehouse'] as const) {
    const st = getStage(id);
    assert.ok(st.coverFrame, id);
    assert.ok(st.coverFrame!.peek >= 0.1 && st.coverFrame!.peek <= 0.15, `${id}: asomado 10–15 %`);
    assert.ok(st.coverFrame!.covered <= 0.25, `${id}: a cubierto ≤ 25 %`);
    assert.equal(st.coverView, undefined);
  }
  // 0.9.2: en la carretera hay un coche abandonado al fondo que los infectados rodean (y tapa a quien pasa detrás).
  const car = getStage('car');
  assert.equal(car.occluder?.key, 'v111-road-01-car-occ');
  assert.equal(car.view?.blocker?.side, 1, 'el coche está a la derecha: lo rodean por la izquierda');
  assert.ok(car.view!.blocker!.near > 12, 'el coche está al fondo, no encima del jugador');
  for (const id of ['container', 'van', 'wall', 'warehouse'] as const) assert.equal(getStage(id).occluder, undefined, id);
  // Avance continuo al almacén: servicio → curva → explanada → muelle (mismo fondo, más cerca de la puerta).
  assert.deepEqual(['car', 'container', 'van', 'wall'].map((id) => getStage(id as 'car').bg), ['v111-road-01', 'v111-road-02', 'v111-road-03', 'v111-road-03-near']);
  assert.ok(getStage('wall').spawnDistance < getStage('van').spawnDistance, 'en el muelle la puerta está más cerca');
});

test('0.9.1: «Entrar en el almacén» (T05) lleva del umbral al almacén y T06 cierra la fase', () => {
  assert.equal(sequenceFrom('wall')?.id, 'T04', 'al despejar el murete sigue saliendo T04 (umbral y fusil)');
  assert.equal(SEQUENCES.T05.manual, true);
  assert.equal(SEQUENCES.T05.to, 'warehouse');
  assert.equal(sequenceFrom('warehouse')?.id, 'T06');
  // 0.11: T06 sale por la puerta trasera hacia el camino forestal; T12 cierra el recorrido.
  assert.equal(SEQUENCES.T06.to, 'trail');
  assert.ok(!SEQUENCES.T06.end);
  assert.equal(sequenceFrom('village')?.id, 'T12');
  assert.equal(SEQUENCES.T12.end, true);
  const last = SEQUENCES.T05.shots[SEQUENCES.T05.shots.length - 1];
  const wh = getStage('warehouse');
  assert.equal(last.zoom[1], wh.bgScale, 'el plano de llegada termina en el encuadre de juego (sin salto)');
  assert.deepEqual(last.toward, { x: wh.view!.vanishX, y: wh.view!.horizonY });
});

test('fase 1: el Coloso jefe cierra las oleadas 7 y 13 con mucha más vida', () => {
  for (const last of [STAGES[1].waves[2].spawns, STAGES[3].waves[2].spawns, STAGES[4].waves[2].spawns]) {
    const elite = last.filter((s) => s.elite);
    assert.equal(elite.length, 1);
    assert.equal(elite[0].kind, 'brute');
    assert.equal(last[last.length - 1], elite[0], 'aparece el último');
  }
  assert.equal(STAGES.flatMap((s) => s.waves).flatMap((w) => w.spawns).filter((s) => s.elite).length, 3, 'oleadas 7, 13 y 16');
  const C = GAME_CONFIG.colossus;
  assert.ok(GAME_CONFIG.infected.brute.hp * C.hpMult >= GAME_CONFIG.infected.brute.hp * 2, 'al menos el doble que un coloso normal');
});

test('cuerpo a cuerpo: el cuchillo abate a un infectado normal en 3 golpes y el hacha en 2', () => {
  for (const [id, hits] of [['knife', 3], ['axe', 2]] as const) {
    const w = GAME_CONFIG.weapons[id];
    assert.equal(w.hits, hits);
    for (const kind of ['walker', 'runner', 'thrower'] as const) {
      const hp = GAME_CONFIG.infected[kind].hp;
      const dmg = hp / w.hits + 1e-6;
      let left = hp;
      let n = 0;
      while (left > 0) { left -= dmg; n += 1; }
      assert.equal(n, hits, `${id} contra ${kind}`);
    }
  }
});

test('perspectiva: los infectados rodean el objeto de cobertura en vez de atravesarlo', () => {
  const b = { near: 3, far: 9, edgeNear: -0.7, edgeFar: -0.1, side: -1 as const };
  // Dentro del tramo, un cuerpo pegado al objeto se aparta al lado libre.
  assert.ok(avoidLateral(6, -1, 0.4, b) >= -0.4 + 0.4 - 1e-9);
  assert.ok(avoidLateral(3, -1, 0.4, b) >= -0.7 + 0.4 - 1e-9);
  // Lo que ya va por el lado libre no se toca, ni lejos ni ya pasado el objeto.
  assert.equal(avoidLateral(6, 1.2, 0.4, b), 1.2);
  assert.equal(avoidLateral(20, -1, 0.4, b), -1);
  assert.equal(avoidLateral(1.9, -1, 0.4, b), -1);
  assert.equal(blockerWeight(9.5, b) > 0 && blockerWeight(9.5, b) < 1, true, 'se apartan antes de llegar');
});

test('fase 1: cantidades por oleada y tipo idénticas a OLEADAS_PROPUESTA.json', () => {
  const proposal = JSON.parse(readFileSync(new URL('../design/v0.8/OLEADAS_PROPUESTA.json', import.meta.url), 'utf8')) as { waves: { wave: number; cover: number; enemies: Record<'A' | 'B' | 'C' | 'D', number> }[] };
  const KIND = { A: 'walker', B: 'runner', C: 'brute', D: 'thrower' } as const;
  // La propuesta cubre la carretera (13 oleadas); el almacén es un añadido de la 0.9.1.
  const flat = STAGES.filter((s) => s.id !== 'warehouse').flatMap((s, si) => s.waves.map((w) => ({ cover: si + 1, w })));
  assert.equal(flat.length, proposal.waves.length);
  for (const p of proposal.waves) {
    const { cover, w } = flat[p.wave - 1];
    assert.equal(cover, p.cover, `oleada ${p.wave}: punto`);
    for (const [k, n] of Object.entries(p.enemies)) {
      // El Coloso jefe de la 7 es un añadido de la 0.8.2 (no figura en la propuesta).
      const extra = p.wave === 7 && k === 'C' ? 1 : 0;
      assert.equal(w.spawns.filter((sp) => sp.kind === KIND[k as 'A']).length, n + extra, `oleada ${p.wave}: ${k}`);
    }
  }
  assert.ok(flat[6].w.spawns.some((sp) => sp.kind === 'brute' && sp.elite), 'el Coloso jefe cierra la 7');
});

test('fase 1: solo A/B/C/D en la carretera; los cuervos y El Encargado solo en el almacén', () => {
  const kindsOf = (ss: typeof STAGES) => new Set(ss.flatMap((s) => s.waves.flatMap((w) => w.spawns.map((sp) => sp.kind))));
  assert.deepEqual([...kindsOf(STAGES.filter((s) => s.id !== 'warehouse'))].sort(), ['brute', 'runner', 'thrower', 'walker']);
  assert.deepEqual([...kindsOf(STAGES.filter((s) => s.id === 'warehouse'))].sort(), ['brute', 'crow', 'foreman', 'runner', 'thrower', 'walker']);
  const crows = getStage('warehouse').waves.slice(0, 3).map((w) => w.spawns.filter((sp) => sp.kind === 'crow').length);
  assert.ok(crows[0] < crows[2], 'cada vez más cuervos');
  assert.ok(STAGES.every((s) => !['road', 'salon', 'bedroom', 'patio'].includes(s.id)));
});

test('fase 1: el lanzador no sale antes del furgón y el coloso normal solo en el murete (antes, solo el jefe de la 7)', () => {
  const first = (k: string, elite = false) => STAGES.findIndex((s) => s.waves.some((w) => w.spawns.some((sp) => sp.kind === k && !!sp.elite === elite)));
  assert.equal(first('thrower'), 2);
  assert.equal(first('brute'), 3);
  assert.equal(first('brute', true), 1);
  assert.equal(first('runner'), 0);
});

test('fase 1: el primer infectado aparece al fondo, junto al punto de fuga del coche', () => {
  const car = getStage('car');
  setView(car.view);
  setCameraX(0);
  assert.equal(car.waves[0].spawns[0], FIRST_INFECTED);
  const lane = FIRST_INFECTED.lane * car.path!.spread + car.path!.shift;
  const p = project(FIRST_INFECTED.distance!, lane);
  assert.ok(Math.abs(p.x - car.view!.vanishX!) < 60, `x=${p.x}`);
  assert.ok(p.y > car.view!.horizonY! && p.y < car.view!.horizonY! + 120, `y=${p.y}`);
  setView();
});

test('fase 1: recompensas y armas en orden (cargador, escopeta, hacha, explosivas, suministros)', () => {
  const flat = STAGES.flatMap((s) => s.waves);
  const at = (pred: (w: (typeof flat)[number]) => boolean) => flat.findIndex(pred) + 1;
  assert.equal(at((w) => w.balloon === 'capacity'), 3);
  assert.equal(at((w) => w.grant === 'shotgun'), 5);
  assert.equal(at((w) => w.grant === 'axe'), 8);
  assert.equal(at((w) => w.balloon === 'explosive'), 9);
  assert.equal(at((w) => w.balloon === 'supply'), 12);
  assert.equal(globalWave('van', 0), 8);
  assert.equal(globalWave('wall', 2), 13);
});

test('secuencias: T01–T03 enlazan los puntos (sin escena guionizada del Coloso), T04 lleva al umbral del almacén', () => {
  assert.equal(sequenceFrom('car')?.id, 'T01');
  assert.equal(sequenceFrom('container')?.id, 'T02');
  assert.ok(!('colossus' in SEQUENCES.T02), 'la escena del Coloso ya no se cuela al terminar la curva');
  assert.equal(sequenceFrom('van')?.id, 'T03');
  assert.equal(sequenceFrom('wall')?.id, 'T04');
  assert.equal(SEQUENCES.T04.to, null);
  assert.ok(SEQUENCES.T04.shots.every((s) => s.bg !== 'v08-shop'), 'ya no hay tienda: se entra por la puerta del almacén');
  assert.ok(SEQUENCES.T04.shots.at(-1)!.bg === 'v08-warehouse', 'acaba en el umbral del almacén');
  for (const id of ['T01', 'T02', 'T03'] as const) {
    const def = SEQUENCES[id];
    const to = getStage(def.to!);
    const last = def.shots.at(-1)!;
    // El plano de llegada termina en el encuadre de juego del punto (sin salto al empezar a jugar).
    assert.equal(last.bg, to.bg, id);
    assert.deepEqual(last.toward, { x: to.view!.vanishX, y: to.view!.horizonY }, id);
    assert.equal(last.zoom[1], to.bgScale, id);
    assert.ok(def.shots.every((s) => s.zoom[0] !== s.zoom[1] || s.bob > 0), `${id}: ningún plano es un fundido quieto`);
    assert.ok(sequenceMs(def) >= 2000 && sequenceMs(def) <= 5000, `${id}: ${sequenceMs(def)} ms`);
  }
});

test('animación: poses de cada tipo con cajas dentro del lienzo y cabeza encima del cuerpo', () => {
  for (const [kind, def] of Object.entries(ANIMS)) {
    const fr = { ...ENEMY_FRAMES, ...FOREMAN_FRAMES, ...FOREST_FRAMES }[kind as 'walker'];
    const needed = [...def.walk.poses, def.ready, def.attack, def.fall, def.hit, def.pickup, def.windup, def.throw].filter(Boolean) as string[];
    for (const pose of needed) assert.ok(pose in fr.poses, `${kind}: falta ${pose}`);
    for (const [pose, f] of Object.entries(fr.poses)) {
      for (const b of [f.body, f.head]) {
        assert.ok(b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= 1.001 && b[1] + b[3] <= 1.001, `${kind}/${pose}: caja fuera`);
        assert.ok(b[2] > 0.02 && b[3] > 0.02, `${kind}/${pose}: caja vacía`);
      }
      // Los cuadrúpedos llevan la cabeza delante, no encima.
      if (pose !== 'fall' && kind !== 'wolf') assert.ok(f.head[1] < f.body[1] + 0.05, `${kind}/${pose}: la cabeza está arriba`);
      assert.ok(f.foot > 0.15 && f.foot < 0.85, `${kind}/${pose}: anclaje de pies`);
    }
    assert.equal(def.hit === null, ['thrower', 'worker', 'clerk', 'wolf', 'hunter'].includes(kind), 'reacción procedural: lanzador, empleados y bosque');
  }
  // Ciclo de avance por tiempo: igual a cualquier ritmo de fotogramas.
  const w = ANIMS.walker;
  assert.equal(walkPose(w, 0), w.walk.poses[0]);
  assert.equal(walkPose(w, w.walk.cycleMs * 0.3), w.walk.poses[1]);
  assert.equal(walkPose(w, w.walk.cycleMs * 5 + 1), w.walk.poses[0]);
});

test('perspectiva: punto de fuga por escena y lo cercano no se desplaza con la cámara', () => {
  setView({ vanishX: 360, horizonY: 610 });
  assert.equal(project(8, 0).x, 360);
  setCameraX(0.85);
  assert.equal(parallaxFactor(2), 0);
  assert.equal(project(2, 0).x, 360, 'quien te ataca sigue delante');
  assert.ok(project(12, 0).x < 360, 'lo lejano se desplaza al cambiar de cobertura');
  setCameraX(0);
  setView();
});

test('gestos: toque corto dispara al soltar en el punto tocado', () => {
  const { g, ev } = beginGesture(1, 300, 500, 0, false);
  assert.equal(ev, null);
  assert.equal(tickGesture(g, G.holdMs - 10), null);
  assert.deepEqual(endGesture(g, G.holdMs - 5), { type: 'tap', x: 300, y: 500 });
});

test('gestos: mantener quieto cubre y soltar asoma (nunca dispara)', () => {
  const { g } = beginGesture(1, 300, 500, 0, false);
  assert.deepEqual(tickGesture(g, G.holdMs), { type: 'hold' });
  assert.deepEqual(endGesture(g, G.holdMs + 600), { type: 'release' });
});

test('gestos: deslizar en horizontal cambia de cobertura y no dispara', () => {
  const { g } = beginGesture(1, 300, 500, 0, false);
  assert.equal(moveGesture(g, 330, 505), null);
  assert.deepEqual(moveGesture(g, 300 - G.swipePx - 5, 510), { type: 'swipe', dir: -1 });
  assert.equal(moveGesture(g, 100, 510), null, 'un solo cambio por gesto');
  assert.equal(endGesture(g, 120), null);
});

test('gestos: movimiento vertical o pequeño no cambia de cobertura ni dispara', () => {
  const { g } = beginGesture(1, 300, 500, 0, false);
  assert.equal(moveGesture(g, 320, 640), null);
  assert.equal(endGesture(g, 100), null);
});

test('gestos: empezar en la cobertura cubre al instante; deslizar desde ahí también cambia', () => {
  const { g, ev } = beginGesture(2, 360, 1200, 0, true);
  assert.deepEqual(ev, { type: 'hold' });
  assert.deepEqual(moveGesture(g, 360 + G.swipePx + 1, 1195), { type: 'swipe', dir: 1 });
});

test('turnos de ataque: uno cada vez y pausa antes del siguiente', () => {
  const d = createDirector();
  assert.equal(requestTurn(d, 1, 0), true);
  assert.equal(requestTurn(d, 2, 10), false);
  releaseTurn(d, 2, 20);
  assert.equal(d.holder, 1, 'solo el que lo tiene puede soltarlo');
  releaseTurn(d, 1, 100);
  assert.equal(requestTurn(d, 2, 100 + GAME_CONFIG.director.gapMs - 1), false);
  assert.equal(requestTurn(d, 2, 100 + GAME_CONFIG.director.gapMs), true);
  noteMelee(d, 1000);
  assert.equal(meleeAllowed(d, 1000 + GAME_CONFIG.director.meleeSpacingMs - 1), false);
  assert.equal(meleeAllowed(d, 1000 + GAME_CONFIG.director.meleeSpacingMs), true);
});

function memStore(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test('guardado: punto de control y desbloqueo del fusil (una sola vez)', () => {
  const st = memStore();
  assert.deepEqual(loadSave(st), emptySave());
  const cp: Checkpoint = { stage: 'van', wave: 0, hp: 80, score: 1000, kills: 20, arsenal: snapshotArsenal(createArsenal()), rewards: ['capacity'], label: 'Furgón volcado', wallet: { coins: 12, bought: {} }, difficulty: 'normal' };
  saveCheckpoint(cp, st);
  assert.equal(loadSave(st).checkpoint?.label, 'Furgón volcado');
  assert.ok(st.data.has(SAVE_KEY) && !st.data.has(LEGACY_SAVE_KEY), 'escribe solo el guardado v2');
  assert.equal(unlockRifle(st), true);
  assert.equal(unlockRifle(st), false, 'se registra una sola vez');
  clearCheckpoint(st);
  assert.equal(loadSave(st).checkpoint, null);
  assert.equal(loadSave(st).unlocks.rifle, true, 'el desbloqueo persiste');
  recordCompletion(st);
  assert.equal(loadSave(st).completions, 1);
  st.setItem(SAVE_KEY, '{roto');
  assert.deepEqual(loadSave(st), emptySave());
});

test('guardado: migración segura desde la 0.7 (punto antiguo descartado, desbloqueos conservados)', () => {
  const st = memStore();
  const old = { version: 1, checkpoint: { stage: 'patio', wave: 4, hp: 80, score: 900, kills: 30, arsenal: snapshotArsenal(createArsenal()), rewards: ['capacity'], label: 'Patio · antes del jefe' }, unlocks: { rifle: true }, bossDefeats: 2, completions: 1 };
  st.setItem(LEGACY_SAVE_KEY, JSON.stringify(old));
  const d = loadSave(st);
  assert.equal(d.version, 2);
  assert.equal(d.checkpoint, null, 'el patio ya no está en la ruta activa');
  assert.equal(d.unlocks.rifle, true);
  assert.equal(d.bossDefeats, 2);
  assert.equal(d.completions, 1);
  assert.equal(st.data.get(LEGACY_SAVE_KEY), JSON.stringify(old), 'el guardado v1 no se toca');
  // Un punto de control v2 incoherente también se descarta.
  st.setItem(SAVE_KEY, JSON.stringify({ ...old, version: 2, checkpoint: { ...old.checkpoint, stage: 'car', wave: -1 } }));
  assert.equal(loadSave(st).checkpoint, null);
  // Fin de fase: oleada «siguiente» (fuera de rango por arriba) es válida.
  st.setItem(SAVE_KEY, JSON.stringify({ ...old, version: 2, checkpoint: { ...old.checkpoint, stage: 'wall', wave: 3, label: 'Umbral del almacén' } }));
  assert.equal(loadSave(st).checkpoint?.label, 'Umbral del almacén');
});

test('globos: cada recompensa se cobra una sola vez; si cae, la mejora vuelve a ofrecerse', () => {
  const t = createRewardTrack();
  assert.equal(offer(t, 'capacity'), true);
  assert.equal(offer(t, 'explosive'), false, 'uno cada vez');
  assert.equal(claim(t), 'capacity');
  assert.equal(claim(t), null);
  assert.equal(offer(t, 'capacity'), false, 'ya cobrada');
  offer(t, 'explosive');
  assert.equal(stepBalloon(t, GAME_CONFIG.balloon.fallMs), 'explosive');
  assert.equal(pendingRetry(t), 'explosive');
  assert.equal(offer(t, 'explosive'), true);
  assert.equal(pendingRetry(t), null);
});

test('0.10 El Encargado: ciclo asomarse → preparar → soltar → completar → agacharse y solo dañable a la vista', async () => {
  const { foremanNext, foremanExposed, staffBatchSize, planStaffBatch } = await import('../src/game/systems/foreman.ts');
  const seen: string[] = [];
  let ph: Parameters<typeof foremanNext>[0] = 'hidden';
  for (let i = 0; i < 7; i++) {
    seen.push(ph);
    ph = foremanNext(ph);
  }
  assert.deepEqual(seen, ['hidden', 'peek', 'rise', 'prep', 'release', 'follow', 'crouch']);
  assert.equal(ph, 'hidden', 'el ciclo se cierra');
  assert.equal(foremanNext('intro'), 'crouch');
  assert.equal(foremanExposed('hidden'), false);
  for (const p of ['peek', 'rise', 'prep', 'release', 'follow', 'crouch'] as const) assert.ok(foremanExposed(p), p);
  // Un solo «release» por ciclo: la herramienta sale una vez.
  assert.equal(seen.filter((p) => p === 'release').length, 1);
  // 0.11.1 · Refuerzos en tandas: 1 → 2 → 3 por tiempo de combate (umbrales configurables).
  const F0 = GAME_CONFIG.foreman;
  assert.deepEqual(F0.batchAtMs, [F0.expectedMs / 3, (F0.expectedMs * 2) / 3], 'tercios del combate previsto');
  assert.equal(staffBatchSize(0, F0.batchAtMs), 1);
  assert.equal(staffBatchSize(F0.batchAtMs[0] - 1, F0.batchAtMs), 1);
  assert.equal(staffBatchSize(F0.batchAtMs[0], F0.batchAtMs), 2);
  assert.equal(staffBatchSize(F0.batchAtMs[1], F0.batchAtMs), 3);
  // Reparto por los accesos (alterna tipo y lado), nunca parte una tanda que no cabe.
  assert.deepEqual(planStaffBatch(0, 1, 0, 4, 0.9, 0.5), [{ kind: 'worker', lane: -0.9 }]);
  assert.deepEqual(planStaffBatch(1, 2, 0, 4, 0.9, 0.5), [{ kind: 'clerk', lane: 0.9 }, { kind: 'worker', lane: -0.9 }]);
  assert.deepEqual(planStaffBatch(4, 3, 1, 4, 0.9, 0.5)!.map((p) => p.lane), [-0.9, 0.9, -0.5]);
  assert.equal(planStaffBatch(0, 3, 2, 4, 0.9, 0.5), null, 'no cabe: se retrasa');
  assert.ok(F0.maxStaff >= 3, 'cabe una tanda de tres');
  // Tiempos: aviso legible antes de cada lanzamiento y ventana de exposición razonable.
  const F = GAME_CONFIG.foreman;
  assert.ok(F.prepEnragedMs >= 600 && F.prepMs >= F.prepEnragedMs, 'el aviso nunca es demasiado corto');
  const exposed = F.peekMs + F.riseMs + F.prepMs + F.releaseMs + F.followMs + F.crouchMs;
  assert.ok(exposed >= 2000 && exposed <= 3500, `ventana de daño ${exposed} ms`);
  assert.ok(F.maxStaff <= 4, 'acumulación limitada');
  assert.ok(Math.abs(F.lane) >= 0.4, 'el cajón a un lado: centro despejado');
  // Poses y objetos del arte.
  const poses = Object.keys(FOREMAN_FRAMES.foreman.poses).sort();
  assert.deepEqual(poses, ['alert', 'crouch', 'follow', 'hit', 'kneel', 'peek', 'prep', 'release', 'rise']);
});

test('0.12 fases: carretera y almacén = Fase 1, bosque = Fase 2; recursos en public/assets/{comun,fase1,fase2}', async () => {
  const { PHASES, phaseOf, FASE1, FASE2 } = await import('../src/game/mission.ts');
  assert.deepEqual(PHASES.map((p) => p.id), [1, 2]);
  assert.deepEqual(FASE1.map((s) => s.id), ['car', 'container', 'van', 'wall', 'warehouse']);
  assert.deepEqual(FASE2.map((s) => s.id), ['trail', 'pines', 'stream', 'pass', 'descent', 'village']);
  assert.deepEqual(ALL_STAGES.map((s) => s.id), [...FASE1, ...FASE2].map((s) => s.id));
  for (const s of FASE1) assert.equal(phaseOf(s.id), 1);
  for (const s of FASE2) assert.equal(phaseOf(s.id), 2);
  const fs = await import('node:fs');
  const boot = fs.readFileSync('src/game/scenes/BootScene.ts', 'utf8');
  const paths = [...boot.matchAll(/this\.load\.image\([^,]+,\s*[`'"]([^`'"]+)[`'"]/g)].map((m) => m[1]);
  // 0.13: el Bonus Track (puesto de feria) es común a todas las transiciones: public/assets/bonus.
  // 0.15: el arte propio de las misiones opcionales va en public/assets/misiones.
  const ok = /^(comun|fase1|fase2|bonus|misiones)\//;
  assert.ok(paths.length > 10 && paths.every((p) => ok.test(p)), paths.filter((p) => !ok.test(p)).join(', '));
  assert.ok(!fs.existsSync('src/game/data/legacyStages.ts') && !fs.existsSync('src/game/entities/Boss.ts'), 'sin código de la 0.7');
});
