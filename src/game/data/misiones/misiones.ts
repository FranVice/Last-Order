/**
 * 0.14 · Misiones narrativas opcionales: desvíos jugables con escenas propias que la
 * Comandante Vega ofrece por radio en momentos seguros (al llegar a un punto, antes de que
 * empiece su primera oleada). No son retos de puntuación: se entra, se cumple el objetivo
 * de cada escena (despejar y luego tocar lo que hay que rescatar o recuperar) y se vuelve
 * a la ruta en el mismo punto, con lo ganado.
 *
 * Encaje en la ruta real (carretera → almacén → bosque → pueblo):
 *   - Ambulancia  · Fase 1, en la curva de acceso (antes de la explanada).
 *   - Patrulla    · Fase 2, búnker B-17 en el collado (antes de la subida).
 *   - Casa        · Fase 2, una casa de labor en la ladera (antes del descenso).
 *   - Farmacia    · Fase 2, en las afueras del pueblo (antes de la entrada).
 * Pueblo, autopista y ciudad aún no existen: no se ofrece nada allí.
 *
 * 0.16 · cada misión tiene fondos, coberturas, objetos e infectados propios (aspectos con la IA
 * de su tipo: data/misiones/skins.ts). Arte: tools/v16_prepare_misiones.py, informe en
 * design/v0.16/INFORME_MISIONES.md.
 */
import type { MissionWave, StageDef } from '../../mission.ts';
import { FASE1 } from '../fase1/etapas.ts';
import { FASE2 } from '../fase2/etapas.ts';
import type { VegaMood } from '../../systems/radio.ts';
import { GAME_CONFIG } from '../../config.ts';
import { BAT_TEXTURE, type SkinSet } from './skins.ts';

export type MissionId = 'ambulancia' | 'patrulla' | 'casa' | 'farmacia';
export const MISSION_IDS: readonly MissionId[] = ['ambulancia', 'patrulla', 'casa', 'farmacia'];

export type DetourStageId =
  | 'amb-llegada'
  | 'amb-rescate'
  | 'amb-evacuacion'
  | 'bunker-entrada'
  | 'bunker-interior'
  | 'casa-entrada'
  | 'casa-habitacion'
  | 'casa-cocina'
  | 'casa-salida'
  | 'farmacia-exterior'
  | 'farmacia-interior';

/** 0.15 · Supervivientes aliados (sanitarios; 0.16 madre e hijo de la casa): aspecto y nombre. */
export type AllyLookId = 'medico' | 'medica' | 'madre' | 'hijo';
export const ALLY_LOOKS: Record<AllyLookId, { name: string; idle: string; walk: string; heightK?: number }> = {
  medico: { name: 'SANITARIO', idle: 'ally-medico-quieto', walk: 'ally-medico-camina' },
  medica: { name: 'SANITARIA', idle: 'ally-medica-quieta', walk: 'ally-medica-quieta' },
  madre: { name: 'MADRE', idle: 'ally-madre-quieta', walk: 'ally-madre-camina', heightK: 0.97 },
  hijo: { name: 'HIJO', idle: 'ally-hijo-quieto', walk: 'ally-hijo-camina', heightK: 0.78 },
};

/**
 * Lo que hay que hacer al despejar la escena: tocar lo que se rescata o recupera
 * (`spots`), rescatar a supervivientes en su sitio (`allies`) o escoltarlos (`escort`).
 * Sin nada de eso, la escena termina al despejarla.
 */
