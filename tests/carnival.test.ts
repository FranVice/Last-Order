import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { HEAD_FRAMES, HEAD_IDS } from '../src/game/data/bonus/bonusFrames.ts';
import {
  BONUS_ROUTE,
  BONUS_SHOTS,
  GALLERY,
  HEAD_VALUES,
  WHEEL_LAYOUTS,
  bonusBefore,
  createGallery,
  createSpin,
  galleryHit,
  headExposure,
  headHittable,
  headRect,
  headZone,
  hitHead,
  maxPrize,
  newAttempt,
  recordShot,
  restoreAttempt,
  skipAttempt,
  stepGallery,
  stepSpin,
  targetLocal,
  wheelHit,
  wheelLocal,
} from '../src/game/systems/carnival.ts';
import { loadBonusAttempt, loadSave, saveCheckpoint, startRun, storeBonusAttempt, type Checkpoint, type StorageLike } from '../src/game/systems/save.ts';
import { createArsenal, snapshotArsenal } from '../src/game/systems/weapons.ts';
import { DIFFICULTIES, emptyWallet, itemById, phaseOneFullMaxCoins } from '../src/game/systems/economy.ts';
import { bearAfterSupport, bearNext } from '../src/game/systems/forest.ts';

function memStore(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function seeded(seed = 7): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// ---------- Ruta ----------

test('bonus: alternancia ruleta → cabezas → ruleta rápida → cabezas rápidas, tras el almacén', () => {
  assert.deepEqual(BONUS_ROUTE.map((b) => `${b.mode}${b.level}`), ['wheel1', 'heads1', 'wheel2', 'heads2']);
  assert.equal(bonusBefore('trail')?.slot, 'feria1', 'primera aparición: del almacén al bosque');
  assert.equal(bonusBefore('missionEnd')?.slot, 'feria2', 'del bosque al pueblo');
  assert.equal(bonusBefore('pines'), null, 'nunca en mitad de la ruta del bosque');
  assert.equal(BONUS_SHOTS, 5);
});

// ---------- Ruleta ----------

test('ruleta: valores 5 (centro fijo), 10, 20, 40 y 60, más pequeños cuanto más valen', () => {
  for (const level of [1, 2] as const) {
    const layout = WHEEL_LAYOUTS[level];
    const center = layout.filter((t) => t.r === 0);
    assert.equal(center.length, 1);
    assert.equal(center[0].value, 5, 'el centro vale 5');
    for (const v of [10, 20, 40, 60]) assert.ok(layout.some((t) => t.value === v), `hay un blanco de ${v}`);
    // Nunca premia el centro más que la periferia; valor creciente con la distancia y tamaño decreciente.
    const sorted = [...layout].sort((a, b) => a.r - b.r);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].r > sorted[i - 1].r + 1e-9) {
        assert.ok(sorted[i].value >= sorted[i - 1].value, 'más lejos del eje, más vale');
        assert.ok(sorted[i].size <= sorted[i - 1].size + 1e-9, 'más vale, más pequeño');
      }
    }
    // Blancos discretos: no se solapan y quedan dentro del disco.
    for (const a of layout) {
      assert.ok(a.r + a.size <= 0.96, `${a.id} dentro del disco`);
      for (const b of layout) {
        if (a === b) continue;
        const pa = targetLocal(a);
        const pb = targetLocal(b);
        assert.ok(Math.hypot(pa.x - pb.x, pa.y - pb.y) >= a.size + b.size + 0.02, `${a.id} y ${b.id} separados`);
      }
    }
  }
  assert.equal(maxPrize('wheel', 1), 150);
  assert.equal(maxPrize('wheel', 2), 260);
  assert.ok(maxPrize('wheel', 2) <= 300, 'nunca más de 300 en cinco disparos');
});

