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
 * Los enemigos son los de la ruta. Los fondos son PROVISIONALES (reutilizan los de la ruta
 * con otra luz) hasta tener los de cada misión: ver design/v0.14/INVENTARIO_ARTE.md.
 */
import type { MissionWave, StageDef } from '../../mission.ts';
import { FASE1 } from '../fase1/etapas.ts';
import { FASE2 } from '../fase2/etapas.ts';
import type { VegaMood } from '../../systems/radio.ts';
import { GAME_CONFIG } from '../../config.ts';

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
  | 'casa-salida'
  | 'farmacia-exterior'
  | 'farmacia-interior';

/** 0.15 · Supervivientes aliados (sanitarios): aspecto y nombre. */
export type AllyLookId = 'medico' | 'medica';
export const ALLY_LOOKS: Record<AllyLookId, { name: string; idle: string; walk: string }> = {
  medico: { name: 'SANITARIO', idle: 'ally-medico-quieto', walk: 'ally-medico-camina' },
  medica: { name: 'SANITARIA', idle: 'ally-medica-quieta', walk: 'ally-medica-quieta' },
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
  /** Cuántos hay (cada uno en su sitio del suelo, en px del lienzo). */
  spots: { x: number; y: number }[];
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
const H = (lane: number, delayMs: number): S => ({ kind: 'hunter', lane, delayMs });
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

export const DETOUR_STAGES: DetourStageDef[] = [
  // ---------- Ambulancia (Fase 1) · 0.15: tres escenas con arte propio ----------
  // Llegada: la carretera secundaria con la ambulancia accidentada en el arcén (mismo encuadre
  // que la ruta: horizonte ≈ 42 %, fuga centrada). Cobertura: la barrera de hormigón de la curva.
  detour('container', {
    id: 'amb-llegada',
    mission: 'ambulancia',
    title: 'Señal de emergencia',
    intro: 'Una ambulancia accidentada contra el guardarraíl, con las luces de emergencia encendidas.',
    bg: 'amb-llegada',
    bgScale: 1,
    view: { vanishX: 384, horizonY: 545, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 560, y: 470, s: 1.0, a: 0.32 },
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [
      { banner: 'Llegada', tip: 'Las luces los atraen. Despeja la carretera antes de acercarte a la ambulancia.', spawns: [A(-0.3, 900), A(0.3, 1500), B(0.0, 1600), A(0.5, 1400), A(-0.5, 1300)] },
      { tip: 'Uno de ellos lleva uniforme sanitario: es rápido.', spawns: [B(0.4, 800), A(-0.2, 1200), B(-0.5, 1400), A(0.2, 1300), B(0.1, 1500), A(-0.4, 1300)] },
    ],
    objective: { kind: 'clear', label: '', spots: [], done: 'Carretera despejada. Las puertas traseras están abiertas: acércate.' },
  }),
  // Rescate: las puertas traseras abiertas; al despejar, la vista entra al interior y los dos
  // sanitarios (figuras independientes del fondo) se rescatan tocándolos.
  detour('van', {
    id: 'amb-rescate',
    mission: 'ambulancia',
    title: 'Puertas traseras',
    intro: 'Las puertas traseras abiertas. Dentro, luz blanca y alguien que se mueve.',
    bg: 'amb-puertas',
    bgScale: 1,
    view: { vanishX: 364, horizonY: 535, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 364, y: 430, s: 1.2, a: 0.28 },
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
  // Evacuación: de vuelta en la carretera, los sanitarios caminan desde la ambulancia hasta tu
  // posición (punto seguro) mientras llegan oleadas cada vez más densas.
  detour('container', {
    id: 'amb-evacuacion',
    mission: 'ambulancia',
    title: 'Evacuación',
    intro: 'Los sanitarios salen de la ambulancia hacia ti. Cúbrelos hasta que lleguen.',
    bg: 'amb-llegada',
    bgScale: 1,
    tint: 0xd8d8e8,
    view: { vanishX: 384, horizonY: 545, laneHalfWidth: 3.0, roadOffsetM: 0 },
    glow: { x: 560, y: 470, s: 1.0, a: 0.32 },
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 2, heal: 0 },
    waves: [
      { banner: 'Evacuación', tip: 'No dispares a los sanitarios (anillo verde). Abate a los que se les acerquen.', spawns: [A(-0.2, 1200), B(0.5, 1400), A(0.2, 1300), A(-0.5, 1300), B(0.0, 1500)] },
      { spawns: [B(0.3, 800), A(-0.3, 1100), B(-0.5, 1200), A(0.5, 1100), B(0.1, 1200), A(-0.1, 1100), B(0.6, 1300)] },
      { spawns: [B(-0.2, 700), B(0.4, 900), A(0.0, 900), C(0.3, 1500), B(-0.5, 900), A(0.5, 900), B(0.1, 1000), A(-0.4, 900)] },
    ],
    objective: {
      kind: 'escort',
      label: '',
      spots: [],
      escort: [
        { id: 'medico', look: 'medico', from: { distance: 13.5, lane: 0.3 }, to: { distance: 2.6, lane: -0.5 } },
        { id: 'medica', look: 'medica', from: { distance: 16.5, lane: 0.85 }, to: { distance: 3.2, lane: -0.05 } },
      ],
      done: 'Están a salvo. Buen trabajo.',
    },
  }),

  // ---------- Patrulla desaparecida (Fase 2) ----------
  detour('stream', {
    id: 'bunker-entrada',
    mission: 'patrulla',
    title: 'Búnker B-17',
    intro: 'Una puerta blindada entre la roca, entreabierta. Marcas de arrastre hacia dentro.',
    tint: 0xa8b8c8,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [{ banner: 'Búnker B-17', tip: 'Lobos rondando la entrada. Aguanta tras la roca.', spawns: [...W3(900), A(0.2, 1800), H(-0.4, 2200)] }],
    objective: { kind: 'signal', label: 'PUERTA BLINDADA\nToca para abrirla', spots: [{ x: 330, y: 740 }], done: 'La puerta cede. Dentro no hay luz. Ten cuidado.' },
  }),
  detour('warehouse', {
    id: 'bunker-interior',
    mission: 'patrulla',
    title: 'Interior del búnker',
    intro: 'Pasillos de hormigón, taquillas abiertas y un terminal que aún parpadea.',
    tint: 0x90a8c0,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 12 },
    waves: [
      { tip: 'Llevan uniforme. Son de la patrulla.', spawns: [A(-0.3, 900), A(0.3, 1200), B(0.0, 1400), D(0.5, 1600), A(-0.5, 1300), B(0.3, 1300)] },
      { tip: 'Algo vuela en los conductos.', spawns: [K(-1, 900), B(0.2, 1200), K(1, 1300), A(-0.2, 1200), C(0.1, 2400)] },
    ],
    objective: { kind: 'intel', label: 'DIARIO DE LA PATRULLA\nToca para recuperarlo', spots: [{ x: 360, y: 900 }], done: 'Lo tengo. La patrulla bajó al pueblo a por agua limpia… y no volvió. Sal de ahí.' },
  }),

  // ---------- Casa (Fase 2) ----------
  detour('village', {
    id: 'casa-entrada',
    mission: 'casa',
    title: 'Casa de labor',
    intro: 'Una casa en la ladera con una luz encendida en la planta baja. Alguien ha clavado tablas en las ventanas.',
    tint: 0xd8c0a0,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [{ banner: 'Señal de auxilio', tip: 'Rodean la casa. Despeja la entrada.', spawns: [A(-0.3, 900), B(0.3, 1300), A(0.0, 1200), B(-0.5, 1300), A(0.5, 1200), D(0.0, 1800)] }],
    objective: { kind: 'signal', label: 'PUERTA\nToca para entrar', spots: [{ x: 330, y: 700 }], done: 'Dentro. Asegura las habitaciones una a una.' },
  }),
  detour('warehouse', {
    id: 'casa-habitacion',
    mission: 'casa',
    title: 'Interior de la casa',
    intro: 'Muebles contra las puertas. Arriba, golpes y una voz que pide ayuda.',
    tint: 0xd09a60,
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [
      { tip: 'Primera habitación. Despacio.', spawns: [A(-0.2, 800), B(0.3, 1200), A(0.4, 1300), A(-0.5, 1200)] },
      { tip: 'Segunda habitación: hay más de lo que parecía.', spawns: [B(-0.3, 800), A(0.2, 1100), B(0.5, 1200), A(-0.4, 1100), C(0.0, 2400)] },
    ],
    objective: {
      kind: 'rescue',
      label: 'SUPERVIVIENTE\nToca para evacuar',
      spots: [
        { x: 250, y: 860 },
        { x: 480, y: 900 },
      ],
      done: 'Dos supervivientes. Llévalos fuera, el camino de la ladera está despejado.',
    },
  }),
  detour('descent', {
    id: 'casa-salida',
    mission: 'casa',
    title: 'Evacuación',
    intro: 'Bajando por la ladera con los supervivientes detrás. Los lobos los han olido.',
    tint: 0xc0b8a8,
    maxAlive: 5,
    waveSupply: { pistol: 8, shotgun: 2, heal: 10 },
    waves: [{ tip: 'Cúbrelos hasta el camino.', spawns: [...W3(900), B(0.3, 1600), A(-0.2, 1300)] }],
    objective: { kind: 'rescue', label: 'PUNTO DE EVACUACIÓN\nToca para confirmar', spots: [{ x: 360, y: 800 }], done: 'Recibido. Están a salvo. Buen trabajo.' },
  }),

  // ---------- Farmacia (Fase 2) ----------
  detour('village', {
    id: 'farmacia-exterior',
    mission: 'farmacia',
    title: 'Farmacia',
    intro: 'La cruz verde aún parpadea sobre la puerta. El escaparate está roto.',
    tint: 0xa8d0b8,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 0 },
    waves: [{ banner: 'Farmacia', tip: 'La cruz los atrae. Despeja la calle.', spawns: [A(-0.3, 900), K(-1, 1200), B(0.3, 1300), A(0.0, 1200), K(1, 1400), B(-0.4, 1200), H(0.4, 2000)] }],
    objective: { kind: 'signal', label: 'PUERTA DE LA FARMACIA\nToca para entrar', spots: [{ x: 340, y: 720 }], done: 'Dentro. Busca antibióticos y vendas en la trastienda.' },
  }),
  detour('warehouse', {
    id: 'farmacia-interior',
    mission: 'farmacia',
    title: 'Interior de la farmacia',
    intro: 'Estanterías volcadas y cajas por el suelo. La trastienda está al fondo.',
    tint: 0x98d0b0,
    maxAlive: 5,
    waveSupply: { pistol: 10, shotgun: 3, heal: 12 },
    waves: [{ tip: 'Coge lo que puedas y sal.', spawns: [B(-0.3, 800), A(0.3, 1100), D(0.5, 1500), B(0.0, 1200), A(-0.5, 1100), K(1, 1300), B(0.4, 1200)] }],
    objective: {
      kind: 'medicine',
      label: 'MEDICINAS\nToca para recogerlas',
      spots: [
        { x: 240, y: 880 },
        { x: 470, y: 860 },
      ],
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
    accepted: 'Gracias. Asegura las habitaciones y sácalos de ahí.',
    declined: 'Entendido… Sigue la ruta. Mandaré a alguien cuando pueda.',
    complete: 'Supervivientes evacuados. Dicen que en el pueblo hay más gente escondida en la iglesia.',
    failed: 'Perdimos la señal de la casa. Sigue hacia el pueblo.',
    stages: ['casa-entrada', 'casa-habitacion', 'casa-salida'],
    reward: { coins: 60, pistol: 15, shotgun: 4, heal: 30, lore: 'Hay supervivientes escondidos en la iglesia del pueblo.' },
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
