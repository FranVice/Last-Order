import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import {
  REX_STATES,
  autoCheck,
  bruise,
  command,
  cooldownLeft,
  cooldownMs,
  createRex,
  effectFor,
  nearThreats,
  noUpgrades,
  pickTargets,
  recall,
  restoreRex,
  rexReady,
  snapshotRex,
  stepRex,
  woundDamage,
  distractMs,
  type RexCandidate,
} from '../src/game/systems/rex.ts';
import { CATALOG, emptyWallet, itemStatus, purchase, rexUpgradesOf } from '../src/game/systems/economy.ts';
import { createArsenal } from '../src/game/systems/weapons.ts';

const RX = GAME_CONFIG.rex;
const c = (id: number, distance: number, o: Partial<RexCandidate> = {}): RexCandidate => ({ id, distance, alive: true, visible: true, threat: false, special: false, boss: false, ...o });

test('Rex: recorre IDLE → ALERT → RUN → JUMP → ATTACK → RETURN → RECOVERY → IDLE, con una sola mordida', () => {
  const rex = createRex(0);
  const up = noUpgrades();
  assert.equal(rex.state, 'idle');
  assert.ok(rexReady(rex, 0));
  const r = command(rex, 0, [c(1, 6)], 'manual', up);
  assert.ok(r.ok);
  const seen: string[] = ['idle', 'alert'];
  let impacts = 0;
  for (let t = 0; t <= 8000; t += 16) {
    const st = stepRex(rex, t);
    seen.push(...st.entered);
    if (st.impact) {
      impacts += 1;
      assert.deepEqual(st.impact, [1]);
      assert.equal(rex.state, 'attack');
    }
  }
  assert.equal(impacts, 1, 'la mordida sale una vez por intervención');
  assert.deepEqual(seen, ['idle', 'alert', 'run', 'jump', 'attack', 'return', 'recovery', 'idle']);
  assert.deepEqual([...new Set(seen)].sort(), [...REX_STATES].sort());
  assert.deepEqual(rex.targets, []);
});

test('Rex: un paso largo (pestaña en segundo plano) no se salta la mordida', () => {
  const rex = createRex(0);
  command(rex, 0, [c(7, 5)], 'manual', noUpgrades());
  const st = stepRex(rex, 60000);
  assert.deepEqual(st.impact, [7]);
  assert.equal(rex.state, 'idle');
});

test('Rex: recuperación compartida de 30 s (21 s con la mejora) que empieza con la orden', () => {
  const up = noUpgrades();
  assert.equal(cooldownMs(up), RX.cooldownMs);
  assert.equal(RX.cooldownMs, 30000);
  const rex = createRex(0);
  command(rex, 1000, [c(1, 5)], 'manual', up);
  for (let t = 1000; t < 9000; t += 16) stepRex(rex, t);
  assert.equal(rex.state, 'idle');
  // Ni manual ni automática mientras se recupera.
  assert.deepEqual(command(rex, 9000, [c(2, 5)], 'manual', up), { ok: false, reason: 'cooldown' });
  const many = [c(3, 3), c(4, 4), c(5, 5), c(6, 6)];
  assert.equal(autoCheck(rex, 9000, many, true, up)?.ok ?? false, false);
  assert.equal(cooldownLeft(rex, 9000), 31000 - 9000);
  assert.ok(rexReady(rex, 31000));
  const fast = { ...up, rexRecovery: true };
  assert.equal(cooldownMs(fast), RX.fastCooldownMs);
  assert.ok(RX.fastCooldownMs < RX.cooldownMs);
});

test('Rex: ocupado no acepta otra orden (sin ataques duplicados)', () => {
  const rex = createRex(0);
  command(rex, 0, [c(1, 5)], 'manual', noUpgrades());
  stepRex(rex, 300);
  assert.deepEqual(command(rex, 300, [c(1, 5)], 'manual', noUpgrades()), { ok: false, reason: 'busy' });
});

test('Rex: automático solo con cuatro o más amenazas cercanas y si está activado', () => {
  const up = noUpgrades();
  assert.equal(RX.autoThreshold, 4);
  const three = [c(1, 3), c(2, 5), c(3, 8)];
  const four = [...three, c(4, 10)];
  const farFour = [...three, c(4, RX.nearM + 5)];
  assert.equal(nearThreats(four), 4);
  assert.equal(autoCheck(createRex(0), 0, three, true, up), null);
  assert.equal(autoCheck(createRex(0), 0, farFour, true, up), null);
  assert.equal(autoCheck(createRex(0), 0, four, false, up), null, 'desactivado en Opciones');
  const r = autoCheck(createRex(0), 0, four, true, up);
  assert.ok(r?.ok);
  // Los cuervos no cuentan (Rex no los alcanza).
  const withCrows = [...three, c(9, 4, { airborne: true })];
  assert.equal(nearThreats(withCrows), 3);
});

