import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { STAGES, FASE2 as FOREST, getStage, nextStage } from '../src/game/mission.ts';
import { SEQUENCES, sequenceFrom } from '../src/game/data/sequences.ts';
import { ANIMS } from '../src/game/data/comun/animations.ts';
import { FOREST_FRAMES } from '../src/game/data/fase2/forestFrames.ts';
import { createMissPlan, nextShotMisses, bearNext, bearSwipeDamage, bearDamageTaken, shotsToKill, type BearPhase } from '../src/game/systems/forest.ts';

const BE = GAME_CONFIG.bear;
const W = GAME_CONFIG.weapons;

test('0.11 recorrido: almacén → seis fondos del bosque en orden → entrada del pueblo', () => {
  assert.deepEqual(FOREST.map((s) => s.id), ['trail', 'pines', 'stream', 'pass', 'descent', 'village']);
  assert.deepEqual(FOREST.map((s) => s.bg), [1, 2, 3, 4, 5, 6].map((i) => `v11-forest-0${i}`));
  assert.equal(nextStage('warehouse')?.id, 'trail');
  for (let i = 0; i + 1 < FOREST.length; i++) assert.equal(nextStage(FOREST[i].id)?.id, FOREST[i + 1].id);
  assert.ok(FOREST.every((s) => s.phase === 2));
  assert.ok(STAGES.filter((s) => s.phase !== 2).every((s) => s.phase === undefined || s.phase === 1));
});

test('0.11 secuencias: T06 sale del almacén al bosque, T07–T11 enlazan, T12 cierra en el pueblo', () => {
  const chain = ['warehouse', 'trail', 'pines', 'stream', 'pass', 'descent'] as const;
  chain.forEach((from, i) => {
    const def = sequenceFrom(from)!;
    assert.equal(def.id, `T${String(6 + i).padStart(2, '0')}`, from);
    const to = getStage(def.to!);
    const last = def.shots.at(-1)!;
    // Plano de llegada = encuadre de juego (sin salto al empezar).
    assert.equal(last.bg, to.bg, def.id);
    assert.equal(last.zoom[1], to.bgScale, def.id);
    assert.deepEqual(last.toward, { x: to.view!.vanishX, y: to.view!.horizonY }, def.id);
  });
  assert.equal(sequenceFrom('village')?.id, 'T12');
  assert.equal(SEQUENCES.T12.to, null);
  assert.equal(SEQUENCES.T12.end, true);
});

test('0.11 encuadre: cada fondo con punto de fuga y horizonte dentro de la imagen; sin coberturas altas', () => {
  for (const s of FOREST) {
    const v = s.view!;
    assert.ok(v.vanishX! > 200 && v.vanishX! < 520, `${s.id}: fuga x`);
    assert.ok(v.horizonY! > 380 && v.horizonY! < 640, `${s.id}: horizonte`);
    assert.ok(s.coverFrame && s.coverFrame.covered <= 0.25, `${s.id}: la cobertura no tapa más de un 25 %`);
  }
});

test('0.11 lobos: cada manada tiene al menos tres lobos en el mismo encuentro y entran escalonados', () => {
  const packs = new Map<number, { stage: string; wave: number; delays: number[] }>();
  FOREST.forEach((s) => s.waves.forEach((w, wi) => w.spawns.forEach((sp) => {
    if (sp.kind !== 'wolf') return;
    assert.ok(sp.pack, `${s.id}: lobo suelto (sin manada)`);
    const p = packs.get(sp.pack!) ?? { stage: s.id, wave: wi, delays: [] };
    assert.equal(p.stage, s.id);
    assert.equal(p.wave, wi, 'una manada no se reparte entre oleadas');
    p.delays.push(sp.delayMs ?? 0);
    packs.set(sp.pack!, p);
  })));
  assert.ok(packs.size >= 5, `manadas: ${packs.size}`);
  for (const [id, p] of packs) {
    assert.ok(p.delays.length >= GAME_CONFIG.wolf.packMin, `manada ${id}: ${p.delays.length} lobos`);
    // Tras el primero, cada miembro llega en menos de medio segundo (nunca apariciones sueltas).
    assert.ok(p.delays.slice(1).every((d) => d > 0 && d <= 500), `manada ${id}: escalonado`);
  }
  // La primera manada abre la curva del pinar.
  assert.equal([...packs.values()][0].stage, 'pines');
  // Ningún lobo fuera del bosque.
  assert.ok(STAGES.filter((s) => s.phase !== 2).every((s) => s.waves.every((w) => w.spawns.every((sp) => sp.kind !== 'wolf'))));
});

