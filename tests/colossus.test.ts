/**
 * Regresión 0.9 · «El Coloso no llega a combatirse».
 * Causa: al rodear el objeto de cobertura (murete, coche) el Coloso, ancho y cercano,
 * se desplazaba hasta sacar la cabeza del encuadre justo cuando se acercaba a golpear
 * (oleada 13: pies en x≈809 a 2,5 m en un lienzo de 720). Ahora la cabeza siempre queda
 * dentro (keepHeadInView, la misma función que usa Infected al colocarse).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_CONFIG } from '../src/game/config.ts';
import { HEAD_MARGIN_PX, keepHeadInView, project, setCameraX, setView } from '../src/game/systems/perspective.ts';
import { STAGES } from '../src/game/mission.ts';
import { ENEMY_FRAMES } from '../src/game/data/enemyFrames.ts';

const W = GAME_CONFIG.width;
const E = GAME_CONFIG.colossus;
const BODY_METERS = 1.74;
const fr = ENEMY_FRAMES.brute;

/** Centro de la cabeza del Coloso jefe en el lienzo (misma cuenta que Infected.layoutAnim). */
function headX(distance: number, lane: number, pose: string, clamp: boolean): number {
  const half = 0.55 * E.sizeMult;
  const p = project(distance, lane, half);
  const f = (fr.poses as Record<string, { head: readonly number[]; foot: number }>)[pose];
  const upright = (1 - fr.poses.idle.head[1]) * fr.h;
  const scale = (BODY_METERS * GAME_CONFIG.infected.brute.height * E.sizeMult * p.pxPerMeter) / upright;
  const w = fr.w * scale;
  const off = (f.head[0] + f.head[2] / 2 - f.foot) * w;
  const x = clamp ? keepHeadInView(p.x, off) : p.x;
  return x + off;
}

const eliteStages = STAGES.filter((s) => s.waves.some((w) => w.spawns.some((sp) => sp.elite)));
const poses = Object.keys(fr.poses);

test('Coloso: hay jefe en la barrera (oleada 7), en el murete (13) y en el almacén (16)', () => {
  assert.deepEqual(eliteStages.map((s) => s.id), ['container', 'wall', 'warehouse']);
});

test('Coloso: sin la corrección su cabeza se salía del encuadre en el murete (la causa real)', () => {
  const wall = STAGES.find((s) => s.id === 'wall')!;
  setView(wall.view);
  setCameraX(0);
  const sp = wall.waves[2].spawns.find((s) => s.elite)!;
  const lane = Math.max(-1, Math.min(1, sp.lane * wall.path!.spread + wall.path!.shift));
  assert.ok(headX(2.5, lane, 'idle', false) > W, 'antes de la corrección la cabeza quedaba fuera a 2,5 m');
});

test('Coloso: en todo su avance (y en cada pose) la cabeza queda dentro del encuadre', () => {
  for (const st of eliteStages) {
    setView(st.view);
    for (const cam of [-0.85, 0, 0.85]) {
      setCameraX(cam);
      for (const sp of st.waves.flatMap((w) => w.spawns).filter((s) => s.elite)) {
        const lane = Math.max(-1, Math.min(1, sp.lane * st.path!.spread + st.path!.shift));
        for (let d = 1.9; d <= 14; d += 0.1) {
          for (const pose of poses) {
            const x = headX(d, lane, pose, true);
            assert.ok(x >= HEAD_MARGIN_PX - 0.5 && x <= W - HEAD_MARGIN_PX + 0.5, `${st.id} cam ${cam} ${d.toFixed(1)} m ${pose}: cabeza en x=${x.toFixed(0)}`);
          }
        }
      }
    }
  }
  setView({});
  setCameraX(0);
});

test('keepHeadInView no mueve a quien ya está dentro y empuja hacia dentro a quien se sale', () => {
  assert.equal(keepHeadInView(300, 20), 300);
  assert.equal(keepHeadInView(700, 50) + 50, W - HEAD_MARGIN_PX);
  assert.equal(keepHeadInView(10, -40) - 40, HEAD_MARGIN_PX);
});
