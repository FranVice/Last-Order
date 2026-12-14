/**
 * 0.14 · Guion de radio de la Comandante Vega (centro de operaciones). Coherente con lo que
 * ya cuenta el juego: en la intro, «Control» ha perdido contacto con el puesto de la montaña;
 * en la carretera la radio calla. Vega recupera la señal en la curva y, a partir de ahí,
 * revela poco a poco lo que se sabe de la infección (nunca más de lo que el jugador ha visto).
 *
 * Voces: cada línea lleva un identificador estable (`voice`) para una grabación futura en
 * /assets/voz/vega/<voice>.mp3. Hoy no hay audio de voz: solo subtítulos y efecto de radio.
 */
import type { RadioKind, VegaMood } from '../../systems/radio.ts';
import type { InfectedKind } from '../../config.ts';

export interface RadioLine {
  text: string;
  mood: VegaMood;
  kind: RadioKind;
  voice: string;
}

/** Primera llamada en la carretera: señal rota (la radio aún no funciona bien). */
export const STATIC_LINE: RadioLine = { text: '[estática]… unidad en tierra… ¿me rec…? [estática]', mood: 'neutral', kind: 'info', voice: 'vega_static_01' };

/** Al llegar a cada punto de la ruta (una vez por partida). */
export const ZONE_RADIO: Record<string, RadioLine> = {
  container: { text: 'Aquí Comandante Vega, centro de operaciones. Por fin te recibo. Perdimos el puesto de la montaña hace cuatro días. Sigue hasta el almacén.', mood: 'decided', kind: 'zone', voice: 'vega_zone_container' },
  van: { text: 'El almacén abastecía a todo el valle. Si quedan suministros, estarán ahí dentro.', mood: 'info', kind: 'zone', voice: 'vega_zone_van' },
  wall: { text: 'La puerta del muelle está abierta. Última posición antes de entrar.', mood: 'neutral', kind: 'zone', voice: 'vega_zone_wall' },
  warehouse: { text: 'Esos cuervos… también están infectados. No dejes que te alcancen.', mood: 'worried', kind: 'zone', voice: 'vega_zone_warehouse' },
  trail: { text: 'Monte arriba está el collado; al otro lado, el pueblo. Hace dos días aún había gente allí.', mood: 'info', kind: 'zone', voice: 'vega_zone_trail' },
  pines: { text: 'Aullidos. Si son lobos infectados, vendrán en manada. No te quedes al descubierto.', mood: 'alert', kind: 'zone', voice: 'vega_zone_pines' },
  stream: { text: 'No bebas de ese arroyo. Todavía no sabemos cómo se transmite.', mood: 'worried', kind: 'zone', voice: 'vega_zone_stream' },
  pass: { text: 'Ha sonado un disparo en el collado. Armado e infectado: no esperes a averiguarlo.', mood: 'alert', kind: 'zone', voice: 'vega_zone_pass' },
  descent: { text: 'Las luces del pueblo siguen encendidas. Nadie contesta a la radio.', mood: 'worried', kind: 'zone', voice: 'vega_zone_descent' },
  village: { text: 'Algo muy grande se mueve entre las casas. Recarga antes de dar un paso más.', mood: 'alert', kind: 'zone', voice: 'vega_zone_village' },
};

/** Aviso de amenaza al aparecer cada tipo (con deduplicación: no se repite enseguida). */
export const THREAT_RADIO: Partial<Record<InfectedKind | 'elite' | 'pack', RadioLine & { critical?: boolean }>> = {
  elite: { text: '¡Coloso! A la cabeza, y que no se te arrime.', mood: 'alert', kind: 'alert', voice: 'vega_threat_colossus', critical: true },
  brute: { text: 'Algo grande viene hacia ti. Mantén la distancia.', mood: 'alert', kind: 'alert', voice: 'vega_threat_brute' },
  thrower: { text: 'Lanzador. Cúbrete cuando levante el brazo.', mood: 'info', kind: 'alert', voice: 'vega_threat_thrower' },
  crow: { text: 'Cuervos en el aire. Vigila arriba.', mood: 'info', kind: 'alert', voice: 'vega_threat_crow' },
  pack: { text: 'Manada de lobos. Llegan todos a la vez.', mood: 'alert', kind: 'alert', voice: 'vega_threat_pack' },
  hunter: { text: 'Un tirador entre los árboles. Cúbrete cuando apunte.', mood: 'alert', kind: 'alert', voice: 'vega_threat_hunter' },
  bear: { text: '¡El oso! Cuando alce la pata, a cubierto.', mood: 'alert', kind: 'alert', voice: 'vega_threat_bear', critical: true },
  foreman: { text: 'Ese era el encargado del almacén. Dispara cuando asome por el cajón.', mood: 'decided', kind: 'alert', voice: 'vega_threat_foreman', critical: true },
};

/**
 * 0.16 · avisos propios de los infectados de las misiones (por aspecto; `bat` = murciélagos del
 * búnker). Sustituyen al aviso genérico de su tipo («¡Coloso!» no vale para el sargento).
 */
export const SKIN_THREAT_RADIO: Record<string, RadioLine & { critical?: boolean }> = {
  bk_sargento: { text: 'Es el sargento de la patrulla. Máscara rota y chaleco: a la cabeza.', mood: 'alert', kind: 'alert', voice: 'vega_threat_sergeant', critical: true },
  bat: { text: 'Murciélagos en los conductos. Vigila el techo.', mood: 'alert', kind: 'alert', voice: 'vega_threat_bat' },
  fm_cliente: { text: 'Esa lanza frascos de cristal. Cúbrete cuando eche el brazo atrás.', mood: 'info', kind: 'alert', voice: 'vega_threat_bottle' },
  cs_abuelo: { text: 'El abuelo lleva una horca. No le dejes acercarse.', mood: 'alert', kind: 'alert', voice: 'vega_threat_pitchfork' },
  fm_vigilante: { text: 'El vigilante de la tienda. Grande y con porra: mantén la distancia.', mood: 'alert', kind: 'alert', voice: 'vega_threat_guard' },
  amb_conductor: { text: 'El conductor de la ambulancia. Grande: a la cabeza.', mood: 'alert', kind: 'alert', voice: 'vega_threat_driver' },
};

/** Apoyo posterior de una misión completada: lo que pasa al llegar a un punto. */
export const MISSION_ECHOES: { mission: 'ambulancia' | 'casa' | 'patrulla' | 'farmacia'; at: string; heal: number; line: RadioLine }[] = [
  { mission: 'ambulancia', at: 'warehouse', heal: 15, line: { text: 'Los sanitarios que sacaste de la ambulancia te dejaron un botiquín en el muelle. Úsalo.', mood: 'info', kind: 'info', voice: 'vega_echo_ambulancia' } },
  { mission: 'patrulla', at: 'descent', heal: 0, line: { text: 'Según el diario de la patrulla, bajaron por esta ladera. Atento a cualquier uniforme.', mood: 'worried', kind: 'lore', voice: 'vega_echo_patrulla' } },
  { mission: 'casa', at: 'village', heal: 15, line: { text: 'Los supervivientes de la casa vigilan desde la iglesia. Te han dejado vendas junto a la farola.', mood: 'decided', kind: 'info', voice: 'vega_echo_casa' } },
];

export function ammoLine(gun: string): RadioLine {
  return { text: `Te quedas sin munición de ${gun}. Recarga a cubierto o cambia de arma.`, mood: 'worried', kind: 'ammo', voice: 'vega_ammo_low' };
}
