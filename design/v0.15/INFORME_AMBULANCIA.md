# 0.15 · Misión opcional «Señal de emergencia» (ambulancia)

Encargo: `ambulancia/LastOrder_Ambulancia/PROMPT_CLAUDE.md` (zip `public/LastOrder_Ambulancia.zip`).

## Qué hay
1. **Oferta** (al llegar a la explanada, combate parado): Vega — «Tenemos una petición de auxilio. Una ambulancia ha quedado aislada. Hay dos sanitarios atrapados. ¿Puedes investigar?» — botones **Investigar** / **Continuar ruta**. Rechazar sigue la ruta; aceptar guarda el punto de retorno (explanada) sin tocar salud, munición ni monedas.
2. **Llegada** (`amb-llegada`): carretera secundaria con la ambulancia accidentada; 2 oleadas de caminantes y corredores (el «sanitario infectado rápido» es el corredor). Cobertura: barrera de hormigón existente.
3. **Rescate** (`amb-rescate`): puertas traseras abiertas; 2 oleadas. Al despejar, fundido al **interior** y los dos sanitarios (figuras independientes del fondo) se rescatan **tocándolos** (no sale disparo).
4. **Evacuación** (`amb-evacuacion`): los sanitarios caminan desde la ambulancia hasta el jugador mientras llegan 3 oleadas crecientes. Un infectado que los alcanza los para y les quita vida. Tocar a un sanitario no dispara (salvo que haya un infectado delante en ese punto). Llegan los dos → Vega confirma, recompensa única y vuelta a la explanada.

**Fracaso / abandono / recarga.** Si cae un sanitario o se pulsa *Pausa › Abandonar misión*, la misión queda fallida (se vuelve a ofrecer en otra partida), sin recompensa, y se vuelve a la ruta con lo que se llevaba. Morir en el desvío o recargar la página a mitad: fallida, y «Continuar» reanuda en la explanada.

**Rex** funciona con sus reglas (los sanitarios no son objetivo ni cuentan como amenaza).

## Parámetros (`src/game/config.ts › sideMissions.ambulancia`)
| Parámetro | Valor |
|---|---|
| Recompensa (una vez) | 60 monedas, 15 balas de pistola, 4 cartuchos, +25 salud |
| Vida de cada sanitario | 60 |
| Daño por infectado en contacto | 14/s |
| Contacto | 1,3 m y 0,38 de carril |
| Tiempo de la evacuación sin paradas | 22 s |

## Sistemas reutilizados
Desvíos de la 0.14 (`DETOUR_STAGES`, `sidequests.ts`, guardado `storeMissions`), oleadas y enemigos existentes, proyección `perspective.ts`, radio de Vega, objetivos táctiles (`tap` → objetivo antes que disparo), punto de control solo en la ruta. Nuevo: `entities/Ally.ts` (aliado quieto o en escolta) y `abandonMission` en el controlador.

## Arte
| Recurso | Ruta | Estado |
|---|---|---|
| Fondo llegada 720×1280 | `public/assets/misiones/ambulancia/bg-llegada.jpg` | **Final** (generado con Figma, sin personajes ni HUD) |
| Fondo puertas traseras | `bg-puertas.jpg` | **Final** (generado) |
| Fondo interior | `bg-interior.jpg` | **Final** (generado) |
| Sanitario (quieto, caminando) y sanitaria (quieta) | `paramedico-*.png`, `paramedica-quieta.png` | **Final como figura fija** (generados y recortados con rembg). No hay ciclos de animación: caminar = balanceo. |
| Miniatura de la oferta | `public/assets/misiones/mission-thumb-ambulancia.webp` | Final (recorte del fondo de puertas) |
| Recortes del zip (`arte/0x_*.png`) | — | No usados: 600×215 apaisados, insuficientes para 720×1280 |
| Zombi sanitario / paciente / camillero, El Conductor, puesto médico | — | **Pendiente** (ideas de la lámina, no requisitos). Se reutilizan corredor, caminante, lanzador y coloso. |

Originales generados en `design/v0.15/ambulancia/gen/`; preparación: `tools/v15_prepare_ambulancia.py`.

## Pruebas
`pnpm check` (unitarias 114) y `scripts/e2e_v15.py` (36): oferta, tres escenas, rescate táctil, no disparo a aliados, contacto y daño, Rex, recompensa única, fracaso, abandono, recarga a mitad y tablet/PC.
