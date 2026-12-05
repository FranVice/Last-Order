# LAST ORDER 0.8 — Fase 1 / Bloque 1
## Mandato
Actúa autónomamente. Revisa la rama main y cambios locales antes de editar. Repositorio https://github.com/FranVice/Last-Order.git. Directorio local `C:\Users\Favic\Desktop\05.ProyectoDev\01.Last-Order`. Base revisada: commit 4596edfd2f367fdc25fda1dc7484cf6b1b95a5eb (0.7). Mantén Next.js, TypeScript, Phaser y PWA. No destruyas trabajo ajeno ni contenido reutilizable. Conserva salón, dormitorio, patio, jefe previo, saltadores y sus recursos, pero exclúyelos del flujo activo. No rehagas el motor.

## Ruta
Ruta general futura: carretera → almacén → bosque → pueblo → carretera/autopista → ciudad. Esta entrega termina en el umbral del almacén, tras cruzar una tienda por el escaparate. Conserva introducción del helicóptero y continuidad de carretera. No desarrolles el resto.

## Jugabilidad
**Sin arma visible y sin mirilla de ningún tipo**, tampoco indicador fijo ni cruz temporal de puntería. Disparo por toque en el objetivo, impacto visible de bala en el punto alcanzado, partículas de escenario, reacción del enemigo y sonido. Mantén munición, recarga manual, cobertura al mantener pulsado, cambio lateral al deslizar, daño, selección y mejoras de armas; evita que un gesto de cobertura dispare accidentalmente. HUD discreto y legible. Conserva precisión y lógica de impacto; no impongas autoapuntado que desvíe el toque.

## Cuatro puntos, 13 oleadas
1. Coche abandonado: 1–4, A/B. Enseña disparo, recarga y cobertura.
2. Contenedor metálico: 5–7, A/B y aparición guionizada C al final de 7: el Coloso agarra y desplaza el contenedor. No debe poder morir antes de la secuencia ni bloquear el avance. Huida obligatoria.
3. Furgón volcado: 8–10, A/B/D; introduce lanzamiento y anticipación clara.
4. Murete frente a tienda: 11–13, A/B/C/D. Combate final y carrera a través del escaparate; cruza la tienda hasta el almacén grande y tenebroso. Sin patio en el flujo activo.
Usa OLEADAS_PROPUESTA.json como punto de partida; ajusta cantidades, tiempos, resistencia, suministros y concurrencia tras pruebas. Conserva progresión y checkpoints en cada cobertura.

## Enemigos
A Caminante (walker): pasos arrastrados, ataque cercano, baja resistencia. B Corredor (runner): carrera con zancadas, desplazamiento lateral, ataque rápido, resistencia baja-media. C Coloso (brute): pesado, fuerte, muy resistente, golpes anticipados; aparición cinematográfica distinta de combate normal. D Lanzador (thrower): identidad visual propia, recoge objeto, prepara y lanza desde distancia; daño efectivo sin cobertura. Retira saltadores del flujo actual.

## Animaciones y arte
Consulta BRIEF_ARTE.md. Los 24 recortes son referencias, no atlas listos. Conserva sprites originales como fallback. Cambia Phaser.GameObjects.Image por Sprite o usa secuencias de texturas de forma controlada. Estados: reposo, avance, anticipación, ataque, impacto, caída; usa tiempos por estado y eventos de daño únicos, animación independiente de FPS, anclaje de pies, escalado por profundidad y cajas de impacto alineadas. No simules caminar solo con escalado y oscilación. Interpola poses si procede sin deformaciones exageradas. No conviertas una imagen de caída en pose erguida. D no tiene pose separada de impacto: añade una cuando sea posible o usa reacción procedural breve.

## Transiciones
3 carreras entre puntos; al final del contenedor, escena del Coloso; al final del murete, carrera, rotura de escaparate, interior de tienda, umbral del almacén. Consulta GUION_TRANSICIONES.md. Suspende spawns y daño durante cinematográficas, evita doble disparo/avance, conserva recursos y vida. Usa cámara, parallax, sonido de pasos/respiración, lluvia y cambios de luz. Evita simples fundidos sin desplazamiento. Permite saltar cinematográficas sin perder eventos.

## Implementación
Revisa src/game/mission.ts, config.ts, entities/Infected.ts, scenes/PlayScene.ts, BootScene.ts, Hud.tsx, WeaponView.ts y service worker. Separa definición de puntos, oleadas, secuencias y animaciones. Migra checkpoints antiguos de forma segura o conserva fallback. Alinea fondo y coberturas: los bocetos tienen objetos integrados y no capas separadas, prepara máscaras/planos para ocultación real. Mantén estética gráfica oscura semirrealista, azul frío/ámbar, lectura móvil vertical. Corrige de forma autónoma fallos visuales, ritmo, escala, profundidad, colisiones y rendimiento. No publiques bocetos sin revisión.

## Validación
Prueba recorrido completo, 13 oleadas, escena 7 sin bloqueo, daño A/B/C/D, protección y recarga, ausencia de arma y mirilla incluso al disparar, impacto en coordenada correcta, muerte/reintento/checkpoints, transición sin pérdida de progreso, ausencia de saltadores y escenarios antiguos en flujo activo, PWA y controles táctiles. Ejecuta lint, build y pruebas existentes/adaptadas. Documenta resultados reales y limitaciones. Haz commit y publica solo si las pruebas pasan y el entorno de despliegue está disponible/autorizado.
