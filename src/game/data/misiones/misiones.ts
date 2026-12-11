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

export type MissionId = 'ambulancia' | 'patrulla' | 'casa' | 'farmacia';
export const MISSION_IDS: readonly MissionId[] = ['ambulancia', 'patrulla', 'casa', 'farmacia'];

export type DetourStageId =
  | 'amb-exterior'
  | 'amb-interior'
  | 'bunker-entrada'
  | 'bunker-interior'
  | 'casa-entrada'
  | 'casa-habitacion'
  | 'casa-salida'
  | 'farmacia-exterior'
  | 'farmacia-interior';

/** Lo que hay que tocar al despejar la escena (supervivientes, medicinas, información…). */
export interface DetourObjective {
  kind: 'rescue' | 'medicine' | 'intel' | 'signal';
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
  // ---------- Ambulancia (Fase 1) ----------
  detour('container', {
    id: 'amb-exterior',
    mission: 'ambulancia',
    title: 'Señal de emergencia',
    intro: 'Una ambulancia cruzada en el arcén, con la sirena muda y las puertas traseras abiertas.',
    tint: 0xc8a0a0,
    maxAlive: 4,
    waveSupply: { pistol: 8, shotgun: 2, heal: 0 },
    waves: [{ banner: 'Ambulancia', tip: 'La baliza sigue emitiendo desde dentro. Despeja el arcén.', spawns: [A(-0.3, 900), B(0.3, 1500), A(0.0, 1300), A(0.5, 1500), B(-0.5, 1400)] }],
    objective: { kind: 'signal', label: 'BALIZA\nToca para comprobarla', spots: [{ x: 360, y: 760 }], done: 'La baliza es automática, pero hay alguien dentro. Respira. Sácalo de ahí.' },
  }),
  detour('wall', {
    id: 'amb-interior',
    mission: 'ambulancia',
    title: 'Dentro de la ambulancia',
    intro: 'Luz roja de emergencia. Una camilla volcada y, al fondo, alguien que respira.',
    tint: 0xd07c70,
    rain: 0,
    maxAlive: 4,
    waveSupply: { pistol: 6, shotgun: 2, heal: 10 },
    waves: [{ tip: 'Vienen atraídos por la luz. Aguanta en la puerta.', spawns: [B(-0.2, 800), A(0.3, 1200), B(0.5, 1300), A(-0.5, 1200), C(0.0, 2600)] }],
    objective: { kind: 'rescue', label: 'TÉCNICO SANITARIO\nToca para evacuar', spots: [{ x: 380, y: 790 }], done: 'Lo tengo en el mapa. Un equipo lo recoge en la carretera. Vuelve a la ruta.' },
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
    icon: 'signal',
    at: 'van',
    phase: 1,
    offer: { text: 'Capto una baliza médica en la curva: una ambulancia del puesto de la montaña. Podría quedar alguien dentro. ¿La investigas o sigues hacia el almacén?', mood: 'info' },
    accepted: 'Recibido. Ve con cuidado: la baliza atrae a todo lo que se mueve.',
    declined: 'Entendido. Sigue hacia el almacén.',
    complete: 'Técnico evacuado. Dice que el puesto de la montaña pidió ambulancias hace cuatro días y luego nada.',
    failed: 'Perdimos la señal de la ambulancia. Sigue en la ruta.',
    stages: ['amb-exterior', 'amb-interior'],
    reward: { coins: 40, pistol: 20, shotgun: 4, heal: 25, lore: 'El puesto de la montaña pidió ambulancias hace cuatro días. Después dejó de transmitir.' },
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
