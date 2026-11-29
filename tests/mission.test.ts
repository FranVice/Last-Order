import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { project, setView, setCameraX, parallaxFactor } from '../src/game/systems/perspective.ts';
import { STAGES, FIRST_INFECTED, BOSS_WAVE, getStage, nextStage } from '../src/game/mission.ts';
import { beginGesture, moveGesture, tickGesture, endGesture } from '../src/game/systems/gesture.ts';
import { createAim, addShotFatigue, recoverAim, swayAmplitude, swayOffset, woundFactor } from '../src/game/systems/aim.ts';
import { createDirector, requestTurn, releaseTurn, meleeAllowed, noteMelee } from '../src/game/systems/director.ts';
import { emptySave, loadSave, saveCheckpoint, clearCheckpoint, unlockRifle, recordCompletion, type StorageLike, type Checkpoint } from '../src/game/systems/save.ts';
import { createRewardTrack, offer, claim, stepBalloon, pendingRetry } from '../src/game/systems/rewards.ts';
import { createArsenal, snapshotArsenal } from '../src/game/systems/weapons.ts';

const G = GAME_CONFIG.gesture;

test('misión: orden carretera → salón → dormitorio → patio con el jefe al final', () => {
  assert.deepEqual(STAGES.map((s) => s.id), ['road', 'salon', 'bedroom', 'patio']);
  assert.equal(nextStage('road')?.id, 'salon');
  assert.equal(nextStage('patio'), null);
  const patio = getStage('patio');
  assert.equal(BOSS_WAVE, patio.waves.length - 1);
  assert.equal(patio.waves[BOSS_WAVE].spawns[0].kind, 'boss');
});

test('misión: la carretera empieza con un solo infectado donde estaba la silueta', () => {
  setView();
  setCameraX(0);
  const road = getStage('road');
  assert.equal(road.waves[0].spawns.length, 1);
  assert.deepEqual(road.waves[0].spawns[0], FIRST_INFECTED);
  const p = project(FIRST_INFECTED.distance!, FIRST_INFECTED.lane);
  assert.ok(Math.abs(p.x - 300) < 12, `x=${p.x}`);
  assert.ok(Math.abs(p.y - 660) < 8, `y=${p.y}`);
});

test('misión: salón con dos infectados mayores; dormitorio con el de la cama; patio con saltadores, ácido y combinación', () => {
  const salon = getStage('salon').waves.flatMap((w) => w.spawns);
  assert.equal(salon.filter((s) => s.kind === 'elder').length, 2);
  assert.equal(getStage('bedroom').waves[0].spawns[0].kind, 'sleeper');
  const pw = getStage('patio').waves;
  assert.ok(pw[0].spawns.every((s) => s.kind === 'walker'), 'empieza con infectados normales');
  const first = (k: string) => pw.findIndex((w) => w.spawns.some((s) => s.kind === k));
  assert.ok(first('leaper') < first('spitter'), 'primero saltadores, luego ácido');
  const combo = pw.findIndex((w) => w.spawns.some((s) => s.kind === 'leaper') && w.spawns.some((s) => s.kind === 'spitter'));
  assert.ok(combo > first('spitter') && combo < BOSS_WAVE, 'combina ambos antes del jefe');
});

test('misión: globos de mejora antes o durante el patio y armas en orden', () => {
  const balloons = STAGES.flatMap((s) => s.waves.filter((w) => w.balloon).map((w) => [s.id, w.balloon]));
  assert.deepEqual(balloons.map((b) => b[1]), ['capacity', 'explosive', 'supply']);
  assert.equal(balloons[1][0], 'patio');
  const grants = STAGES.flatMap((s) => s.waves.filter((w) => w.grant).map((w) => w.grant));
  assert.deepEqual(grants, ['shotgun', 'axe']);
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

test('mirilla: el cansancio y las heridas la desestabilizan de forma graduada y se recupera a cubierto', () => {
  const a = createAim();
  assert.equal(swayAmplitude(a, 100), 0);
  addShotFatigue(a, 5);
  const tired = swayAmplitude(a, 100);
  assert.ok(tired > 0 && tired <= GAME_CONFIG.aim.fatiguePx);
  assert.ok(swayAmplitude(a, 20) > tired, 'las heridas suman');
  assert.ok(woundFactor(10) <= 1);
  assert.ok(swayAmplitude(a, 1) <= GAME_CONFIG.aim.fatiguePx + GAME_CONFIG.aim.woundPx, 'nunca impide apuntar');
  const o = swayOffset(a, 20, 1234);
  assert.ok(Math.hypot(o.x, o.y) <= swayAmplitude(a, 20) * 1.5);
  recoverAim(a, 2000, true);
  assert.equal(a.fatigue, 0);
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
  const cp: Checkpoint = { stage: 'patio', wave: BOSS_WAVE, hp: 80, score: 1000, kills: 20, arsenal: snapshotArsenal(createArsenal()), rewards: ['capacity'], label: 'Patio · antes del jefe' };
  saveCheckpoint(cp, st);
  assert.equal(loadSave(st).checkpoint?.label, 'Patio · antes del jefe');
  assert.equal(unlockRifle(st), true);
  assert.equal(unlockRifle(st), false, 'se registra una sola vez');
  clearCheckpoint(st);
  assert.equal(loadSave(st).checkpoint, null);
  assert.equal(loadSave(st).unlocks.rifle, true, 'el desbloqueo persiste');
  recordCompletion(st);
  assert.equal(loadSave(st).completions, 1);
  st.setItem('lastorder.save.v1', '{roto');
  assert.deepEqual(loadSave(st), emptySave());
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