export interface DetourObjective {
  kind: 'rescue' | 'medicine' | 'intel' | 'signal' | 'escort' | 'clear';
  /** 0.15 · fondo del momento del objetivo (p. ej. el interior de la ambulancia al asomarse). */
  bg?: string;
  /** 0.15 · supervivientes quietos (px del lienzo, pies en `y`, altura `h`); se rescatan tocándolos. */
  allies?: { id: string; look: AllyLookId; x: number; y: number; h: number }[];
  /**
   * 0.15 · escolta: los aliados caminan desde `from` hasta `to` (m y carril) mientras llegan las
   * oleadas; si un infectado los alcanza se paran y pierden vida. Llegan todos = objetivo cumplido.
   */
  escort?: { id: string; look: AllyLookId; from: { distance: number; lane: number }; to: { distance: number; lane: number } }[];
  /** Rótulo sobre cada objeto («SUPERVIVIENTE\nToca para evacuar»). */
  label: string;
  /**
   * Cuántos hay (cada uno en su sitio del suelo, en px del lienzo). 0.16: cada uno puede llevar
   * su imagen (`tex`), su anchura en pantalla (`w`) y su rótulo (dos lotes de medicinas distintos).
   */
  spots: { x: number; y: number; tex?: string; w?: number; label?: string }[];
  /** 0.16 · texto del objetivo mientras se despeja la escena («Despeja la entrada»). */
  clearText?: string;
  /** Línea de Vega al terminar el objetivo de la escena. */
  done: string;
}

export interface MissionReward {
  coins: number;
  pistol: number;
  shotgun: number;
  heal: number;
  grenades?: number;
  /** Entrada del diario (información sobre la infección) que se desbloquea. */
  lore: string;
}

export interface SideMissionDef {
  id: MissionId;
  title: string;
  /** Botón de aceptar (por defecto «Aceptar misión»). */
  acceptLabel?: string;
  /** Icono de la misión (interfaz). */
  icon: 'rescue' | 'signal' | 'medicine' | 'patrol';
  /** Punto de la ruta al que se llega cuando se ofrece (y al que se vuelve). */
  at: string;
  phase: 1 | 2;
  offer: { text: string; mood: VegaMood };
  accepted: string;
  declined: string;
  complete: string;
  failed: string;
  stages: DetourStageId[];
  reward: MissionReward;
  /** Miniatura del ofrecimiento (recorte de la lámina conceptual). */
  thumb: string;
}

type S = MissionWave['spawns'][number];
const A = (lane: number, delayMs: number): S => ({ kind: 'walker', lane, delayMs });
const B = (lane: number, delayMs: number): S => ({ kind: 'runner', lane, delayMs });
const C = (lane: number, delayMs: number): S => ({ kind: 'brute', lane, delayMs });
const D = (lane: number, delayMs: number): S => ({ kind: 'thrower', lane, delayMs });
const K = (lane: number, delayMs: number): S => ({ kind: 'crow', lane, delayMs });
/** 0.16 · jefe de un desvío (sargento): coloso con más vida, barra y presentación propias. */
const CE = (lane: number, delayMs: number): S => ({ kind: 'brute', lane, delayMs, elite: true });
let pack = 900;
const W3 = (delayMs: number): S[] => {
  const id = ++pack;
  return [-0.5, 0.1, 0.55].map((lane, i) => ({ kind: 'wolf' as const, lane, delayMs: i === 0 ? delayMs : 300, pack: id }));
};

const base = (id: string): StageDef => [...FASE1, ...FASE2].find((s) => s.id === id)!;

/** Geometría de un punto de la ruta (encuadre, cobertura, niebla) con el fondo y la luz propios del desvío. */
function detour(from: string, o: Partial<StageDef> & Pick<StageDef, 'title' | 'intro' | 'waves' | 'waveSupply'> & { id: DetourStageId; objective: DetourObjective; mission: MissionId }): DetourStageDef {
  const b = base(from);
  return {
    ...b,
    phase: b.phase,
    occluder: undefined,
    coverView: undefined,
    ...o,
  } as DetourStageDef;
}

export interface DetourStageDef extends StageDef {
  mission: MissionId;
  objective: DetourObjective;
  /** Luz del fondo (tinte) para distinguir el desvío del punto de la ruta. */
  tint?: number;
}

