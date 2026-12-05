/**
 * Fase 1 (0.8): cuatro puntos de cobertura y 13 oleadas.
 * Punto de partida: design/v0.8/OLEADAS_PROPUESTA.json. Mismo número de enemigos
 * por tipo y oleada; ritmo, carriles, distancias y concurrencia ajustados tras las
 * pruebas (como mucho 4–5 vivos a la vez, uno ataca cada vez).
 *
 *  1. Coche abandonado  · oleadas 1–4  · A/B      · disparo, recarga y cobertura.
 *  2. Contenedor        · oleadas 5–7  · A/B      · la 7 la cierra el Coloso; al caer, otro mueve el contenedor.
 *  3. Furgón volcado    · oleadas 8–10 · A/B/D    · el lanzador: recoge, prepara y lanza.
 *  4. Murete (tienda)   · oleadas 11–13· A/B/C/D  · combate final y carrera al escaparate.
 *
 * Tipos: A caminante (walker), B corredor (runner), C coloso (brute), D lanzador (thrower).
 */
import type { MissionSpawn, StageDef } from '../mission.ts';
import { SCENE_LAYERS } from './sceneLayers.ts';

type S = MissionSpawn;
const A = (lane: number, delayMs: number, distance?: number): S => ({ kind: 'walker', lane, delayMs, distance });
const B = (lane: number, delayMs: number): S => ({ kind: 'runner', lane, delayMs });
const C = (lane: number, delayMs: number): S => ({ kind: 'brute', lane, delayMs });
const D = (lane: number, delayMs: number): S => ({ kind: 'thrower', lane, delayMs });

/**
 * El primer infectado aparece ya en la carretera, al fondo, junto al punto de fuga
 * del encuadre del coche (la intro termina con su silueta en el asfalto).
 */
export const FIRST_INFECTED: MissionSpawn = { kind: 'walker', lane: -0.6, delayMs: 0, distance: 25 };

const occ = (id: keyof typeof SCENE_LAYERS) => ({ key: `v08-${id}-occ`, x: SCENE_LAYERS[id].occ.x, y: SCENE_LAYERS[id].occ.y });

