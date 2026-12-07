import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import {
  CATALOG,
  coinsFor,
  emptyWallet,
  itemStatus,
  phaseOneCeiling,
  phaseOneFullMaxCoins,
  phaseOneMaxCoins,
  PHASE_ONE_TIER,
  PRICE_MARGIN,
  purchase,
  restoreWallet,
  TEST_TIER,
} from '../src/game/systems/economy.ts';
import {
  createArsenal,
  equipMod,
  grenadeDamage,
  hollowBodyDamage,
  magazineOf,
  nextAmmo,
  reloadMsOf,
  restoreArsenal,
  snapshotArsenal,
  takeRound,
  tryFire,
  unlockGun,
  spendGrenade,
  burstSpreadOf,
} from '../src/game/systems/weapons.ts';
import { loadSave, saveCheckpoint, recordCompletion, SAVE_KEY, type StorageLike, type Checkpoint } from '../src/game/systems/save.ts';

const WC = GAME_CONFIG.weapons;

function memStore(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test('monedas por baja: Normal 1/1/2/3/6 y Difícil paga más por lanzadores y Colosos', () => {
  assert.deepEqual(['walker', 'runner', 'thrower', 'brute'].map((k) => coinsFor(k as never, false, 'normal')), [1, 1, 2, 3]);
  assert.equal(coinsFor('brute', true, 'normal'), 6);
  assert.ok(coinsFor('thrower', false, 'hard') > coinsFor('thrower', false, 'normal'));
  assert.ok(coinsFor('brute', false, 'hard') > coinsFor('brute', false, 'normal'));
  assert.ok(coinsFor('brute', true, 'hard') > coinsFor('brute', true, 'normal'));
  assert.equal(coinsFor('walker', false, 'hard'), coinsFor('walker', false, 'normal'));
});

test('invariante de precios: ninguna compra cara se alcanza con lo que da la carretera (con margen)', () => {
  const normal = phaseOneMaxCoins('normal');
  const hard = phaseOneMaxCoins('hard');
  assert.equal(normal, 127, 'máximo Normal (54 caminantes, 36 corredores, 11 lanzadores, 1 coloso, 2 Colosos jefe)');
  assert.equal(hard, 148);
  const ceiling = phaseOneCeiling();
  assert.equal(ceiling, hard);
  for (const item of CATALOG.filter((i) => i.tier > PHASE_ONE_TIER)) {
    assert.ok(item.price >= Math.ceil(ceiling * PRICE_MARGIN), `${item.name} (${item.price}) debe superar ${ceiling} × ${PRICE_MARGIN}`);
  }
  // Con el almacén (0.9.1) se gana más, pero lo de nivel 2 sigue bloqueado por nivel hasta la Fase 2.
  assert.ok(phaseOneFullMaxCoins('normal') > normal);
  // El kit inicial sí se puede comprar en una partida normal si se ahorra.
  const kit = CATALOG.find((i) => i.id === 'hollow')!;
  assert.equal(kit.tier, PHASE_ONE_TIER);
  assert.ok(kit.price <= normal && kit.price >= 60, 'alcanzable, pero hay que ahorrar');
});

test('compra: nivel, requisitos, saldo, límite del kit inicial y atomicidad', () => {
  const a = createArsenal();
  const w = emptyWallet();
  w.coins = 500;
  // Sin fusil, el kit no se compra y nada cambia.
  const r0 = purchase(w, a, 'hollow', PHASE_ONE_TIER);
  assert.equal(r0.ok, false);
  assert.equal(w.coins, 500);
  unlockGun(a, 'rifle', 0, false);
  // Las caras están reservadas a puntos posteriores aunque sobre saldo.
  for (const item of CATALOG.filter((i) => i.tier > PHASE_ONE_TIER)) {
    assert.equal(itemStatus(item, w, a, PHASE_ONE_TIER).kind, 'locked', item.id);
    assert.equal(purchase(w, a, item.id, PHASE_ONE_TIER).ok, false);
  }
  assert.equal(w.coins, 500);
  const r1 = purchase(w, a, 'hollow', PHASE_ONE_TIER);
  assert.equal(r1.ok, true);
  assert.equal(w.coins, 425);
  assert.equal(a.special.hollow, 9);
  assert.equal(a.ammoType, 'hollow', 'queda equipado');
  // Doble toque / segunda compra: límite de un kit.
  const r2 = purchase(w, a, 'hollow', PHASE_ONE_TIER);
  assert.equal(r2.ok, false);
  assert.equal(w.coins, 425);
  assert.equal(a.special.hollow, 9);
  // Saldo insuficiente.
  const poor = emptyWallet();
  poor.coins = 74;
  const b = createArsenal();
  unlockGun(b, 'rifle', 0, false);
  const r3 = purchase(poor, b, 'hollow', PHASE_ONE_TIER);
  assert.equal(r3.ok, false);
  assert.equal(!r3.ok && r3.status.kind, 'short');
});

test('modo de prueba: todo el catálogo se compra y aplica su efecto', () => {
  const a = createArsenal();
  unlockGun(a, 'rifle', 0, false);
  const w = emptyWallet();
  w.coins = 5000;
  for (const id of ['grenade', 'grenade', 'explosiveKit', 'piercingKit', 'extMag', 'compensator', 'reloadKit', 'mg', 'mgMag'] as const) {
    assert.equal(purchase(w, a, id, TEST_TIER).ok, true, id);
  }
  assert.equal(a.grenades, 2);
  assert.equal(purchase(w, a, 'grenade', TEST_TIER).ok, false, 'máximo dos granadas');
  assert.equal(a.special.explosive, 6);
  assert.equal(a.special.piercing, 6);
  assert.ok(a.unlocked.mg);
  assert.equal(magazineOf(a, 'mg'), WC.mg.upgradedMagazine);
  assert.equal(a.equipped.length, 2, 'dos huecos de mejora');
  assert.ok(!equipMod(a, 'reloadKit', true), 'el tercero no cabe');
  assert.ok(equipMod(a, 'extMag', false));
  assert.ok(equipMod(a, 'reloadKit', true));
});

test('fusil: cargador ampliado (50→65, recarga más lenta), recarga rápida y compensador', () => {
  const a = createArsenal();
  unlockGun(a, 'rifle', 0, false);
  const base = reloadMsOf(a, 'rifle');
  a.mods.extMag = true;
  equipMod(a, 'extMag', true);
  assert.equal(magazineOf(a, 'rifle'), 65);
  assert.ok(reloadMsOf(a, 'rifle') > base);
  a.mods.reloadKit = true;
  equipMod(a, 'reloadKit', true);
  assert.ok(reloadMsOf(a, 'rifle') < WC.rifle.extMagMagazine * 1000);
  equipMod(a, 'extMag', false);
  assert.ok(reloadMsOf(a, 'rifle') < base, 'kit de recarga');
  assert.equal(magazineOf(a, 'rifle'), 50);
  a.mods.compensator = true;
  assert.equal(burstSpreadOf(a, 'rifle'), WC.rifle.spreadPx);
  equipMod(a, 'compensator', true);
  assert.ok(burstSpreadOf(a, 'rifle') < WC.rifle.spreadPx);
});

test('munición especial: se cuenta por bala disparada (también en ráfagas incompletas) y vuelve a normal al agotarse', () => {
  const a = createArsenal();
  unlockGun(a, 'rifle', 0, true);
  a.special.hollow = 4;
  a.ammoType = 'hollow';
  a.readyAt = 0;
  assert.equal(tryFire(a, 1000), 'fired');
  assert.equal(a.lastRounds, 3);
  const used = [takeRound(a, 'rifle'), takeRound(a, 'rifle'), takeRound(a, 'rifle')];
  assert.deepEqual(used.map((u) => u.type), ['hollow', 'hollow', 'hollow']);
  assert.equal(a.special.hollow, 1);
  // Ráfaga incompleta: 1 especial + 2 normales; el aviso de cambio sale con la última.
  const next = [takeRound(a, 'rifle'), takeRound(a, 'rifle'), takeRound(a, 'rifle')];
  assert.deepEqual(next.map((u) => u.type), ['hollow', 'normal', 'normal']);
  assert.equal(next[0].switched, true);
  assert.equal(a.ammoType, 'normal');
  assert.equal(a.special.hollow, 0);
  // La pistola nunca gasta especiales.
  a.special.piercing = 3;
  a.ammoType = 'piercing';
  assert.equal(takeRound(a, 'pistol').type, 'normal');
  assert.equal(a.special.piercing, 3);
  assert.equal(nextAmmo(a), 'normal');
});

test('punta hueca: más daño al cuerpo de caminantes y corredores, nada extra al Coloso', () => {
  assert.equal(hollowBodyDamage(1.3, 'walker', false), 1.3 * WC.special.hollowBodyMult);
  assert.equal(hollowBodyDamage(1.3, 'runner', false), 1.3 * WC.special.hollowBodyMult);
  assert.equal(hollowBodyDamage(1.3, 'brute', false), 1.3);
  assert.equal(hollowBodyDamage(1.3, 'brute', true), 1.3);
});

test('granada: máximo en el centro, cae hacia el borde, nada fuera; los Colosos reciben una parte', () => {
  const g = WC.grenade;
  assert.equal(grenadeDamage(0), g.centerDamage);
  assert.ok(grenadeDamage(g.radiusM * 0.5) < g.centerDamage && grenadeDamage(g.radiusM * 0.5) > g.edgeDamage);
  assert.equal(grenadeDamage(g.radiusM + 0.01), 0);
  assert.ok(grenadeDamage(0) >= GAME_CONFIG.infected.walker.hp, 'el centro abate a un caminante');
  assert.ok(grenadeDamage(0, true) < GAME_CONFIG.infected.brute.hp * GAME_CONFIG.colossus.hpMult, 'el Coloso sobrevive');
  const a = createArsenal();
  assert.equal(spendGrenade(a), false);
  a.grenades = 1;
  assert.equal(spendGrenade(a), true);
  assert.equal(a.grenades, 0);
});

test('guardado 0.9: saldo, compras, munición especial y mejoras en el punto de control; migración con saldo 0', () => {
  const st = memStore();
  const a = createArsenal();
  unlockGun(a, 'rifle', 0, false);
  const w = emptyWallet();
  w.coins = 90;
  purchase(w, a, 'hollow', PHASE_ONE_TIER);
  const cp: Checkpoint = { stage: 'wall', wave: 0, hp: 90, score: 0, kills: 0, arsenal: snapshotArsenal(a), rewards: [], label: 'Murete', wallet: w, difficulty: 'hard' };
  saveCheckpoint(cp, st);
  const back = loadSave(st).checkpoint!;
  assert.equal(back.wallet.coins, 15);
  assert.equal(back.wallet.bought.hollow, 1);
  assert.equal(back.difficulty, 'hard');
  const ra = restoreArsenal(back.arsenal);
  assert.equal(ra.special.hollow, 9);
  assert.equal(ra.ammoType, 'hollow');
  // Guardado anterior a la 0.9 (sin monedero ni dificultad): saldo 0, Normal, fusil conservado.
  const old = { version: 2, checkpoint: { stage: 'van', wave: 1, hp: 80, score: 5, kills: 3, arsenal: { active: 'pistol', unlocked: { pistol: true, shotgun: true, rifle: false }, upgrades: { capacity: true, explosive: false }, guns: { pistol: { mag: 5, reserve: 20 }, shotgun: { mag: 2, reserve: 4 }, rifle: { mag: 0, reserve: 0 } }, melee: 'knife', hasAxe: false }, rewards: [], label: 'Furgón volcado' }, unlocks: { rifle: true }, bossDefeats: 0, completions: 1 };
  st.setItem(SAVE_KEY, JSON.stringify(old));
  const m = loadSave(st);
  assert.deepEqual(m.checkpoint!.wallet, { coins: 0, bought: {} });
  assert.equal(m.checkpoint!.difficulty, 'normal');
  assert.equal(m.unlocks.rifle, true);
  const ma = restoreArsenal(m.checkpoint!.arsenal);
  assert.equal(ma.grenades, 0);
  assert.deepEqual(ma.special, { hollow: 0, explosive: 0, piercing: 0 });
  assert.equal(ma.unlocked.mg, false);
  // Datos corruptos del monedero: se corrigen.
  assert.deepEqual(restoreWallet({ coins: -5, bought: { hollow: 7 } as never }), { coins: 0, bought: { hollow: 1 } });
  // Fin de fase: saldo y equipo quedan para la Fase 2.
  recordCompletion(st, { wallet: w, arsenal: snapshotArsenal(a), difficulty: 'hard' });
  assert.equal(loadSave(st).carry?.wallet.coins, 15);
  assert.equal(loadSave(st).checkpoint, null);
});

test('0.9.1 aparición: salen al 80 % (no fantasmas), llegan al 100 % en menos de medio segundo y lejos apenas se funden', async () => {
  const { appearAlpha, APPEAR_FROM, APPEAR_MS } = await import('../src/game/systems/appear.ts');
  assert.ok(APPEAR_FROM >= 0.75 && APPEAR_FROM <= 0.85);
  assert.equal(appearAlpha(0, 0), APPEAR_FROM);
  assert.ok(APPEAR_MS <= 500);
  assert.equal(appearAlpha(APPEAR_MS, 0), 1);
  for (let t = 0; t < APPEAR_MS; t += 50) assert.ok(appearAlpha(t + 50, 0) >= appearAlpha(t, 0), 'sube sin saltos');
  assert.ok(appearAlpha(0, 1) >= 0.73, 'al fondo nunca baja de ~75 %');
  assert.ok(appearAlpha(APPEAR_MS, 1) >= 0.9);
});

// ---------- 0.13 · Venta ----------
import { SELL_FRACTION, SELL_LOTS, sell, sellQuote, sellStatus, unitBuyPrice } from '../src/game/systems/economy.ts';

test('venta: 30 % del precio unitario por lote, hacia abajo; nunca compensa comprar para vender', () => {
  assert.equal(SELL_FRACTION, 0.3);
  assert.deepEqual([...SELL_LOTS], [1, 10, 50, 100]);
  assert.equal(unitBuyPrice('hollow'), 75 / 9);
  assert.equal(sellQuote('hollow', 1), 2); // 2,5 → 2
  assert.equal(sellQuote('hollow', 10), 25);
  assert.equal(sellQuote('hollow', 9), 22); // 22,5 → 22
  assert.equal(sellQuote('explosive', 1), 10); // 35 × 0,3 = 10,5
  assert.equal(sellQuote('piercing', 6), 69);
  for (const k of ['hollow', 'explosive', 'piercing'] as const) {
    const kit = k === 'hollow' ? 9 : 6;
    assert.ok(sellQuote(k, kit) < unitBuyPrice(k) * kit, `${k}: sin arbitraje`);
  }
  assert.equal(sellQuote('hollow', 0), 0);
  assert.equal(sellQuote('hollow', 1.5), 0);
});

test('venta: atómica, no vende más de lo que hay ni lotes sin recompensa, y quita la selección agotada', () => {
  const a = createArsenal();
  const w = emptyWallet();
  a.special.hollow = 9;
  a.ammoType = 'hollow';
  assert.deepEqual(sellStatus(a, 'hollow', 10), { kind: 'short', have: 9 });
  const bad = sell(w, a, 'hollow', 10);
  assert.equal(bad.ok, false);
  assert.equal(a.special.hollow, 9);
  assert.equal(w.coins, 0);
  assert.deepEqual(sellStatus(a, 'explosive', 1), { kind: 'short', have: 0 });
  const ok = sell(w, a, 'hollow', 1);
  assert.deepEqual(ok, { ok: true, kind: 'hollow', n: 1, price: 2 });
  assert.equal(a.special.hollow, 8);
  assert.equal(w.coins, 2);
  sell(w, a, 'hollow', 8);
  assert.equal(a.special.hollow, 0);
  assert.equal(a.ammoType, 'normal', 'sin balas especiales, vuelve a la normal');
  assert.equal(w.coins, 2 + 20);
  assert.equal(sell(w, a, 'hollow', 1).ok, false);
  assert.equal(sellStatus(a, 'hollow', -3).kind, 'invalid');
});

test('0.13.1 · munición normal: lotes, tope de la reserva, saldo y sin venta', async () => {
  const { ammoQuote, ammoStatus, buyAmmo, AMMO_PRICE_PER_10 } = await import('../src/game/systems/economy.ts');
  const { createArsenal, unlockGun, gunSpec } = await import('../src/game/systems/weapons.ts');
  assert.equal(ammoQuote('pistol', 10), AMMO_PRICE_PER_10.pistol);
  assert.equal(ammoQuote('pistol', 1), 1, 'el lote se redondea hacia arriba');
  const a = createArsenal();
  const w = { ...emptyWallet(), coins: 100 };
  // Pistola: 45 de 90 → caben 45 aunque se pidan 100.
  const st = ammoStatus(w, a, 'pistol', 100);
  assert.equal(st.kind, 'buy');
  if (st.kind === 'buy') assert.equal(st.n, gunSpec('pistol').maxReserve - gunSpec('pistol').reserve);
  const r = buyAmmo(w, a, 'pistol', 100);
  assert.ok(r.ok);
  assert.equal(a.guns.pistol.reserve, gunSpec('pistol').maxReserve);
  assert.equal(w.coins, 100 - (r.ok ? r.price : 0));
  assert.equal(ammoStatus(w, a, 'pistol', 10).kind, 'full');
  // Arma sin desbloquear.
  assert.equal(ammoStatus(w, a, 'rifle', 10).kind, 'locked');
  unlockGun(a, 'rifle', 0, false);
  // Sin saldo: no cambia nada.
  const poor = { ...emptyWallet(), coins: 0 };
  const before = a.guns.rifle.reserve;
  const r2 = buyAmmo(poor, a, 'rifle', 50);
  assert.equal(r2.ok, false);
  assert.equal(a.guns.rifle.reserve, before);
  assert.equal(poor.coins, 0);
  assert.equal(ammoStatus(w, a, 'pistol', 0).kind, 'invalid');
});