test('ruleta: el toque se pasa al espacio local del disco en el instante del impacto', () => {
  const disc = { x: 500, y: 540, r: 150, angle: 0 };
  const t = WHEEL_LAYOUTS[1].find((x) => x.id === 'a60')!;
  assert.equal(t.value, 60);
  for (const angle of [0, 0.7, 2.1, -1.3, 5.9]) {
    const p = targetLocal(t);
    // Posición en pantalla del blanco tras girar `angle`.
    const sx = disc.x + (p.x * Math.cos(angle) - p.y * Math.sin(angle)) * disc.r;
    const sy = disc.y + (p.x * Math.sin(angle) + p.y * Math.cos(angle)) * disc.r;
    const local = wheelLocal(disc.x, disc.y, disc.r, angle, sx, sy);
    assert.ok(Math.abs(local.x - p.x) < 1e-9 && Math.abs(local.y - p.y) < 1e-9);
    assert.equal(wheelHit(WHEEL_LAYOUTS[1], [], { ...disc, angle }, sx, sy)?.id, 'a60', `60 acertado con el disco a ${angle} rad`);
    // El mismo punto de pantalla con otro giro ya no es ese blanco.
    assert.notEqual(wheelHit(WHEEL_LAYOUTS[1], [], { ...disc, angle: angle + 1 }, sx, sy)?.id, 'a60');
  }
  // El centro es fijo: cualquier giro, mismo sitio, vale 5.
  for (const angle of [0, 1, 3]) assert.equal(wheelHit(WHEEL_LAYOUTS[1], [], { ...disc, angle }, disc.x + 3, disc.y - 2)?.value, 5);
  // Un blanco acertado queda desactivado durante el intento.
  const p = targetLocal(t);
  assert.equal(wheelHit(WHEEL_LAYOUTS[1], ['a60'], disc, disc.x + p.x * disc.r, disc.y + p.y * disc.r), null);
  // Fuera del disco: fallo.
  assert.equal(wheelHit(WHEEL_LAYOUTS[1], [], disc, disc.x + 400, disc.y), null);
});

test('ruleta: giro con aceleración, cambios de sentido y más velocidad con cada disparo', () => {
  const rng = seeded(3);
  const s = createSpin(1, rng);
  let flips = 0;
  let last = 0;
  let maxSlow = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const before = s.omega;
    stepSpin(s, 1000 / 60, 1, 0, rng);
    // Aceleración limitada: nunca un salto brusco de velocidad.
    assert.ok(Math.abs(s.omega - before) <= 2.4 * (1 / 60) + 1e-9);
    const sign = Math.sign(s.omega);
    if (sign && last && sign !== last) flips += 1;
    if (sign) last = sign;
    maxSlow = Math.max(maxSlow, Math.abs(s.omega));
  }
  assert.ok(flips >= 2, `cambia de sentido (${flips})`);
  assert.ok(maxSlow <= 1.7 + 1e-9);
  const fast = createSpin(1, seeded(3));
  let maxFast = 0;
  for (let i = 0; i < 60 * 60; i++) {
    stepSpin(fast, 1000 / 60, 1, 4, rng);
    maxFast = Math.max(maxFast, Math.abs(fast.omega));
  }
  assert.ok(maxFast > maxSlow, 'dificultad creciente con los disparos hechos');
});

// ---------- Intento ----------

test('intento: cinco disparos exactos, cada blanco puntúa una vez, omitir conserva lo ganado', () => {
  const at = newAttempt(BONUS_ROUTE[0]);
  assert.deepEqual(recordShot(at, { id: 'a60', value: 60 }), { ok: true, value: 60 });
  assert.deepEqual(recordShot(at, { id: 'a60', value: 60 }), { ok: true, value: 0 }, 'el mismo blanco no vuelve a puntuar');
  recordShot(at, null);
  recordShot(at, { id: 'c5', value: 5 });
  assert.equal(at.done, false);
  recordShot(at, { id: 'a20', value: 20 });
  assert.equal(at.shots, 5);
  assert.equal(at.done, true);
  assert.equal(at.coins, 85);
  assert.deepEqual(recordShot(at, { id: 'a40', value: 40 }), { ok: false, value: 0 }, 'no hay sexto disparo');
  assert.equal(at.coins, 85);

  const sk = newAttempt(BONUS_ROUTE[1]);
  recordShot(sk, { id: 'policia', value: 15 });
  skipAttempt(sk);
  assert.equal(sk.done && sk.skipped, true);
  assert.equal(sk.coins, 15);
  assert.deepEqual(recordShot(sk, { id: 'banquero', value: 60 }), { ok: false, value: 0 });
});