/** 0.16 · cobertura baja en primer plano (asomado 12 %, a cubierto 25 %): no tapa a los infectados. */
const LOW = { coverFrame: { peek: 0.12, covered: 0.25 } } as const;
/** 0.16 · encuadre común de los fondos generados (720×1280, horizonte ≈ 42 %, fuga centrada). */
const VIEW_OUT = { vanishX: 360, horizonY: 540, laneHalfWidth: 2.7, roadOffsetM: 0 } as const;
const VIEW_IN = { vanishX: 360, horizonY: 530, laneHalfWidth: 2.2, roadOffsetM: 0 } as const;
const PATH = { shift: 0, spread: 0.6 } as const;

/** 0.16 · infectados propios de cada misión (mismo comportamiento que su tipo, otras poses). */
const AMB: SkinSet = { walker: 'amb_paciente', runner: 'amb_paramedico', brute: 'amb_conductor' };
const BK: SkinSet = { walker: 'bk_soldado', runner: 'bk_corredor', brute: 'bk_sargento', wolf: 'bk_lobo' };
const CS: SkinSet = { walker: 'cs_granjero', runner: 'cs_granjera', brute: 'cs_abuelo', wolf: 'cs_perro' };
const FM: SkinSet = { walker: 'fm_farmaceutico', runner: 'fm_saqueador', thrower: 'fm_cliente', brute: 'fm_vigilante' };

