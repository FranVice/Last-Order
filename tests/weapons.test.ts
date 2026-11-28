import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import {
  createArsenal,
  tryFire,
  unlockSmg,
  startReload,
  tickArsenal,
  switchGun,
  canKnife,
  spendKnife,
  addReserve,
  resetActions,
  shotgunFalloff,
  pelletPoints,
  knifeTarget,
  reloadProgress,
} from '../src/game/systems/weapons.ts';
import { makeRng } from '../src/game/systems/waves.ts';

const WC = GAME_CONFIG.weapons;

test('pistola: cargador, cadencia y disparo en vacío', () => {
  const a = createArsenal();
  assert.equal(a.active, 'pistol');
  let t = 0;
  for (let i = 0; i < WC.pistol.magazine; i++) {
    assert.equal(tryFire(a, t), 'fired');
    assert.equal(tryFire(a, t + 1), 'cooldown');
    t += WC.pistol.fireCooldownMs;
  }
  assert.equal(a.guns.pistol.mag, 0);
  assert.equal(tryFire(a, t), 'empty');
});

test('recarga: transfiere una sola vez y respeta la reserva', () => {
  const a = createArsenal();
  a.guns.pistol.mag = 2;
  a.guns.pistol.reserve = 4;
  assert.equal(startReload(a, 0), true);
  assert.equal(startReload(a, 10), false, 'no se encadena otra recarga');
  assert.equal(tryFire(a, 50), 'reloading');
  assert.equal(tickArsenal(a, WC.pistol.reloadMs - 1), null);
  assert.ok((reloadProgress(a, WC.pistol.reloadMs / 2) ?? 0) > 0.4);
  assert.equal(tickArsenal(a, WC.pistol.reloadMs), 'pistol');
  assert.deepEqual(a.guns.pistol, { mag: 6, reserve: 0 });
  assert.equal(tickArsenal(a, WC.pistol.reloadMs + 500), null, 'no transfiere dos veces');
  assert.deepEqual(a.guns.pistol, { mag: 6, reserve: 0 });
  assert.equal(startReload(a, 2000), false, 'sin reserva no recarga');
});

test('recarga: no procede con el cargador lleno', () => {
  const a = createArsenal();
  assert.equal(startReload(a, 0), false);
});

test('cambiar de arma a mitad de recarga la cancela sin transferir', () => {
  const a = createArsenal();
  a.guns.pistol.mag = 1;
  const reserve = a.guns.pistol.reserve;
  startReload(a, 0);
  assert.equal(switchGun(a, 300), 'shotgun');
  assert.equal(a.reload, null);
  assert.equal(tickArsenal(a, 5000), null);
  assert.deepEqual(a.guns.pistol, { mag: 1, reserve });
  assert.equal(tryFire(a, 300 + WC.switchMs - 1), 'switching');
  assert.equal(tryFire(a, 300 + WC.switchMs), 'fired');
  assert.equal(a.guns.shotgun.mag, WC.shotgun.magazine - 1);
});

test('escopeta: menor cadencia y daño que cae con la distancia', () => {
  const a = createArsenal();
  switchGun(a, 0, 'shotgun');
  const t = WC.switchMs;
  assert.equal(tryFire(a, t), 'fired');
  assert.equal(tryFire(a, t + WC.pistol.fireCooldownMs), 'cooldown');
  assert.equal(tryFire(a, t + WC.shotgun.fireCooldownMs), 'fired');
  assert.equal(shotgunFalloff(3), 1);
  assert.ok(shotgunFalloff(14) < 1 && shotgunFalloff(14) > WC.shotgun.minFactor);
  assert.equal(shotgunFalloff(60), WC.shotgun.minFactor);
});

test('escopeta: perdigones repartidos dentro de la dispersión', () => {
  const pts = pelletPoints(300, 500, makeRng(1));
  assert.equal(pts.length, WC.shotgun.pellets);
  for (const p of pts) assert.ok(Math.hypot(p.x - 300, p.y - 500) <= WC.shotgun.spreadPx * 1.2);
  const spreadX = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  assert.ok(spreadX > WC.shotgun.spreadPx, 'la dispersión es visible');
});

test('cuchillo: solo alcanza de cerca, prioriza al más cercano y tiene recuperación', () => {
  const targets = [
    { id: 1, distance: 2.8, alive: true },
    { id: 2, distance: 2.0, alive: true },
    { id: 3, distance: 1.0, alive: false },
    { id: 4, distance: 9, alive: true },
  ];
  assert.equal(knifeTarget(targets)?.id, 2);
  assert.equal(knifeTarget([{ id: 4, distance: WC.knife.range + 0.1, alive: true }]), null);
  const a = createArsenal();
  a.guns.pistol.mag = 0;
  a.guns.pistol.reserve = 0;
  assert.equal(canKnife(a, 0), true, 'sin munición sigue disponible');
  spendKnife(a, 0, false);
  assert.equal(canKnife(a, WC.knife.missRecoveryMs - 1), false);
  assert.equal(canKnife(a, WC.knife.missRecoveryMs), true);
  spendKnife(a, 1000, true);
  assert.equal(canKnife(a, 1000 + WC.knife.hitCooldownMs), true);
});

test('reserva con máximo y limpieza de acciones pendientes', () => {
  const a = createArsenal();
  assert.equal(addReserve(a, 'pistol', 999), WC.pistol.maxReserve - WC.pistol.reserve);
  a.guns.pistol.mag = 0;
  startReload(a, 0);
  spendKnife(a, 0, false);
  resetActions(a);
  assert.equal(a.reload, null);
  assert.equal(canKnife(a, 0), true);
  assert.equal(tryFire(a, 0), 'empty');
});

test('metralleta: se desbloquea una sola vez y conserva su munición al cambiar', () => {
  const a = createArsenal();
  assert.equal(switchGun(a, 0, 'smg'), 'pistol');
  unlockSmg(a, 0);
  assert.equal(a.active, 'smg');
  assert.equal(tryFire(a, WC.switchMs), 'fired');
  assert.equal(tryFire(a, WC.switchMs + WC.smg.fireCooldownMs), 'fired');
  unlockSmg(a, 600);
  assert.equal(a.guns.smg.mag, WC.smg.magazine - 2);
  assert.equal(switchGun(a, 600), 'pistol');
  assert.equal(switchGun(a, 900), 'shotgun');
  assert.equal(switchGun(a, 1200), 'smg');
  assert.equal(a.guns.smg.mag, WC.smg.magazine - 2);
});
