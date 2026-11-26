import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { project, groundDistanceAt } from '../src/game/systems/perspective.ts';
import { planWave, waveCount, spawnInterval, kindShares } from '../src/game/systems/waves.ts';
import { resolveShot, hurtPlayer, canFire, type Target } from '../src/game/systems/combat.ts';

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
  assert.ok(planWave(3).spawns.some((s) => s.kind === 'brute'));
  const s = kindShares(10);
  assert.ok(Math.abs(s.walker + s.runner + s.brute - 1) < 1e-9);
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
  assert.equal(r?.damage, GAME_CONFIG.player.headDamage);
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

test('arma: cadencia mínima', () => {
  assert.equal(canFire(0, GAME_CONFIG.player.fireCooldownMs - 1), false);
  assert.equal(canFire(0, GAME_CONFIG.player.fireCooldownMs), true);
});
