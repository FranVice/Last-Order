import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ANIMS, type AnimKind } from '../src/game/data/comun/animations.ts';
import { ALLY_LOOKS, DETOUR_STAGES, SIDE_MISSIONS, detourStage, isDetourStage } from '../src/game/data/misiones/misiones.ts';
import { SKIN_FRAMES } from '../src/game/data/misiones/skinFrames.ts';
import { SKIN_BASE, SKIN_IDS, bossName, skinFits, skinKey } from '../src/game/data/misiones/skins.ts';
import { GAME_CONFIG } from '../src/game/config.ts';

const ASSETS = join(import.meta.dirname, '..', 'public', 'assets');

/** Poses que la animación del tipo base pide (paso, reposo, golpe, impacto, caída, lanzamiento, salto). */
function posesFor(kind: AnimKind): string[] {
  const a = ANIMS[kind];
  return [...a.walk.poses, a.ready, a.attack, a.fall, a.hit, a.pickup, a.windup, a.throw, a.leap].filter((p): p is string => !!p);
}

test('0.16 · cada aspecto tiene todas las poses que pide su tipo base, con imagen en disco', () => {
  assert.equal(SKIN_IDS.length, 15);
  for (const id of SKIN_IDS) {
    const base = SKIN_BASE[id] as AnimKind;
    const fr = SKIN_FRAMES[id];
    for (const pose of posesFor(base)) {
      assert.ok(pose in fr.poses, `${id} sin pose ${pose}`);
      assert.ok(existsSync(join(ASSETS, 'misiones', 'enemigos', `${id}-${pose}.png`)), `${id}-${pose}.png`);
    }
    // Las cajas están dentro del lienzo y la cabeza queda por encima de los pies.
    for (const [pose, f] of Object.entries(fr.poses)) {
      for (const v of [...f.body, ...f.head, f.foot]) assert.ok(v >= 0 && v <= 1.05, `${id}/${pose} fuera del lienzo`);
      if (pose !== 'fall') assert.ok(f.head[1] < 0.5, `${id}/${pose}: cabeza demasiado baja`);
    }
    assert.equal(skinKey(id, 'idle'), `sk_${id}-idle`);
    // La clave de la pose se separa por el último guion (el fundido entre poses depende de ello).
    assert.equal(skinKey(id, 'stepL').split('-').pop(), 'stepL');
  }
});

test('0.16 · los aspectos solo visten a su tipo (un coloso no se pone a un corredor)', () => {
  assert.ok(skinFits('bk_sargento', 'brute'));
  assert.ok(!skinFits('bk_sargento', 'runner'));
  assert.ok(skinFits('fm_cliente', 'thrower'));
  assert.ok(skinFits('cs_perro', 'wolf'));
  assert.equal(bossName('bk_sargento'), 'El sargento');
});

test('0.16 · cada desvío usa fondo, cobertura y aspectos propios coherentes con sus oleadas', () => {
  for (const st of DETOUR_STAGES) {
    assert.equal(st.tint, undefined, `${st.id}: sigue con tinte provisional`);
    assert.ok(st.skins, `${st.id} sin aspectos propios`);
    for (const [kind, skin] of Object.entries(st.skins!)) assert.ok(skinFits(skin!, kind as never), `${st.id}: ${skin} no viste a ${kind}`);
    // Ningún tipo de las oleadas queda sin aspecto salvo los que no tienen versión propia en esa misión.
    for (const w of st.waves) for (const s of w.spawns) {
      if (s.kind === 'crow' || s.kind === 'thrower') continue;
      assert.ok(st.skins![s.kind], `${st.id}: ${s.kind} sin aspecto`);
    }
    assert.ok(st.coverFrame, `${st.id}: la cobertura debe ser baja (coverFrame)`);
  }
  assert.equal(detourStage('bunker-interior')!.birdTexture, 'm16-murcielago');
  // El sargento es el jefe del búnker; en los desvíos no hay punto de control (sin `boss`).
  const bunker = detourStage('bunker-interior')!;
  assert.ok(bunker.waves.some((w) => w.spawns.some((s) => s.elite && s.kind === 'brute')));
  assert.ok(DETOUR_STAGES.every((s) => s.waves.every((w) => !w.boss)));
});

test('0.16 · casa: salón, cocina con madre e hijo y escolta por la ladera; partidas viejas siguen valiendo', () => {
  const casa = SIDE_MISSIONS.find((m) => m.id === 'casa')!;
  assert.deepEqual(casa.stages, ['casa-entrada', 'casa-habitacion', 'casa-cocina', 'casa-salida']);
  // «casa-habitacion» (0.14) se conserva como salón: un guardado que lo nombre sigue siendo válido.
  assert.ok(isDetourStage('casa-habitacion'));
  const cocina = detourStage('casa-cocina')!;
  assert.deepEqual(cocina.objective.allies?.map((a) => a.look), ['madre', 'hijo']);
  const salida = detourStage('casa-salida')!;
  assert.equal(salida.objective.kind, 'escort');
  assert.deepEqual(salida.objective.escort?.map((a) => a.look), ['madre', 'hijo']);
  assert.ok(ALLY_LOOKS.hijo.heightK! < ALLY_LOOKS.madre.heightK!);
  assert.equal(casa.reward.coins, GAME_CONFIG.sideMissions.casa.reward.coins);
});

test('0.16 · objetivos con imagen propia: diario y terminal, y dos lotes de medicinas distintos', () => {
  const intel = detourStage('bunker-interior')!.objective.spots.map((s) => s.tex);
  assert.deepEqual(intel, ['m16-diario', 'm16-terminal']);
  const med = detourStage('farmacia-interior')!.objective.spots;
  assert.equal(med.length, 2);
  assert.notEqual(med[0].tex, med[1].tex);
  for (const k of ['diario', 'terminal', 'antibioticos', 'vendas', 'frasco']) assert.ok(existsSync(join(ASSETS, 'misiones', 'objetos', `${k}.png`)), k);
});

test('0.16 · recompensas equilibradas: ninguna misión supera a la más larga', () => {
  const coins = Object.fromEntries(SIDE_MISSIONS.map((m) => [m.id, m.reward.coins]));
  assert.ok(coins.casa >= coins.ambulancia, 'la casa (4 escenas y escolta) paga al menos como la ambulancia');
  assert.ok(coins.farmacia <= coins.ambulancia, 'la farmacia (2 escenas) paga menos');
  for (const m of SIDE_MISSIONS) assert.ok(m.reward.coins <= 80, `${m.id} paga demasiado`);
});
