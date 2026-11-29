import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { project, groundDistanceAt } from '../src/game/systems/perspective.ts';
import { planWave, waveCount, spawnInterval, kindShares } from '../src/game/systems/waves.ts';
import { resolveShot, hurtPlayer, type Target } from '../src/game/systems/combat.ts';

test('perspectiva: más cerca = más grande y más abajo', () => {
  const far = project(40, 0);
  const near = project(4, 0);
  assert.ok(near.pxPerMeter > far.pxPerMeter * 5);
  assert.ok(near.y > far.y);
  assert.ok(far.y > GAME_CONFIG.view.horizonY);
});

test('perspectiva: los infectados cercanos quedan dentro de la pantalla', () => {
  for (const d of [2, 4, 10, 25, 46]) {
    for (const lane of [-1, 1]) {
      const { x } = project(d, lane);
      assert.ok(x > 40 && x < GAME_CONFIG.width - 40, `d=${d} lane=${lane} x=${x}`);
    }
  }
});

test('perspectiva: suelo bajo un punto', () => {
  const p = project(10, 0);
  assert.ok(Math.abs((groundDistanceAt(p.y) ?? 0) - 10) < 1e-6);
  assert.equal(groundDistanceAt(GAME_CONFIG.view.horizonY - 10), null);
});

test('oleadas: crecen en número y cadencia', () => {
  assert.ok(waveCount(5) > waveCount(1));
  assert.ok(spawnInterval(6) < spawnInterval(1));
  assert.ok(spawnInterval(60) >= GAME_CONFIG.waves.minIntervalMs);
});

test('oleadas: la primera solo trae caminantes y luego entran los demás', () => {
  assert.ok(planWave(1).spawns.every((s) => s.kind === 'walker'));
  assert.ok(planWave(2).spawns.some((s) => s.kind === 'runner'));
  assert.ok(planWave(3).spawns.some((s) => s.kind === 'thrower'));
  assert.ok(planWave(3).spawns.every((s) => s.kind !== 'brute'));
  assert.ok(planWave(4).spawns.some((s) => s.kind === 'brute'));
  const s = kindShares(10);
  assert.ok(Math.abs(s.walker + s.runner + s.thrower + s.brute - 1) < 1e-9);
  assert.ok(s.walker > 0.25);
});

test('oleadas: deterministas y con carriles dentro de rango', () => {
  assert.deepEqual(planWave(4), planWave(4));
  for (const s of planWave(8).spawns) assert.ok(Math.abs(s.lane) <= GAME_CONFIG.spawn.laneSpread);
});

const t = (id: number, distance: number, x: number): Target => ({
  id,
  distance,
  alive: true,
  body: { x, y: 300, w: 100, h: 300 },
  head: { x: x + 30, y: 240, w: 40, h: 50 },
});

test('combate: el más cercano recibe el disparo', () => {
  const r = resolveShot([t(1, 20, 100), t(2, 5, 120)], 150, 400);
  assert.equal(r?.targetId, 2);
  assert.equal(r?.headshot, false);
});

test('combate: disparo a la cabeza hace más daño', () => {
  const r = resolveShot([t(1, 10, 100)], 150, 260);
  assert.equal(r?.headshot, true);
  assert.equal(r?.damage, GAME_CONFIG.weapons.pistol.headDamage);
});

test('combate: fallo y muertos ignorados', () => {
  assert.equal(resolveShot([t(1, 10, 100)], 600, 900), null);
  assert.equal(resolveShot([{ ...t(1, 10, 100), alive: false }], 150, 400), null);
});

test('jugador: daño con invulnerabilidad breve y sin bajar de cero', () => {
  const p = { hp: 20, lastHurtAt: -Infinity };
  assert.equal(hurtPlayer(p, 12, 1000), 12);
  assert.equal(hurtPlayer(p, 12, 1100), 0);
  assert.equal(hurtPlayer(p, 12, 2000), 8);
  assert.equal(p.hp, 0);
  assert.equal(hurtPlayer(p, 12, 5000), 0);
});


import { stepCover, isProtected, canShootFromCover, projectileDamage, type CoverState } from '../src/game/systems/cover.ts';

test('cobertura: transición gradual al mantener y al soltar', () => {
  const c: CoverState = { held: true, t: 0 };
  stepCover(c, GAME_CONFIG.cover.transitionMs / 2);
  assert.ok(c.t > 0.4 && c.t < 0.6);
  assert.equal(canShootFromCover(c), false);
  stepCover(c, GAME_CONFIG.cover.transitionMs);
  assert.equal(c.t, 1);
  assert.equal(isProtected(c), true);
  c.held = false;
  stepCover(c, GAME_CONFIG.cover.transitionMs * 2);
  assert.equal(c.t, 0);
  assert.equal(canShootFromCover(c), true);
});

test('cobertura: los objetos rebotan solo si ya está protegido', () => {
  assert.equal(projectileDamage({ held: false, t: 0 }), GAME_CONFIG.projectile.damage);
  assert.equal(projectileDamage({ held: true, t: 0.2 }), GAME_CONFIG.projectile.damage);
  assert.equal(projectileDamage({ held: true, t: 1 }), 0);
});


import { MISSION_1, MISSION_2, FIRST_INFECTED } from '../src/game/mission.ts';
const PATIO_REWARD_SCORES: readonly number[] = GAME_CONFIG.patio.rewardScores;

test('misión 1: primera oleada = un solo infectado en la posición de la silueta', () => {
  assert.equal(MISSION_1.waves[0].spawns.length, 1);
  assert.deepEqual(MISSION_1.waves[0].spawns[0], FIRST_INFECTED);
  const p = project(FIRST_INFECTED.distance!, FIRST_INFECTED.lane);
  // Pies de la silueta pintada en el panel 4: x≈300, y≈660.
  assert.ok(Math.abs(p.x - 300) < 12, `x=${p.x}`);
  assert.ok(Math.abs(p.y - 660) < 8, `y=${p.y}`);
});

test('misión 1: oleadas válidas, crecientes y con todos los tipos', () => {
  const kinds = new Set(MISSION_1.waves.flatMap((w) => w.spawns.map((s) => s.kind)));
  for (const k of ['walker', 'runner', 'thrower', 'brute']) assert.ok(kinds.has(k as never), k);
  for (const w of MISSION_1.waves) for (const s of w.spawns) assert.ok(Math.abs(s.lane) <= 1);
  assert.ok(MISSION_1.waves.at(-1)!.spawns.length > MISSION_1.waves[1].spawns.length);
});

test('patio: diez oleadas crecientes, con nuevos infectados y umbrales alcanzables', () => {
  assert.equal(MISSION_2.waves.length, 10);
  for (const [index, wave] of MISSION_2.waves.entries()) {
    if (index > 0) assert.ok(wave.spawns.length >= MISSION_2.waves[index - 1].spawns.length);
  }
  const spawns = MISSION_2.waves.flatMap((wave) => wave.spawns);
  for (const kind of ['elder', 'hopper', 'crow']) assert.ok(spawns.some((spawn) => spawn.kind === kind));
  const bodyScore = spawns.reduce((score, spawn) => score + GAME_CONFIG.infected[spawn.kind].score, 0);
  assert.ok(bodyScore > PATIO_REWARD_SCORES.at(-1)!);
  assert.ok(PATIO_REWARD_SCORES.every((score, index) => index === 0 || score > PATIO_REWARD_SCORES[index - 1]));
});