test('intento: guardado idempotente; recargar no repite el puesto ni duplica el premio', () => {
  const st = memStore();
  startRun(st, 'run-a');
  const at = newAttempt(BONUS_ROUTE[0]);
  recordShot(at, { id: 'a40', value: 40 });
  storeBonusAttempt(at, st);
  // «Recarga» a mitad: se retoma con lo hecho (no vuelve a empezar con 5 disparos).
  const mid = loadBonusAttempt('feria1', st)!;
  assert.equal(mid.shots, 1);
  assert.equal(mid.coins, 40);
  assert.equal(mid.done, false);
  for (let i = 0; i < 4; i++) recordShot(mid, null);
  // Cobro + punto de control en la misma escritura.
  const cp: Checkpoint = { stage: 'trail', wave: 0, hp: 100, score: 0, kills: 0, arsenal: snapshotArsenal(createArsenal()), rewards: [], label: 'x', wallet: { coins: 10, bought: {} }, difficulty: 'normal' };
  saveCheckpoint(cp, st);
  mid.settled = true;
  cp.wallet.coins += mid.coins;
  storeBonusAttempt(mid, st, cp);
  const after = loadSave(st);
  assert.equal(after.bonus.attempts.feria1?.settled, true);
  assert.equal(after.checkpoint?.wallet.coins, 50);
  // Un intento cobrado nunca se pisa con uno sin cobrar (doble pestaña, recarga tardía).
  storeBonusAttempt(newAttempt(BONUS_ROUTE[0]), st);
  assert.equal(loadBonusAttempt('feria1', st)?.settled, true);
  // Partida nueva: vuelve a haber puesto.
  startRun(st, 'run-b');
  assert.equal(loadBonusAttempt('feria1', st), null);
});

test('intento: un guardado manipulado se corrige (disparos, premio máximo, modalidad)', () => {
  assert.equal(restoreAttempt({ slot: 'feria1', mode: 'heads', shots: 1 }, 'feria1'), null, 'modalidad equivocada');
  const r = restoreAttempt({ slot: 'feria1', mode: 'wheel', shots: 99, coins: 99999, hits: ['a60', 'a60', 3], settled: true }, 'feria1')!;
  assert.equal(r.shots, 5);
  assert.equal(r.done, true);
  assert.equal(r.coins, maxPrize('wheel', 1));
  assert.deepEqual(r.hits, ['a60']);
});

// ---------- Galería de cabezas ----------

test('cabezas: cinco blancos independientes con frente 60, accesorio 5 y resto 15 (prioridad frente > accesorio > cabeza)', () => {
  assert.deepEqual([...HEAD_IDS].sort(), ['banquero', 'oficinista', 'payaso', 'policia', 'sanitario']);
  assert.deepEqual(HEAD_VALUES, { forehead: 60, accessory: 5, head: 15 });
  assert.equal(maxPrize('heads', 1), 300);
  for (const id of HEAD_IDS) {
    const f = HEAD_FRAMES[id];
    assert.equal(headZone(f, f.forehead.x, f.forehead.y), 'forehead', `${id}: diana`);
    assert.equal(headZone(f, f.head.x + f.head.rx * 0.6, f.head.y + f.head.ry * 0.4), 'head', `${id}: resto de la cabeza`);
    assert.equal(headZone(f, 0.02, 0.98), null, `${id}: fuera`);
    if (f.accessory) {
      const a = f.accessory;
      assert.equal(headZone(f, a.x + a.w * 0.15, a.y + a.h * 0.5), 'accessory', `${id}: accesorio`);
    }
    // La diana es la zona más pequeña.
    assert.ok(Math.PI * (f.forehead.r * f.w) ** 2 < Math.PI * f.head.rx * f.w * f.head.ry * f.h * 0.2);
  }
  // La diana manda aunque caiga dentro de la cabeza o pegada al accesorio.
  const pol = HEAD_FRAMES.policia;
  assert.equal(headZone(pol, pol.forehead.x, pol.forehead.y - pol.forehead.r * 0.5 * (pol.w / pol.h)), 'forehead');
});

test('cabezas: suben, se desplazan y bajan; ocultas no tienen colisión; un impacto por cabeza', () => {
  const rng = seeded(11);
  const g = createGallery(1, [], rng);
  const base = 765;
  const seenUp = new Set<string>();
  let maxUp = 0;
  let slid = false;
  for (let i = 0; i < 60 * 30; i++) {
    stepGallery(g, 1000 / 60, rng);
    const up = g.heads.filter((h) => h.phase !== 'hidden');
    maxUp = Math.max(maxUp, up.length);
    for (const h of g.heads) {
      if (h.phase === 'up') seenUp.add(h.id);
      if (h.phase === 'up' && h.fromLane !== h.toLane) slid = true;
      if (h.phase === 'hidden' || h.phase === 'warn') assert.equal(headHittable(h), false, 'escondida: sin colisión');
    }
  }
  assert.equal(seenUp.size, 5, 'las cinco salen');
  assert.ok(maxUp <= 2, 'nivel 1: como mucho dos a la vez');
  assert.ok(slid, 'alguna se desplaza lateralmente');

  // Toque en la diana de una cabeza arriba → frente; después ya no puntúa (desactivada).
  const h = g.heads.find((x) => x.phase === 'up') ?? (() => {
    for (let i = 0; i < 600; i++) {
      stepGallery(g, 16, rng);
      const u = g.heads.find((x) => x.phase === 'up');
      if (u) return u;
    }
    throw new Error('ninguna arriba');
  })();
  const r = headRect(h, base);
  const f = HEAD_FRAMES[h.id];
  const hit = galleryHit(g, base, r.x + f.forehead.x * r.w, r.y + f.forehead.y * r.h);
  assert.equal(hit?.head.id, h.id);
  assert.equal(hit?.zone, 'forehead');
  hitHead(h);
  assert.equal(galleryHit(g, base, r.x + f.forehead.x * r.w, r.y + f.forehead.y * r.h)?.head.id === h.id, false);
  // Por debajo del mostrador nunca cuenta.
  assert.equal(galleryHit(g, base, r.x + r.w / 2, base + 10), null);
  // Una cabeza acertada no vuelve a salir.
  for (let i = 0; i < 60 * 20; i++) stepGallery(g, 1000 / 60, rng);
  assert.equal(h.phase, 'hidden');
  assert.equal(headExposure(h), 0);
});