test('0.11 lobos: rápidos y con embestida muy veloz (preparación → salto → aterrizaje)', () => {
  const st = GAME_CONFIG.infected;
  assert.ok(st.wolf.speed >= st.runner.speed * 1.6, 'más rápidos que el corredor');
  assert.ok(st.wolf.prepMs <= 560 && st.wolf.prepMs < st.runner.prepMs, `preparación ${st.wolf.prepMs} ms`);
  const a = ANIMS.wolf;
  assert.deepEqual(a.walk.poses, ['run1', 'run2'], 'carrera alternando extendida y recogida');
  assert.equal(a.ready, 'prep');
  assert.equal(a.leap, 'jump');
  assert.equal(a.attack, 'land', 'el daño entra en el fotograma de aterrizaje');
  assert.equal(a.fall, 'fall');
  assert.ok(a.leapAt! > 0.3 && a.leapAt! < 0.8);
});

test('0.11 cazador: un fallo deliberado por cada bloque de tres disparos, por instancia', () => {
  // Muchas semillas: el disparo que falla varía, pero siempre exactamente uno de cada tres.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const positions = new Set<number>();
  for (let run = 0; run < 40; run++) {
    const p = createMissPlan(GAME_CONFIG.hunter.block, rand);
    const shots = Array.from({ length: 30 }, () => nextShotMisses(p, GAME_CONFIG.hunter.block, rand));
    for (let b = 0; b < 10; b++) {
      const block = shots.slice(b * 3, b * 3 + 3);
      assert.equal(block.filter(Boolean).length, 1, `bloque ${b}`);
      positions.add(block.indexOf(true));
    }
    assert.equal(p.misses, 10);
    assert.equal(p.fired, 30);
  }
  assert.equal(positions.size, 3, 'el fallo no siempre es el mismo disparo');
  // Cuenta por instancia: dos cazadores no comparten bloque; uno nuevo (reintento) empieza de cero.
  const a = createMissPlan(3, () => 0);
  const b = createMissPlan(3, () => 0.99);
  nextShotMisses(a, 3, () => 0);
  assert.equal(b.fired, 0);
  assert.equal(createMissPlan().fired, 0);
  assert.equal(GAME_CONFIG.hunter.block, 3);
});

test('0.11 oso: solo en la entrada del pueblo, como jefe con punto de control', () => {
  const where = STAGES.filter((s) => s.waves.some((w) => w.spawns.some((sp) => sp.kind === 'bear'))).map((s) => s.id);
  assert.deepEqual(where, ['village']);
  const last = getStage('village').waves.at(-1)!;
  assert.ok(last.boss);
  assert.deepEqual(last.spawns.map((s) => s.kind), ['bear']);
});

test('0.11 oso: ciclo aproximación → aviso → zarpazo → recuperación → retirada → regreso', () => {
  const seen: BearPhase[] = [];
  let ph: BearPhase = 'intro';
  for (let i = 0; i < 8; i++) {
    seen.push(ph);
    ph = bearNext(ph);
  }
  assert.deepEqual(seen, ['intro', 'approach', 'raise', 'swipe', 'support', 'retreat', 'turn', 'approach']);
  assert.equal(BE.raiseEnragedMs, 0, '0.13.2: sin aviso de la pata alzada (ni enfurecido)');
  assert.ok(BE.retreatTo > BE.swipeDistance * 4, 'se retira lejos (ventana para dispararle)');
});

test('0.11 oso: cada zarpazo conectado quita media vida exacta; dos matan desde vida completa; cubierto, nada', () => {
  const max = GAME_CONFIG.player.maxHp;
  const d = bearSwipeDamage(max, false, BE.swipeFraction);
  assert.equal(d, max / 2);
  let hp = max;
  hp -= d;
  assert.ok(hp > 0, 'uno no mata');
  hp -= d;
  assert.ok(hp <= 0, 'dos matan');
  assert.equal(bearSwipeDamage(max, true, BE.swipeFraction), 0, 'la cobertura lo detiene');
});