test('Rex: objetivo = el peligroso más cercano; nunca muertos, ocultos ni voladores; jefes al final y solos', () => {
  const cands = [
    c(1, 4),
    c(2, 9, { threat: true }),
    c(3, 2, { alive: false }),
    c(4, 1.5, { visible: false }),
    c(5, 3, { airborne: true }),
    c(6, 3, { special: true }),
    c(7, 2, { boss: true, distractable: true }),
    c(8, RX.rangeM + 1, { threat: true }),
  ];
  assert.deepEqual(pickTargets(cands, 1), [2]);
  assert.deepEqual(pickTargets(cands, 2), [2, 1]);
  assert.deepEqual(pickTargets([c(7, 2, { boss: true, distractable: true }), c(1, 9)], 2), [1]);
  assert.deepEqual(pickTargets([c(7, 2, { boss: true, distractable: true })], 2), [7]);
  assert.deepEqual(pickTargets([c(7, 2, { boss: true, distractable: false })], 1), []);
  assert.deepEqual(pickTargets([], 1), []);
  assert.deepEqual(command(createRex(0), 0, [c(3, 2, { alive: false })], 'manual', noUpgrades()), { ok: false, reason: 'none' });
});

test('Rex: neutraliza al normal, hiere al especial y solo distrae al jefe', () => {
  const up = noUpgrades();
  assert.equal(effectFor({ boss: false, special: false }), 'neutralize');
  assert.equal(effectFor({ boss: false, special: true }), 'wound');
  assert.equal(effectFor({ boss: true, special: false }), 'distract');
  const brute = GAME_CONFIG.infected.brute.hp;
  assert.ok(woundDamage(brute, up) < brute, 'nunca mata de golpe a un especial sano');
  assert.ok(woundDamage(brute, { ...up, rexTactical: true }) > woundDamage(brute, up));
  assert.ok(distractMs({ ...up, rexTactical: true }) > distractMs(up));
});

test('Rex: «Ataque múltiple» alcanza a dos; el chaleco evita el contragolpe', () => {
  const up = { ...noUpgrades(), rexMulti: true };
  const r = command(createRex(0), 0, [c(1, 3), c(2, 4), c(3, 5)], 'manual', up);
  assert.ok(r.ok && r.targets.length === 2);
  const rex = createRex(0);
  command(rex, 0, [c(1, 3)], 'manual', noUpgrades());
  const before = rex.readyAt;
  assert.equal(bruise(rex, noUpgrades()), true);
  assert.equal(rex.readyAt, before + RX.bruisedExtraMs);
  const vest = createRex(0);
  command(vest, 0, [c(1, 3)], 'manual', { ...noUpgrades(), rexVest: true });
  const v0 = vest.readyAt;
  assert.equal(bruise(vest, { ...noUpgrades(), rexVest: true }), false);
  assert.equal(vest.readyAt, v0);
});

test('Rex: retirada en transiciones sin morder; la recuperación se conserva y se guarda', () => {
  const rex = createRex(0);
  command(rex, 0, [c(1, 5)], 'manual', noUpgrades());
  stepRex(rex, 500);
  recall(rex, 500);
  assert.equal(rex.state, 'idle');
  assert.equal(stepRex(rex, 5000).impact, undefined, 'sin mordida tras la retirada');
  const snap = snapshotRex(rex, 10000);
  assert.equal(snap.cooldownLeftMs, 20000);
  const back = restoreRex(snap, 0);
  assert.equal(cooldownLeft(back, 0), 20000);
  // Guardados antiguos o corruptos: Rex listo.
  assert.ok(rexReady(restoreRex(undefined, 0), 0));
  assert.ok(rexReady(restoreRex({ cooldownLeftMs: 'x' }, 0), 0));
  assert.ok(cooldownLeft(restoreRex({ cooldownLeftMs: 1e9 }, 0), 0) <= RX.cooldownMs + RX.bruisedExtraMs);
});

test('Rex: mejoras caras de nivel 2 (no en la Fase 1), una sola compra y fuera del arsenal', () => {
  const rexItems = CATALOG.filter((i) => i.group === 'rex');
  assert.equal(rexItems.length, 4);
  const cheapestWeapon = Math.min(...CATALOG.filter((i) => !i.group && i.tier === 2).map((i) => i.price));
  for (const item of rexItems) {
    assert.equal(item.tier, 2);
    assert.equal(item.limit, 1);
    assert.ok(item.price >= cheapestWeapon, `${item.id} es de las caras`);
  }
  const w = { ...emptyWallet(), coins: 5000 };
  const a = createArsenal();
  assert.equal(itemStatus(rexItems[0], w, a, 1).kind, 'locked');
  const r = purchase(w, a, 'rexVest', 2);
  assert.ok(r.ok);
  assert.equal(rexUpgradesOf(w).rexVest, true);
  assert.equal(rexUpgradesOf(w).rexMulti, false);
  assert.equal(purchase(w, a, 'rexVest', 2).ok, false, 'no se compra dos veces');
});