test('cabezas rápidas: apariciones de menos de un segundo con aviso, hasta tres a la vez', () => {
  const rng = seeded(5);
  const g = createGallery(2, [], rng);
  let short = 0;
  let maxUp = 0;
  for (let i = 0; i < 60 * 40; i++) {
    const before = g.heads.map((h) => h.phase);
    stepGallery(g, 1000 / 60, rng);
    g.heads.forEach((h, k) => {
      if (before[k] === 'rise' && h.phase === 'up' && h.short) {
        short += 1;
        assert.ok(h.dur < 1000, 'aparición corta: menos de un segundo');
      }
      if (before[k] === 'hidden' && h.phase === 'warn') assert.ok(h.dur >= 300, 'siempre con aviso visual previo');
    });
    maxUp = Math.max(maxUp, g.heads.filter((h) => h.phase !== 'hidden').length);
  }
  assert.ok(short >= 3, `hay apariciones cortas (${short})`);
  assert.ok(maxUp <= 3);
  assert.ok(GALLERY.minExposure >= 0.6);
});

test('economía: el premio máximo del primer puesto no adelanta compras de nivel 2 dentro de la Fase 1', () => {
  // El puesto I está en la transición a la Fase 2 (donde ya abre el nivel 2): sus monedas llegan con él.
  assert.equal(BONUS_ROUTE[0].before, 'trail');
  const mg = itemById('mg').price;
  for (const d of DIFFICULTIES) assert.ok(phaseOneFullMaxCoins(d) + maxPrize('wheel', 1) < mg, `${d}: Fase 1 + puesto I < ametralladora`);
  assert.equal(emptyWallet().coins, 0);
});

// ---------- Oso y Coloso ----------

test('oso: dos zarpazos independientes por acercamiento (sin aviso, 0.13.2) y retirada', () => {
  const BE = GAME_CONFIG.bear;
  assert.equal(BE.swipesPerVisit, 2);
  assert.equal(BE.swipeFraction, 0.5, 'dos impactos directos matan desde vida completa');
  assert.equal(bearNext('approach'), 'raise');
  assert.equal(bearNext('raise'), 'swipe');
  assert.equal(bearAfterSupport(1, 2), 'raise', 'tras el primero, el segundo');
  assert.equal(bearAfterSupport(2, 2), 'retreat', 'tras el segundo, retirada');
  assert.equal(BE.raiseMs, 0, '0.13.2: sin aviso, zarpa en cuanto se arrima');
  assert.ok(BE.swipeMs + BE.betweenSwipesMs + BE.raiseMs > GAME_CONFIG.player.hurtGraceMs, 'el segundo zarpazo nunca cae en la invulnerabilidad del primero');
});

test('coloso: más daño, barrera de tres golpes y tramo final más rápido (sin aviso, 0.13.2)', () => {
  const C = GAME_CONFIG.colossus;
  const base = GAME_CONFIG.infected.brute.damage;
  const before = Math.round(base * 1.25);
  const now = Math.round(base * C.damageMult);
  assert.ok(now >= before * 1.5 && now <= before * 2, `daño ×1,5–2 (${before} → ${now})`);
  assert.equal(C.barrierHits, 3);
  assert.ok(C.finalSpeedMult > 1 && C.finalStretchAt > 0 && C.finalStretchAt < 1);
  assert.ok(GAME_CONFIG.hud.reserveTop > 200, 'franja del HUD reservada');
});
