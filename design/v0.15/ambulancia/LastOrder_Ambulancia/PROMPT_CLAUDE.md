# LAST ORDER — Misión opcional: Señal de emergencia

Actúa autónomamente como desarrollador sénior de videojuegos, especialista en Phaser, TypeScript, Next.js, diseño narrativo, arte y rendimiento. Trabaja sobre el repositorio actual, no sobre una arquitectura imaginada. Inspecciona primero los cambios existentes y conserva el trabajo del usuario. No reconstruyas el motor ni dupliques sistemas. Implementa, prueba y corrige de principio a fin sin pedir confirmaciones rutinarias. No publiques ni despliegues sin autorización.

## 1. Auditoría y reutilización
- Localiza el gestor de escenas, oleadas, enemigos, coberturas, colisiones, economía, guardado, comunicaciones de Vega, misiones opcionales y compañero Rex. Identifica cuáles están realmente implementados.
- Reutiliza sus interfaces, componentes, recursos, convenciones y configuración. Si falta un sistema, amplía el existente de forma mínima y compatible; no crees una arquitectura paralela.
- Respeta los controles, perspectiva, dificultad y ruta principal Carretera → Almacén → Bosque → Pueblo → Autopista → Ciudad. Mantén el formato móvil vertical y la adaptación a tablet y PC. Sin mirilla ni armas incrustadas en los fondos.

## 2. Activación narrativa
Vega intercepta una señal: «Tenemos una petición de auxilio. Una ambulancia ha quedado aislada. Hay dos sanitarios atrapados. ¿Puedes investigar?». Ofrece Investigar o Continuar ruta en un momento seguro, sin tapar el combate. Si se rechaza, continúa normalmente. Si se acepta, guarda el punto de retorno y el estado de la partida. No reinicies inventario, salud, monedas ni progreso. Evita repetir la misión o sus recompensas mediante identificador persistente.

## 3. Tres escenas propuestas
1. Llegada: carretera secundaria mojada, ambulancia accidentada, luces de emergencia. Oleada de infectados normales reutilizados y, si hay arte válido, sanitario infectado rápido. Cobertura baja mediante barrera o capó existente.
2. Rescate: aproximación a las puertas traseras abiertas y acceso visual al interior. Dos paramédicos vivos, hombre y mujer, independientes de los fondos. Elimina amenazas y activa el rescate con el control contextual existente. No permitir disparos accidentales a aliados; distinguirlos claramente de infectados.
3. Evacuación: defensa de los sanitarios mientras se retiran hacia un punto seguro. Reutiliza oleadas y enemigos existentes con dificultad creciente. Rex funciona según sus reglas actuales, sin ataques gratuitos adicionales. Vega confirma el rescate y devuelve al jugador al punto de continuación de la ruta.

Si la estructura actual favorece dos escenas, fusiona rescate y evacuación sin eliminar sus objetivos. No es obligatorio añadir un jefe ni un puesto médico; son ideas de la lámina, no requisitos. No conviertas la misión en un reto de puntuación. Gestiona éxito, fracaso, muerte, abandono y reanudación según las convenciones del juego. Recompensa moderada en suministros y monedas, configurable y coherente con la economía actual; nunca duplicada.

## 4. Arte e integración
Se adjunta arte conceptual, NO un atlas definitivo. Los recortes incluidos son referencias de fondos; inspecciona resolución, bordes y composición antes de usarlos. Prioriza recursos actuales compatibles para enemigos, efectos, coberturas, iconos y animaciones. Para la ambulancia utiliza los fondos nuevos si tienen calidad suficiente; no incrustes personajes ni HUD. Mantén continuidad de vehículo, iluminación y perspectiva. Si faltan sprites de paramédicos o fondos de calidad, usa provisionalmente recursos existentes adecuados, claramente identificados, y documenta los archivos definitivos pendientes. No afirmes que una lámina con texto o un recorte de retrato es un sprite listo para animar. Si dispones de generación gráfica, crea los recursos faltantes con fondos transparentes y fotogramas coherentes; si no, no inventes que los has generado. No sustituyas arte válido del juego por material inferior.

## 5. Autonomía y calidad
Puedes ajustar balance, transiciones, rendimiento, carga de texturas, accesibilidad, escalado, controles y corregir bugs relacionados, siempre sin alterar las ideas aprobadas. Evita cambios ajenos, dependencias innecesarias y modificaciones destructivas. Mantén configurables los parámetros. Verifica compilación, lint y pruebas disponibles; prueba aceptación/rechazo, rescate, fracaso, retorno, guardado, recompensas únicas, interacción de Rex y Vega, y controles táctiles/ratón en distintas resoluciones. Si no puedes ejecutar alguna prueba, decláralo.

## 6. Entrega
Deja código funcional integrado, recursos organizados conforme al repositorio, y un informe breve con archivos modificados, sistemas reutilizados, decisiones, pruebas ejecutadas y arte pendiente. No te limites a proponer un plan: implementa lo que sea viable con los recursos disponibles.