export const ROUTE: StageDef[] = [
  {
    id: 'car',
    title: 'Coche abandonado',
    intro: 'La carretera de servicio. La radio calla. Un coche abandonado en el arcén.',
    bg: 'v08-car-bg',
    cover: 'v08-car-cover',
    coverName: 'Coche abandonado',
    occluder: occ('car'),
    coverView: { x: 300, y: 540, zoom: 1.6, screenY: 0.4 },
    view: { vanishX: 392, horizonY: 597, laneHalfWidth: 3.6, roadOffsetM: 1.3, blocker: { near: 2.4, far: 7, edgeNear: 0.34, edgeFar: 0.45, side: -1 } },
    path: { shift: 0.25, spread: 0.6 },
    lanes: 3,
    spawnDistance: 25,
    fog: 0x56626e,
    fogAlpha: 0.55,
    rain: 3,
    bgScale: 1.14,
    glow: { x: 655, y: 255, s: 1.1, a: 0.3 },
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [
      {
        tip: 'Toca al infectado para disparar justo ahí. A la cabeza hace más daño.',
        spawns: [FIRST_INFECTED, A(0.42, 3600)],
      },
      {
        tip: 'Cinco balas por cargador. Al vaciarlo, pulsa para recargar.',
        spawns: [A(-0.5, 900), A(0.45, 2100), B(0.1, 2600), A(-0.2, 2000)],
      },
      {
        tip: 'Mantén pulsado para cubrirte tras el coche: a cubierto recargas sin riesgo.',
        balloon: 'capacity',
        spawns: [A(-0.4, 800), A(0.3, 1800), B(-0.6, 2300), A(0.0, 1600), B(0.5, 2100), A(-0.2, 1800)],
      },
      {
        tip: 'Desliza a un lado para cambiar de posición tras el coche.',
        spawns: [A(-0.3, 700), A(0.3, 900), B(0.6, 1800), A(0.0, 1500), B(-0.5, 1700), A(-0.6, 1500), B(0.2, 1600), A(0.5, 1400)],
      },
    ],
  },
  {
    id: 'container',
    title: 'Contenedor metálico',
    intro: 'Un contenedor de mercancías cruzado en el arcén. Algo pesado se mueve en la niebla.',
    bg: 'v08-container-bg',
    cover: 'v08-container-cover',
    coverName: 'Contenedor',
    occluder: occ('container'),
    coverView: { x: 260, y: 380, zoom: 1.45, screenY: 0.3 },
    view: { vanishX: 552, horizonY: 628, laneHalfWidth: 3.2, roadOffsetM: 0.35, blocker: { near: 3.4, far: 9.8, edgeNear: -0.7, edgeFar: -0.1, side: -1 } },
    path: { shift: 0.05, spread: 0.6 },
    lanes: 2,
    spawnDistance: 25,
    fog: 0x56626e,
    fogAlpha: 0.55,
    rain: 3,
    bgScale: 1.14,
    glow: { x: 690, y: 350, s: 1.0, a: 0.3 },
    maxAlive: 5,
    waveSupply: { pistol: 9, shotgun: 2, heal: 8 },
    waves: [
      {
        grant: 'shotgun',
        tip: 'Escopeta junto al contenedor: cambia de arma abajo a la izquierda. Rinde de cerca y alcanza a varios.',
        spawns: [A(-0.2, 900), A(0.2, 600), B(0.5, 2200), A(-0.5, 1700), B(-0.1, 1900), A(0.4, 1600), B(-0.6, 1800)],
      },
      {
        spawns: [A(-0.3, 800), B(0.4, 1500), A(0.1, 1400), B(-0.5, 1600), A(0.5, 1500), A(-0.1, 1300), B(0.2, 1700), A(-0.6, 1400), B(0.6, 1500)],
      },
      {
        tip: 'Algo grande golpea metal entre la niebla. El Coloso cierra la oleada: a la cabeza, y cúbrete cuando prepare el golpe.',
        event: 'colossus',
        spawns: [A(-0.2, 800), B(0.5, 1500), A(0.3, 1400), B(-0.4, 1600), A(-0.6, 1400), B(0.1, 1500), A(0.0, 1300), { ...C(0.2, 3200), elite: true }],
      },
    ],
  },
  {
    id: 'van',
    title: 'Furgón volcado',
    intro: 'Un furgón volcado de costado. Más adelante, la luz de una tienda.',
    bg: 'v08-van-bg',
    cover: 'v08-van-cover',
    coverName: 'Furgón volcado',
    occluder: occ('van'),
    coverView: { x: 250, y: 450, zoom: 1.6, screenY: 0.36 },
    view: { vanishX: 526, horizonY: 597, laneHalfWidth: 3.4, roadOffsetM: 0.2, blocker: { near: 7.4, far: 9.6, edgeNear: 0.16, edgeFar: 0.16, side: -1 } },
    path: { shift: -0.05, spread: 0.65 },
    lanes: 2,
    spawnDistance: 25,
    fog: 0x56626e,
    fogAlpha: 0.5,
    rain: 3,
    bgScale: 1.14,
    glow: { x: 520, y: 300, s: 1.2, a: 0.3 },
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 2, heal: 10 },
    waves: [
      {
        banner: 'El lanzador',
        grant: 'axe',
        tip: 'El de la capucha recoge algo, lo alza y lo lanza: cúbrete cuando eche el brazo atrás. Si lo abates antes, no lanza.',
        spawns: [D(0.35, 900), A(-0.4, 2600), A(0.1, 2200), B(-0.6, 2300), A(0.5, 1900), B(0.0, 2100)],
      },
      {
        balloon: 'explosive',
        tip: 'Globo rojo: balas explosivas. Úsalas contra los grupos.',
        spawns: [A(-0.3, 800), D(0.45, 1500), A(0.2, 1500), B(-0.5, 1700), A(0.0, 1500), D(-0.55, 2000), B(0.6, 1700), A(-0.6, 1500), B(0.3, 1600)],
      },
      {
        spawns: [D(-0.4, 800), A(0.3, 1300), B(-0.2, 1400), A(0.5, 1300), B(0.0, 1500), A(-0.6, 1300), D(0.55, 1700), B(0.4, 1400), A(-0.1, 1300), B(-0.5, 1500), A(0.2, 1300)],
      },
    ],
  },
  {
    id: 'wall',
    title: 'Murete frente a la tienda',
    intro: 'El murete de hormigón frente a la tienda. El escaparate está roto: es la salida.',
    bg: 'v08-wall-bg',
    cover: 'v08-wall-cover',
    coverName: 'Murete de hormigón',
    occluder: occ('wall'),
    coverView: { x: 230, y: 830, zoom: 1.55, screenY: 0.42 },
    view: { vanishX: 170, horizonY: 597, laneHalfWidth: 3.6, roadOffsetM: 1.1, blocker: { near: 2.4, far: 4.8, edgeNear: 0.4, edgeFar: 0.66, side: -1 } },
    path: { shift: 0.3, spread: 0.6 },
    lanes: 3,
    spawnDistance: 24,
    fog: 0x5a5e64,
    fogAlpha: 0.45,
    rain: 3,
    bgScale: 1.14,
    glow: { x: 560, y: 470, s: 2.2, a: 0.34 },
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 12 },
    waves: [
      {
        banner: 'El Coloso',
        tip: 'El Coloso aguanta mucho y avisa antes de golpear: dispárale a la cabeza y córtale con el hacha cuando prepare el golpe.',
        spawns: [A(-0.3, 900), B(0.4, 1600), A(0.1, 1500), C(-0.1, 2200), D(0.5, 2600), B(-0.5, 2000), A(0.6, 1700), B(0.0, 1800), A(-0.6, 1600)],
      },
      {
        balloon: 'supply',
        tip: 'Globo azul: suministros. Varios lanzadores: cúbrete y responde entre lanzamientos.',
        spawns: [D(0.4, 800), A(-0.3, 1400), B(0.1, 1500), D(-0.5, 1600), A(0.5, 1400), B(-0.2, 1500), A(0.0, 1400), D(0.6, 2000), B(0.4, 1500), A(-0.6, 1400), B(-0.4, 1500), A(0.2, 1400)],
      },
      {
        banner: 'Última oleada',
        tip: 'Aguanta. El Coloso cierra la oleada: cuando caiga, corre hacia el escaparate.',
        spawns: [A(-0.3, 800), B(0.4, 1300), A(0.1, 1300), D(-0.5, 1500), A(0.5, 1300), B(-0.2, 1400), A(-0.6, 1400), B(0.6, 1400), D(0.45, 1600), A(0.0, 1300), B(-0.4, 1400), A(0.3, 1300), { ...C(0.1, 3200), elite: true }],
      },
    ],
  },
];
