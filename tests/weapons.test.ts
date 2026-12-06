import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import {
  createArsenal,
  tryFire,
  startReload,
  tickArsenal,
  switchGun,
  canMelee,
  spendMelee,
  addReserve,
  resetActions,
  shotgunFalloff,
  pelletPoints,
  knifeTarget,
  meleeTargets,
  reloadProgress,
  unlockGun,
  upgradeCapacity,
  upgradeExplosive,
  magazineOf,
  lowAmmo,
  splashDamage,
  giveAxe,
  swapMelee,
  snapshotArsenal,
  restoreArsenal,
  nextGun,
} from '../src/game/systems/weapons.ts';

/** Generador pseudoaleatorio pequeño (mulberry32) para pruebas deterministas. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WC = GAME_CONFIG.weapons;

test('pistola: empieza con 15 balas por cargador, cadencia y disparo en vacío', () => {
  const a = createArsenal();
  assert.equal(a.active, 'pistol');
  assert.equal(WC.pistol.magazine, 15);
  assert.equal(a.guns.pistol.mag, 15);
  assert.equal(WC.shotgun.magazine, 10, 'escopeta: 10 cartuchos');
  assert.equal(WC.rifle.magazine, 50, 'fusil: 50 balas');
  let t = 0;
  for (let i = 0; i < 15; i++) {
    assert.equal(tryFire(a, t), 'fired');
    assert.equal(tryFire(a, t + 1), 'cooldown');
    t += WC.pistol.fireCooldownMs;
  }
  assert.equal(a.guns.pistol.mag, 0);
  assert.equal(tryFire(a, t), 'empty');
});

test('recarga manual: transfiere una sola vez y respeta la reserva', () => {
  const a = createArsenal();
  a.guns.pistol.mag = 2;
  a.guns.pistol.reserve = 2;
  assert.equal(startReload(a, 0), true);
  assert.equal(startReload(a, 10), false, 'no se encadena otra recarga');
  assert.equal(tryFire(a, 50), 'reloading');
  assert.equal(tickArsenal(a, WC.pistol.reloadMs - 1), null);
  assert.ok((reloadProgress(a, WC.pistol.reloadMs / 2) ?? 0) > 0.4);
  assert.equal(tickArsenal(a, WC.pistol.reloadMs), 'pistol');
  assert.deepEqual(a.guns.pistol, { mag: 4, reserve: 0 });
  assert.equal(tickArsenal(a, WC.pistol.reloadMs + 500), null, 'no transfiere dos veces');
  assert.equal(startReload(a, 2000), false, 'sin reserva no recarga');
});

test('mejora de capacidad: el contador sube a 20, se aplica una vez y se mantiene al recargar', () => {
  const a = createArsenal();
  a.guns.pistol.mag = 3;
  assert.equal(upgradeCapacity(a), true);
  assert.equal(magazineOf(a, 'pistol'), WC.pistol.upgradedMagazine);
  assert.equal(a.guns.pistol.mag, 3 + (WC.pistol.upgradedMagazine - WC.pistol.magazine));
  assert.equal(upgradeCapacity(a), false, 'una sola vez');
  a.guns.pistol.mag = 0;
  startReload(a, 0);
  tickArsenal(a, WC.pistol.reloadMs);
  assert.equal(a.guns.pistol.mag, WC.pistol.upgradedMagazine, 'recarga hasta la nueva capacidad');
});

test('disparos explosivos: una sola vez y daño de onda decreciente con la distancia', () => {
  const a = createArsenal();
  assert.equal(upgradeExplosive(a), true);
  assert.equal(upgradeExplosive(a), false);
  assert.ok(splashDamage(0) > splashDamage(1));
  assert.ok(splashDamage(1) > 0);
  assert.equal(splashDamage(WC.pistol.explosiveRadiusM + 0.1), 0);
});

test('poca munición: aviso con un tercio del cargador o vacío (y con reserva)', () => {
  const a = createArsenal();
  assert.equal(lowAmmo(a), false);
  a.guns.pistol.mag = 1;
  assert.equal(lowAmmo(a), true);
  a.guns.pistol.reserve = 0;
  assert.equal(lowAmmo(a), false, 'sin reserva no hay nada que recargar');
});

test('cambiar de arma a mitad de recarga la cancela sin transferir', () => {
  const a = createArsenal();
  unlockGun(a, 'shotgun', 0, false);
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

test('armas bloqueadas: no se puede cambiar a ellas', () => {
  const a = createArsenal();
  assert.equal(switchGun(a, 0, 'shotgun'), 'pistol');
  assert.equal(switchGun(a, 0, 'rifle'), 'pistol');
  assert.equal(nextGun(a), 'pistol');
});

test('escopeta: menor cadencia y daño que cae con la distancia', () => {
  const a = createArsenal();
  unlockGun(a, 'shotgun', 0, true);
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

test('fusil: ráfaga de 3 por toque, desbloqueo único y cambio cíclico', () => {
  const a = createArsenal();
  assert.equal(unlockGun(a, 'rifle', 0, true), true);
  assert.equal(unlockGun(a, 'rifle', 0, true), false, 'una sola vez');
  assert.equal(a.active, 'rifle');
  assert.equal(tryFire(a, WC.switchMs), 'fired');
  assert.equal(a.lastRounds, 3);
  assert.equal(a.guns.rifle.mag, WC.rifle.magazine - 3);
  a.guns.rifle.mag = 2;
  assert.equal(tryFire(a, 5000), 'fired');
  assert.equal(a.lastRounds, 2, 'la ráfaga se corta si no quedan balas');
  assert.equal(switchGun(a, 6000), 'pistol');
  assert.equal(switchGun(a, 6500), 'rifle');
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
  assert.equal(canMelee(a, 0), true, 'sin munición sigue disponible');
  spendMelee(a, 0, false);
  assert.equal(canMelee(a, WC.knife.missRecoveryMs - 1), false);
  assert.equal(canMelee(a, WC.knife.missRecoveryMs), true);
});

test('hacha: más daño, alcanza a dos, recuperación más larga y alterna con el cuchillo', () => {
  const a = createArsenal();
  assert.equal(swapMelee(a), 'knife', 'sin hacha no cambia');
  assert.equal(giveAxe(a), true);
  assert.equal(a.melee, 'axe');
  assert.ok(WC.axe.damage > WC.knife.damage);
  const ts = [{ id: 1, distance: 2, alive: true }, { id: 2, distance: 2.5, alive: true }, { id: 3, distance: 2.6, alive: true }];
  assert.equal(meleeTargets(ts, WC.axe.range, WC.axe.targets).length, 2);
  spendMelee(a, 0, true);
  assert.equal(canMelee(a, WC.axe.windupMs + WC.axe.hitCooldownMs - 1), false);
  assert.equal(swapMelee(a), 'knife');
  assert.equal(swapMelee(a), 'axe');
});

test('cuerpo a cuerpo: prioriza la embestida más avanzada', () => {
  const ts = [{ id: 1, distance: 1.9, alive: true, p: 0.2 }, { id: 2, distance: 2.4, alive: true, p: 0.9 }];
  assert.equal(meleeTargets(ts, 3, 1, (t) => t.p)[0].id, 2);
});

test('reserva con máximo y limpieza de acciones pendientes', () => {
  const a = createArsenal();
  assert.equal(addReserve(a, 'pistol', 999), WC.pistol.maxReserve - WC.pistol.reserve);
  assert.equal(addReserve(a, 'shotgun', 5), 0, 'arma bloqueada: no suma');
  a.guns.pistol.mag = 0;
  startReload(a, 0);
  spendMelee(a, 0, false);
  resetActions(a);
  assert.equal(a.reload, null);
  assert.equal(canMelee(a, 0), true);
  assert.equal(tryFire(a, 0), 'empty');
});

test('punto de control: el arsenal se guarda y se restablece con sus mejoras', () => {
  const a = createArsenal();
  unlockGun(a, 'shotgun', 0, false);
  upgradeCapacity(a);
  upgradeExplosive(a);
  giveAxe(a);
  a.guns.pistol.mag = 7;
  const snap = JSON.parse(JSON.stringify(snapshotArsenal(a)));
  const b = restoreArsenal(snap);
  assert.deepEqual(b.upgrades, { capacity: true, explosive: true, mgMag: false });
  assert.equal(b.unlocked.shotgun, true);
  assert.equal(b.unlocked.rifle, false);
  assert.equal(b.guns.pistol.mag, 7);
  assert.equal(b.melee, 'axe');
  // Datos corruptos: valores seguros.
  const c = restoreArsenal({ guns: { pistol: { mag: 99, reserve: -4 } } } as never);
  assert.equal(c.guns.pistol.mag, WC.pistol.magazine);
  assert.equal(c.guns.pistol.reserve, 0);
});
