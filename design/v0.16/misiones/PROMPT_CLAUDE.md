# Last Order — ampliación de misiones secundarias
Actúa autónomamente como desarrollador senior Phaser/Next.js/TypeScript, diseñador de niveles, artista técnico y QA. Inspecciona primero el repositorio y la implementación v0.14/v0.15. Reutiliza sistemas, IDs, estados, enemigos, animaciones, tienda, diario y fondos de ambulancia. No rompas partidas guardadas ni la ruta principal. Trabaja incrementalmente y valida cada cambio.

## Integración
Vega ofrece por radio cuatro desvíos opcionales. Aceptar guarda el punto de retorno; rechazar permite continuar. Al completar, regresar exactamente al punto guardado, entregar recompensa una sola vez y añadir entrada al diario. Persistir estado, evitar duplicaciones y comprobar muerte, reinicio y recarga. Equilibrar recompensas con la economía existente.

## Arte
La referencia_visual.png es una lámina conceptual, NO un atlas final. Los recortes de fondos incluidos son borradores de baja resolución, no arte nativo 720×1280. No usar la cuadrícula impresa como transparencia. Preparar o sustituir recursos finales antes de publicar; si no puedes generarlos, reutiliza temporalmente sprites existentes y documenta faltantes. Fondos finales verticales 720×1280, horizonte y≈540, fuga central, mitad inferior despejada. Sprites PNG alfa real, pies centrados, escala y anclaje coherentes: idle, stepL, stepR, attack, hit, fall; lanzador además pickup, approach, windup, throw. Coberturas separadas y bajas para no ocultar enemigos. No simular animaciones finales con recortes idénticos.

## 1. Señal de emergencia
Fase 1, curva antes de explanada. Llegada, puertas traseras, evacuación. Conservar fondos existentes; variante opcional de amanecer azul y niebla. Despejar carretera, rescatar dos sanitarios y escoltarlos a pie. Diario: puesto de montaña pidió ambulancias y dejó de transmitir. Enemigos: paramédico corredor reflectante, paciente caminante con bata, conductor bruto. Coberturas: barrera con reflejos azules y camilla volcada.

## 2. Patrulla desaparecida B-17
Fase 2, collado. Entrada de roca con puerta blindada, niebla y barro/nieve; interior de hormigón, taquillas, tuberías, luz roja y terminal verde. Abrir puerta, recuperar diario. Enemigos: soldado caminante con casco, soldado corredor sin casco, sargento jefe con máscara rota, lobo mojado, murciélago de conducto. Reutilizar IA de lobo y ave. Coberturas: sacos y caja militar. Objetos: diario y terminal. Revelación: infección animal y agua insegura.

## 3. Rescate de supervivientes
Fase 2, antes del descenso. Entrada rural con ventanas tapiadas al atardecer; salón con chimenea; cocina; salida por ladera con pueblo iluminado. Limpiar habitaciones, rescatar madre e hijo y escoltarlos; aliados no atacables por el jugador. Enemigos: granjero caminante, granjera corredora, abuelo bruto con horca, perro infectado. Coberturas: sofá volcado y mesa. Diario: gente escondida en iglesia del pueblo.

## 4. Suministros médicos
Fase 2, afueras. Exterior nocturno con cruz verde y escaparate roto; interior con estantes caídos, mostrador y trastienda. Despejar calle y recoger dos lotes distintos. Enemigos: farmacéutico caminante, saqueador corredor, cliente lanzador de frascos, vigilante bruto. Coberturas: mostrador y estantería volcada. Diario: mordidos tardan horas en transformarse.

## Prioridades y aceptación
Primero fondos de las tres misiones (8 contando cocina), después soldado, granjero y farmacéutico, luego variantes, coberturas y objetos. Mantener estética desaturada cinematográfica, ámbar/azul frío, rojo en búnker y verde en farmacia. Verificar rendimiento móvil vertical, escalado, hitboxes, profundidad, carga de recursos, controles táctiles, audio y legibilidad. Ejecutar scripts de lint, typecheck, test y build disponibles; no inventar resultados. Entregar resumen de archivos modificados, pruebas, limitaciones y recursos pendientes. No desplegar ni publicar sin autorización.