export const DETOUR_STAGES: DetourStageDef[] = [
  // ---------- Ambulancia (Fase 1) · 0.15: tres escenas con arte propio ----------
  // Llegada: la carretera secundaria con la ambulancia accidentada en el arcén (mismo encuadre
  // que la ruta: horizonte ≈ 42 %, fuga centrada). 0.16: barrera con reflejos azules de las luces.
  detour('container', {
    id: 'amb-llegada',
    mission: 'ambulancia',
    title: 'Señal de emergencia',
    intro: 'Una ambulancia accidentada contra el guardarraíl, con las luces de emergencia encendidas.',
    bg: 'amb-llegada',
    bgScale: 1,
    cover: 'm16-cov-barrera',
    coverName: 'Barrera de hormigón',
    ...LOW,
    view: { vanishX: 384, horizonY: 545, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 560, y: 470, s: 1.0, a: 0.32 },
    skins: AMB,
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [
      { banner: 'Llegada', tip: 'Las luces los atraen. Despeja la carretera antes de acercarte a la ambulancia.', spawns: [A(-0.3, 900), A(0.3, 1500), B(0.0, 1600), A(0.5, 1400), A(-0.5, 1300)] },
      { tip: 'El del chaleco reflectante es un paramédico: corre.', spawns: [B(0.4, 800), A(-0.2, 1200), B(-0.5, 1400), A(0.2, 1300), B(0.1, 1500), A(-0.4, 1300)] },
    ],
    objective: { kind: 'clear', label: '', spots: [], done: 'Carretera despejada. Las puertas traseras están abiertas: acércate.' },
  }),
  // Rescate: las puertas traseras abiertas; al despejar, la vista entra al interior y los dos
  // sanitarios (figuras independientes del fondo) se rescatan tocándolos. 0.16: camilla volcada.
  detour('van', {
    id: 'amb-rescate',
    mission: 'ambulancia',
    title: 'Puertas traseras',
    intro: 'Las puertas traseras abiertas. Dentro, luz blanca y alguien que se mueve.',
    bg: 'amb-puertas',
    bgScale: 1,
    cover: 'm16-cov-camilla',
    coverName: 'Camilla volcada',
    ...LOW,
    view: { vanishX: 364, horizonY: 535, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 364, y: 430, s: 1.2, a: 0.28 },
    skins: AMB,
    maxAlive: 5,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [
      { tip: 'Salen de detrás de la ambulancia. Que no lleguen a las puertas.', spawns: [A(-0.4, 800), B(0.4, 1300), A(0.1, 1300), A(-0.6, 1400), B(0.6, 1400), A(0.0, 1200)] },
      { spawns: [B(-0.3, 800), A(0.4, 1200), B(0.2, 1300), A(-0.5, 1300), D(0.55, 1800), A(0.0, 1300), B(-0.1, 1400)] },
    ],
    objective: {
      kind: 'rescue',
      label: '',
      spots: [],
      bg: 'amb-interior',
      allies: [
        { id: 'medico', look: 'medico', x: 236, y: 1010, h: 560 },
        { id: 'medica', look: 'medica', x: 486, y: 985, h: 535 },
      ],
      done: 'Los tengo a los dos. Ahora sácalos de ahí: vienen más por la carretera.',
    },
  }),
  // Evacuación: de vuelta en la carretera, ya al amanecer y con niebla (0.16), los sanitarios
  // caminan desde la ambulancia hasta tu posición mientras llegan oleadas cada vez más densas.
  detour('container', {
    id: 'amb-evacuacion',
    mission: 'ambulancia',
    title: 'Evacuación',
    intro: 'Amanece entre la niebla. Los sanitarios salen de la ambulancia hacia ti: cúbrelos hasta que lleguen.',
    bg: 'amb-amanecer',
    bgScale: 1,
    cover: 'm16-cov-barrera',
    coverName: 'Barrera de hormigón',
    ...LOW,
    view: { vanishX: 372, horizonY: 550, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 525, y: 560, s: 0.9, a: 0.22 },
    fog: 0x7d8a9a,
    fogAlpha: 0.6,
    skins: AMB,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 2, heal: 0 },
    waves: [
      { banner: 'Evacuación', tip: 'No dispares a los sanitarios (anillo verde). Abate a los que se les acerquen.', spawns: [A(-0.2, 1200), B(0.5, 1400), A(0.2, 1300), A(-0.5, 1300), B(0.0, 1500)] },
      { spawns: [B(0.3, 800), A(-0.3, 1100), B(-0.5, 1200), A(0.5, 1100), B(0.1, 1200), A(-0.1, 1100), B(0.6, 1300)] },
      { tip: 'El conductor de la ambulancia: grande y lento. A la cabeza.', spawns: [B(-0.2, 700), B(0.4, 900), A(0.0, 900), C(0.3, 1500), B(-0.5, 900), A(0.5, 900), B(0.1, 1000), A(-0.4, 900)] },
    ],
    objective: {
      kind: 'escort',
      label: '',
      spots: [],
      clearText: 'Escolta a los sanitarios',
      escort: [
        { id: 'medico', look: 'medico', from: { distance: 13.5, lane: 0.3 }, to: { distance: 2.6, lane: -0.5 } },
        { id: 'medica', look: 'medica', from: { distance: 16.5, lane: 0.85 }, to: { distance: 3.2, lane: -0.05 } },
      ],
      done: 'Están a salvo. Buen trabajo.',
    },
  }),

  // ---------- Patrulla desaparecida (Fase 2) · 0.16: búnker B-17 con arte propio ----------
  // Entrada: puerta blindada en la roca del collado, nieve y barro, luz roja de aviso.
  detour('stream', {
    id: 'bunker-entrada',
    mission: 'patrulla',
    title: 'Búnker B-17',
    intro: 'Una puerta blindada entre la roca, entreabierta. Marcas de arrastre en la nieve hacia dentro.',
    bg: 'm16-bunker-entrada',
    bgScale: 1,
    cover: 'm16-cov-sacos',
    coverName: 'Sacos terreros',
    ...LOW,
    view: VIEW_OUT,
    path: PATH,
    fog: 0x4c5868,
    fogAlpha: 0.45,
    rain: 1,
    glow: undefined,
    skins: BK,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [
      { banner: 'Búnker B-17', tip: 'Lobos con el pelo empapado rondando la entrada. Aguanta tras los sacos.', spawns: [...W3(900), A(0.2, 1800), B(-0.4, 2000), A(0.5, 1500)] },
    ],
    objective: { kind: 'signal', label: 'PUERTA BLINDADA\nToca para abrirla', spots: [{ x: 360, y: 720 }], clearText: 'Despeja la entrada', done: 'La puerta cede. Dentro solo hay luz de emergencia. Ten cuidado.' },
  }),
  // Interior: pasillo de hormigón con taquillas, tuberías, luz roja y el terminal verde al fondo.
  // Murciélagos por los conductos (IA de ave) y el sargento al final.
  detour('stream', {
    id: 'bunker-interior',
    mission: 'patrulla',
    title: 'Interior del búnker',
    intro: 'Pasillos de hormigón, taquillas abiertas y luz roja de emergencia. Al fondo, un terminal aún parpadea.',
    bg: 'm16-bunker-interior',
    bgScale: 1,
    cover: 'm16-cov-caja',
    coverName: 'Caja de munición',
    ...LOW,
    view: VIEW_IN,
    path: PATH,
    lanes: 3,
    spawnDistance: 17,
    fog: 0x2a1618,
    fogAlpha: 0.3,
    rain: 0,
    glow: undefined,
    skins: BK,
    birdTexture: BAT_TEXTURE,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 12 },
    waves: [
      { tip: 'Llevan uniforme. Son de la patrulla.', spawns: [A(-0.3, 900), A(0.3, 1200), B(0.0, 1400), A(0.5, 1600), A(-0.5, 1300), B(0.3, 1300)] },
      { tip: 'Algo chilla en los conductos: murciélagos. Dispárales en el picado.', spawns: [K(-1, 900), B(0.2, 1200), K(1, 1300), A(-0.2, 1200), B(-0.4, 1300), K(-1, 1400)] },
      { banner: 'El sargento', tip: 'El sargento de la patrulla. Máscara rota, chaleco pesado: a la cabeza y cúbrete cuando cargue.', spawns: [A(-0.4, 800), CE(0.1, 1400), B(0.4, 2600), A(-0.2, 1800)] },
    ],
    objective: {
      kind: 'intel',
      label: '',
      spots: [
        { x: 200, y: 800, tex: 'm16-diario', w: 115, label: 'DIARIO\nTócalo' },
        { x: 530, y: 780, tex: 'm16-terminal', w: 150, label: 'TERMINAL\nTócalo' },
      ],
      clearText: 'Despeja el pasillo',
      done: 'Lo tengo todo. La patrulla bajó al pueblo a por agua limpia… y no volvió. Sal de ahí.',
    },
  }),

  // ---------- Rescate de supervivientes (Fase 2) · 0.16: cuatro escenas con arte propio ----------
  // Entrada: casa de piedra en la ladera al atardecer, ventanas tapiadas, luz en la planta baja.
  detour('descent', {
    id: 'casa-entrada',
    mission: 'casa',
    title: 'Casa de labor',
    intro: 'Una casa de piedra en la ladera, con las ventanas tapiadas. Hay luz en la planta baja.',
    bg: 'm16-casa-entrada',
    bgScale: 1,
    cover: 'm16-cov-terraplen-entrada',
    coverName: 'Terraplén',
    ...LOW,
    view: VIEW_OUT,
    path: PATH,
    fog: 0x4e5262,
    fogAlpha: 0.4,
    rain: 0,
    glow: { x: 210, y: 525, s: 0.7, a: 0.34 },
    skins: CS,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [{ banner: 'Señal de auxilio', tip: 'Los de la granja rodean la casa. Despeja la entrada.', spawns: [A(-0.3, 900), B(0.3, 1300), A(0.0, 1200), B(-0.5, 1300), A(0.5, 1200), A(-0.1, 1400)] }],
    objective: { kind: 'signal', label: 'PUERTA\nToca para entrar', spots: [{ x: 360, y: 720 }], clearText: 'Despeja la entrada', done: 'Dentro. Asegura las habitaciones una a una.' },
  }),
  // Salón (id «casa-habitacion», que ya existía en la 0.14): chimenea encendida y muebles contra las puertas.
  detour('descent', {
    id: 'casa-habitacion',
    mission: 'casa',
    title: 'Salón',
    intro: 'La chimenea aún arde. Muebles contra las puertas y una voz que pide ayuda desde la cocina.',
    bg: 'm16-casa-salon',
    bgScale: 1,
    cover: 'm16-cov-sofa',
    coverName: 'Sofá volcado',
    ...LOW,
    view: VIEW_IN,
    path: PATH,
    spawnDistance: 15,
    fog: 0x2a2018,
    fogAlpha: 0.25,
    rain: 0,
    glow: { x: 110, y: 620, s: 1.0, a: 0.36 },
    skins: CS,
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [
      { tip: 'Primera habitación. Despacio.', spawns: [A(-0.2, 800), B(0.3, 1200), A(0.4, 1300), A(-0.5, 1200)] },
      { tip: 'El abuelo de la casa, con la horca. Que no se te acerque.', spawns: [B(-0.3, 800), A(0.2, 1100), B(0.5, 1200), A(-0.4, 1100), C(0.0, 2400)] },
    ],
    objective: { kind: 'clear', label: '', spots: [], clearText: 'Despeja el salón', done: 'Salón despejado. La voz viene de la cocina.' },
  }),
  // Cocina: madre e hijo escondidos; se rescatan tocándolos (nunca reciben disparos).
  detour('descent', {
    id: 'casa-cocina',
    mission: 'casa',
    title: 'Cocina',
    intro: 'Platos rotos y una silla volcada. Detrás de la mesa, alguien contiene la respiración.',
    bg: 'm16-casa-cocina',
    bgScale: 1,
    cover: 'm16-cov-mesa',
    coverName: 'Mesa de la cocina',
    ...LOW,
    view: VIEW_IN,
    path: PATH,
    spawnDistance: 14,
    fog: 0x22201e,
    fogAlpha: 0.25,
    rain: 0,
    glow: { x: 350, y: 220, s: 0.8, a: 0.3 },
    skins: CS,
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [{ tip: 'Entran por la puerta de atrás. Que no lleguen a la mesa.', spawns: [B(-0.3, 800), A(0.3, 1100), B(0.4, 1200), A(-0.4, 1100), A(0.0, 1300), B(0.2, 1200)] }],
    objective: {
      kind: 'rescue',
      label: '',
      spots: [],
      clearText: 'Despeja la cocina',
      allies: [
        { id: 'madre', look: 'madre', x: 250, y: 1000, h: 520 },
        { id: 'hijo', look: 'hijo', x: 470, y: 1010, h: 410 },
      ],
      done: 'Madre e hijo, ilesos. Salid por la ladera: os cubro.',
    },
  }),
  // Salida: el sendero baja por la ladera con el pueblo iluminado al fondo; madre e hijo bajan
  // hacia ti (punto seguro) y los perros de la granja los han olido.
  detour('descent', {
    id: 'casa-salida',
    mission: 'casa',
    title: 'Evacuación',
    intro: 'Madre e hijo bajan por el sendero hacia ti. Abajo, las luces del pueblo. Los perros los han olido.',
    bg: 'm16-casa-salida',
    bgScale: 1,
    cover: 'm16-cov-terraplen-salida',
    coverName: 'Terraplén',
    ...LOW,
    view: VIEW_OUT,
    path: PATH,
    fog: 0x3e4858,
    fogAlpha: 0.4,
    rain: 0,
    glow: { x: 520, y: 520, s: 0.8, a: 0.22 },
    skins: CS,
    maxAlive: 5,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [
      { banner: 'Evacuación', tip: 'No dispares a los supervivientes (anillo verde). Los perros van a por ellos.', spawns: [...W3(1000), B(0.3, 1800), A(-0.2, 1300)] },
      { spawns: [B(-0.3, 900), A(0.4, 1100), ...W3(1600), B(0.1, 1500), A(-0.5, 1200)] },
    ],
    objective: {
      kind: 'escort',
      label: '',
      spots: [],
      clearText: 'Escolta a madre e hijo',
      escort: [
        { id: 'madre', look: 'madre', from: { distance: 12.5, lane: 0.2 }, to: { distance: 2.6, lane: -0.45 } },
        { id: 'hijo', look: 'hijo', from: { distance: 14.5, lane: 0.6 }, to: { distance: 3.2, lane: 0.0 } },
      ],
      done: 'Recibido. Están a salvo. Buen trabajo.',
    },
  }),

  // ---------- Suministros médicos (Fase 2) · 0.16: farmacia con arte propio ----------
  // Exterior: calle de noche con la cruz verde de neón y el escaparate roto.
  detour('village', {
    id: 'farmacia-exterior',
    mission: 'farmacia',
    title: 'Farmacia',
    intro: 'La cruz verde aún parpadea sobre la puerta. El escaparate está roto.',
    bg: 'm16-farmacia-exterior',
    bgScale: 1,
    cover: 'v09-hood-cover',
    coverName: 'Capó de un coche',
    ...LOW,
    view: VIEW_OUT,
    path: PATH,
    fog: 0x2e403a,
    fogAlpha: 0.42,
    rain: 2,
    glow: { x: 175, y: 160, s: 0.8, a: 0.3 },
    skins: FM,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [{ banner: 'Farmacia', tip: 'La cruz los atrae. La clienta lanza frascos: cúbrete cuando eche el brazo atrás.', spawns: [A(-0.3, 900), B(0.3, 1300), A(0.0, 1200), D(0.5, 1500), B(-0.4, 1200), A(0.4, 1100), B(0.1, 1300)] }],
    objective: { kind: 'signal', label: 'PUERTA DE LA FARMACIA\nToca para entrar', spots: [{ x: 360, y: 720 }], clearText: 'Despeja la calle', done: 'Dentro. Busca antibióticos y vendas en la trastienda.' },
  }),
  // Interior: estanterías volcadas, mostrador y la puerta de la trastienda al fondo.
  detour('village', {
    id: 'farmacia-interior',
    mission: 'farmacia',
    title: 'Interior de la farmacia',
    intro: 'Estanterías volcadas y cajas por el suelo. La trastienda está detrás del mostrador.',
    bg: 'm16-farmacia-interior',
    bgScale: 1,
    cover: 'm16-cov-estanteria',
    coverName: 'Estantería volcada',
    ...LOW,
    view: VIEW_IN,
    path: PATH,
    spawnDistance: 16,
    fog: 0x16302a,
    fogAlpha: 0.3,
    rain: 0,
    glow: undefined,
    skins: FM,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 12 },
    waves: [
      { tip: 'Coge lo que puedas y sal.', spawns: [B(-0.3, 800), A(0.3, 1100), D(0.5, 1500), B(0.0, 1200), A(-0.5, 1100)] },
      { tip: 'El vigilante de la tienda sale de la trastienda. Pega fuerte.', spawns: [A(0.2, 900), B(-0.4, 1100), C(0.0, 1800), D(-0.5, 1600), B(0.4, 1200)] },
    ],
    objective: {
      kind: 'medicine',
      label: '',
      spots: [
        { x: 200, y: 800, tex: 'm16-antibioticos', w: 145, label: 'ANTIBIÓTICOS\nTócalos' },
        { x: 530, y: 780, tex: 'm16-vendas', w: 130, label: 'VENDAS\nTócalas' },
      ],
      clearText: 'Despeja la farmacia',
      done: 'Con eso aguantan semanas. Sal de ahí y sigue hacia el pueblo.',
    },
  }),
];