test('0.11 oso: aguanta muchos impactos con las armas iniciales y bastantes con las mejoradas', () => {
  const k = { headFactor: BE.headFactor, shotgunFactor: BE.shotgunFactor };
  const pistolBody = shotsToKill(BE.hp, bearDamageTaken(W.pistol.damage, false, false, k));
  const pistolHead = shotsToKill(BE.hp, bearDamageTaken(W.pistol.headDamage, true, false, k));
  assert.ok(pistolBody >= 80, `pistola al cuerpo: ${pistolBody}`);
  assert.ok(pistolHead >= 30, `pistola a la cabeza: ${pistolHead} (más de dos cargadores)`);
  const shell = W.shotgun.pellets * W.shotgun.pelletDamage;
  const shells = shotsToKill(BE.hp, bearDamageTaken(shell, false, true, k));
  assert.ok(shells >= 20, `escopeta a quemarropa: ${shells} cartuchos`);
  const rifle = shotsToKill(BE.hp, bearDamageTaken(W.rifle.damage, false, false, k));
  assert.ok(rifle > W.rifle.magazine, `fusil: ${rifle} balas (más de un cargador)`);
  // La vida se conserva entre retiradas: no hay regeneración en la configuración.
  assert.ok(!('regen' in BE));
  assert.ok(BE.hp >= GAME_CONFIG.infected.brute.hp * GAME_CONFIG.colossus.hpMult, 'más resistente que el Coloso jefe');
});

test('0.11 oso: bandadas de cuervos con cada retirada, con un máximo a la vez', () => {
  assert.ok(BE.flock >= 2 && BE.flock <= BE.maxCrows);
  assert.ok(BE.swipesPerVisit >= 1);
  // Varias retiradas antes de caer → varias bandadas: el combate dura varios ciclos.
  assert.ok(BE.hp / (W.pistol.headDamage * BE.headFactor) > 15 * 2, 'más de dos cargadores de pistola');
});

test('0.11 arte: poses elegidas de cada lámina, con cajas dentro del lienzo y pies coherentes', () => {
  const want = {
    wolf: ['run1', 'run2', 'prep', 'jump', 'land', 'fall'],
    bear: ['approach', 'raise', 'swipe', 'support', 'retreat', 'fall'],
    hunter: ['wait', 'raise', 'fire', 'recover', 'step', 'fall'],
  } as const;
  for (const [kind, poses] of Object.entries(want)) {
    const fr = FOREST_FRAMES[kind as keyof typeof FOREST_FRAMES];
    for (const p of poses) assert.ok(p in fr.poses, `${kind}: falta ${p}`);
    const feet = poses.filter((p) => p !== 'fall' && p !== 'jump').map((p) => fr.poses[p as keyof typeof fr.poses].foot);
    // Pivote coherente: mismo apoyo (±8 %) en todas las poses de pie.
    assert.ok(Math.max(...feet) - Math.min(...feet) < 0.16, `${kind}: pies ${feet.join(', ')}`);
  }
  const h = ANIMS.hunter;
  assert.equal(h.windup, 'raise', 'arma alzada = aviso');
  assert.equal(h.throw, 'fire', 'el proyectil sale en el fotograma de disparo');
  assert.equal(h.pickup, 'recover');
});

test('0.11.1 lobos: en el collado y el descenso cada manada tiene exactamente seis; el pinar conserva las de tres', () => {
  const packsOf = (id: string) => {
    const m = new Map<number, number>();
    for (const w of getStage(id as 'pines').waves) for (const sp of w.spawns) if (sp.kind === 'wolf') m.set(sp.pack!, (m.get(sp.pack!) ?? 0) + 1);
    return [...m.values()];
  };
  assert.ok(packsOf('pines').every((n) => n >= 3));
  for (const id of ['pass', 'descent']) {
    const sizes = packsOf(id);
    assert.ok(sizes.length >= 1, `${id}: hay manada`);
    assert.ok(sizes.every((n) => n === 6), `${id}: ${sizes}`);
    // El límite de vivos deja entrar la tanda entera (además, la manada no espera al límite).
    assert.ok(getStage(id as 'pass').maxAlive! >= 6, `${id}: maxAlive`);
  }
  // Una manada de seis se reparte por carriles distintos.
  const pack = getStage('descent').waves[0].spawns.filter((s) => s.kind === 'wolf');
  assert.equal(new Set(pack.map((s) => s.lane)).size, 6);
  // El oso sigue reservado al final.
  assert.ok(getStage('village').waves.at(-1)!.spawns.every((s) => s.kind === 'bear'));
});

test('0.11.1 colosos: fase inicial a su ritmo, aviso legible y después mucho más rápidos', () => {
  const C = GAME_CONFIG.colossus;
  assert.ok(C.rageAfterMs >= 5000 && C.rageAfterMs <= 20000, `umbral ${C.rageAfterMs}`);
  assert.ok(C.rageTellMs >= 600, 'el gesto se ve');
  assert.ok(C.rageSpeedMult >= 1.8, `×${C.rageSpeedMult}`);
});
