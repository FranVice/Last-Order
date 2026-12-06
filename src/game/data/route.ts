/**
 * Fase 1 (0.8): cuatro puntos de cobertura y 13 oleadas.
 * Punto de partida: design/v0.8/OLEADAS_PROPUESTA.json. Mismo número de enemigos
 * por tipo y oleada; ritmo, carriles, distancias y concurrencia ajustados tras las
 * pruebas (como mucho 4–5 vivos a la vez, uno ataca cada vez).
 *
 *  1. Coche abandonado  · oleadas 1–4  · A/B      · disparo, recarga y cobertura.
 *  2. Barrera          · oleadas 5–7  · A/B      · la 7 la cierra el Coloso; al caer, otro parte la barrera.
 *  3. Furgón volcado    · oleadas 8–10 · A/B/D    · el lanzador: recoge, prepara y lanza.
 *  4. Murete (tienda)   · oleadas 11–13· A/B/C/D  · combate y carrera al escaparate; fusil en el umbral.
 *  5. Almacén (0.9.1)   · oleadas 14–16· A/B/C/D + cuervos · más presión; el Coloso cierra la fase.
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
/** Cuervo contaminado: entra volando por el lado del carril (negativo izquierda, positivo derecha). */
const K = (lane: number, delayMs: number): S => ({ kind: 'crow', lane, delayMs });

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
    intro: 'La carretera hacia el almacén. La radio calla. Coches abandonados en el arcén.',
    bg: 'v09-car-bg',
    // Coche rojo abandonado (≈19 m, a la derecha): los infectados lo rodean y quien pasa detrás queda tapado.
    occluder: { key: 'v09-car-red-occ', x: 535, y: 530 },
    cover: 'v09-hood-cover',
    coverName: 'Capó del coche',
    coverFrame: { peek: 0.12, covered: 0.25 },
    view: { vanishX: 370, horizonY: 548, laneHalfWidth: 3.4, roadOffsetM: -0.3, blocker: { near: 17.5, far: 23, edgeNear: 2.8, edgeFar: 2.8, side: 1 } },
    path: { shift: 0.1, spread: 0.65 },
    lanes: 3,
    spawnDistance: 25,
    fog: 0x56626e,
    fogAlpha: 0.55,
    rain: 3,
    bgScale: 1.08,
    glow: { x: 628, y: 282, s: 1.0, a: 0.28 },
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [
      {
        tip: 'Toca al infectado para disparar justo ahí. A la cabeza hace más daño.',
        spawns: [FIRST_INFECTED, A(0.42, 3600)],
      },
      {
        tip: 'Quince balas por cargador. Al vaciarlo, pulsa para recargar.',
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
    title: 'Barrera de hormigón',
    intro: 'La curva antes del almacén. Una barrera de hormigón. Algo pesado se mueve en la niebla.',
    bg: 'v09-barrier-bg',
    cover: 'v09-barrier-cover',
    coverName: 'Barrera de hormigón',
    coverFrame: { peek: 0.12, covered: 0.25 },
    view: { vanishX: 400, horizonY: 578, laneHalfWidth: 3.0, roadOffsetM: 0 },
    path: { shift: 0.05, spread: 0.6 },
    lanes: 2,
    spawnDistance: 25,
    fog: 0x56626e,
    fogAlpha: 0.55,
    rain: 3,
    bgScale: 1.08,
    glow: { x: 476, y: 470, s: 1.1, a: 0.3 },
    maxAlive: 5,
    waveSupply: { pistol: 9, shotgun: 2, heal: 8 },
    waves: [
      {
        grant: 'shotgun',
        tip: 'Escopeta junto a la barrera: cambia de arma abajo a la izquierda. Rinde de cerca y alcanza a varios.',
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
    coverView: { x: 250, y: 450, zoom: 1.25, screenY: 0.58 },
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
  {
    id: 'warehouse',
    title: 'Almacén',
    intro: 'Dentro del almacén. Estanterías, palés y algo que aletea entre las vigas.',
    bg: 'v08-warehouse',
    cover: 'v09-barrier-indoor-cover',
    coverName: 'Barrera de la zona de carga',
    coverFrame: { peek: 0.12, covered: 0.25 },
    view: { vanishX: 346, horizonY: 792, laneHalfWidth: 2.8 },
    path: { shift: 0.05, spread: 0.6 },
    lanes: 3,
    spawnDistance: 22,
    fog: 0x34405a,
    fogAlpha: 0.35,
    rain: 0,
    bgScale: 1.55,
    glow: { x: 330, y: 320, s: 1.6, a: 0.22 },
    maxAlive: 6,
    waveSupply: { pistol: 12, shotgun: 3, heal: 15 },
    waves: [
      {
        banner: 'El almacén',
        tip: 'Cuervos entre las vigas: cuando graznan, se lanzan. Dispárales en el picado o cúbrete y se estrellan.',
        spawns: [A(-0.3, 900), B(0.4, 1300), K(-1, 1200), A(0.1, 1200), B(-0.5, 1300), A(0.5, 1200), K(1, 1600), B(0.0, 1300), A(-0.6, 1200), B(0.3, 1300)],
      },
      {
        balloon: 'supply',
        tip: 'Lanzadores entre las estanterías y una bandada encima: cúbrete entre lanzamientos y vigila el aire.',
        spawns: [D(0.4, 800), B(-0.3, 1200), K(-1, 1000), A(0.2, 1100), K(1, 1300), D(-0.5, 1500), B(0.5, 1100), A(-0.2, 1100), K(-1, 1600), B(0.0, 1200), A(0.6, 1100), D(0.1, 1500), B(-0.6, 1100)],
      },
      {
        banner: 'Última oleada',
        tip: 'El Coloso vuelve. Detrás de él, al fondo del almacén, espera alguien más.',
        spawns: [B(-0.3, 800), A(0.4, 1000), K(1, 900), B(0.1, 1000), D(-0.5, 1300), K(-1, 1100), A(0.5, 1000), B(-0.2, 1000), C(0.3, 2200), K(1, 1200), B(0.6, 1000), A(-0.6, 1000), D(0.45, 1400), K(-1, 1300), B(0.0, 1000), { ...C(-0.1, 3000), elite: true }],
      },
      {
        // 0.10 · El Encargado al fondo del almacén, antes de salir al bosque. Punto de control justo antes.
        banner: 'El Encargado',
        boss: true,
        tip: 'Se esconde tras su cajón: dispara cuando se asome y cúbrete cuando levante la herramienta. Sus empleados salen por los pasillos.',
        spawns: [{ kind: 'foreman', lane: 0.5, delayMs: 900, distance: 9.5 }],
      },
    ],
  },
];