export const SIDE_MISSIONS: readonly SideMissionDef[] = [
  {
    id: 'ambulancia',
    title: 'Señal de emergencia',
    acceptLabel: 'Investigar',
    icon: 'signal',
    at: 'van',
    phase: 1,
    offer: { text: 'Tenemos una petición de auxilio. Una ambulancia ha quedado aislada. Hay dos sanitarios atrapados. ¿Puedes investigar?', mood: 'alert' },
    accepted: 'Recibido. La señal viene de la carretera secundaria. Ve con cuidado: las luces atraen a todo lo que se mueve.',
    declined: 'Entendido. Sigue hacia el almacén; pasaré el aviso a quien pueda.',
    complete: 'Rescate confirmado: dos sanitarios a salvo. Dicen que el puesto de la montaña pidió ambulancias hace cuatro días y luego nada. Vuelve a la ruta.',
    failed: 'Hemos perdido a los sanitarios. No es culpa tuya. Vuelve a la ruta.',
    stages: ['amb-llegada', 'amb-rescate', 'amb-evacuacion'],
    reward: { ...GAME_CONFIG.sideMissions.ambulancia.reward, lore: 'El puesto de la montaña pidió ambulancias hace cuatro días. Después dejó de transmitir.' },
    thumb: 'mission-thumb-ambulancia',
  },
  {
    id: 'patrulla',
    title: 'Patrulla desaparecida',
    icon: 'patrol',
    at: 'pass',
    phase: 2,
    offer: { text: 'El búnker B-17 está a un paso del collado. La patrulla del puesto se refugió ahí. Si queda algo, lo necesito. ¿Entras o seguimos?', mood: 'decided' },
    accepted: 'Bien. Busca el diario de la patrulla. Quiero saber qué pasó.',
    declined: 'De acuerdo. Quizá en otro momento.',
    complete: 'El diario lo cuenta: la infección también pasa a los animales y el agua del valle no es segura. La patrulla bajó al pueblo.',
    failed: 'Sin noticias del búnker. Vuelve a la ruta.',
    stages: ['bunker-entrada', 'bunker-interior'],
    reward: { coins: 70, pistol: 20, shotgun: 6, heal: 20, grenades: 1, lore: 'La infección también pasa a los animales. El agua del valle no es segura. La patrulla bajó al pueblo y no volvió.' },
    thumb: 'mission-thumb-patrulla',
  },
  {
    id: 'casa',
    title: 'Rescate de supervivientes',
    icon: 'rescue',
    at: 'descent',
    phase: 2,
    offer: { text: 'Señal de auxilio desde una casa en la ladera: hay supervivientes atrapados. ¿Procedemos al rescate?', mood: 'worried' },
    accepted: 'Gracias. Son una madre y su hijo. Asegura las habitaciones y sácalos de ahí.',
    declined: 'Entendido… Sigue la ruta. Mandaré a alguien cuando pueda.',
    complete: 'Supervivientes evacuados. Dicen que en el pueblo hay más gente escondida en la iglesia.',
    failed: 'Perdimos la señal de la casa. Sigue hacia el pueblo.',
    stages: ['casa-entrada', 'casa-habitacion', 'casa-cocina', 'casa-salida'],
    reward: { ...GAME_CONFIG.sideMissions.casa.reward, lore: 'Hay supervivientes escondidos en la iglesia del pueblo.' },
    thumb: 'mission-thumb-casa',
  },
  {
    id: 'farmacia',
    title: 'Suministros médicos',
    icon: 'medicine',
    at: 'village',
    phase: 2,
    offer: { text: 'Los supervivientes necesitan medicinas. Hay una farmacia en las afueras, a dos calles. Peligroso, pero cerca. ¿Vas?', mood: 'info' },
    accepted: 'Recibido. Antibióticos y vendas. Entra y sal rápido.',
    declined: 'De acuerdo. Ahórrate el riesgo.',
    complete: 'Medicinas en camino. Con eso aguantarán. Ahora, el pueblo.',
    failed: 'Lo dejamos. Sigue hacia el pueblo.',
    stages: ['farmacia-exterior', 'farmacia-interior'],
    reward: { coins: 50, pistol: 15, shotgun: 4, heal: 40, lore: 'Los mordidos tardan horas en cambiar. Los antibióticos no lo frenan, pero bajan la fiebre.' },
    thumb: 'mission-thumb-farmacia',
  },
];

export function missionDef(id: MissionId): SideMissionDef {
  return SIDE_MISSIONS.find((m) => m.id === id)!;
}

export function detourStage(id: string): DetourStageDef | undefined {
  return DETOUR_STAGES.find((s) => s.id === id);
}

export function isDetourStage(id: unknown): id is DetourStageId {
  return typeof id === 'string' && DETOUR_STAGES.some((s) => s.id === id);
}

/** Misión que se ofrece al llegar a un punto de la ruta (o null). */
export function missionAt(stageId: string): SideMissionDef | null {
  return SIDE_MISSIONS.find((m) => m.at === stageId) ?? null;
}
