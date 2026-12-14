# 0.16 · Misiones opcionales con arte propio

Encargo: `misiones/PROMPT_CLAUDE.md` (zip `public/Last_Order_Misiones_v016.zip`, extraído aquí).

## Qué cambia en el juego
Las cuatro misiones que ofrece Vega dejan de reutilizar la ruta con un tinte de color: cada escena tiene su
fondo, su cobertura, sus infectados y sus objetos.

| Misión | Escenas | Infectados propios | Coberturas | Objetivo |
|---|---|---|---|---|
| Señal de emergencia (Fase 1, explanada) | llegada → puertas → evacuación **al amanecer con niebla** (fondo nuevo) | paciente (caminante), paramédico reflectante (corredor), conductor (coloso) | barrera con reflejos azules, camilla volcada | despejar, rescatar 2 sanitarios, escoltarlos |
| Patrulla desaparecida (Fase 2, collado) | entrada del búnker B-17 → interior | soldado con casco (caminante), soldado sin casco (corredor), lobo empapado, **murciélago de conducto** (IA de cuervo), **el sargento** (jefe: coloso élite con nombre, barra y aviso propios) | sacos terreros, caja de munición | abrir la puerta; recoger **diario y terminal** |
| Rescate de supervivientes (Fase 2, descenso) | entrada → salón → **cocina** (nueva) → salida por la ladera | granjero, granjera, abuelo con horca (coloso), perro de granja (lobo) | terraplén, sofá volcado, mesa de la cocina | despejar; rescatar a **madre e hijo** en la cocina; **escoltarlos** ladera abajo |
| Suministros médicos (Fase 2, afueras) | exterior → interior | farmacéutico, saqueador, **clienta que lanza frascos** (lanzador), vigilante (coloso) | capó de un coche (calle), estantería volcada | despejar; recoger **dos lotes distintos**: antibióticos y vendas |

**Decisiones propias (coherencia):**
- **Los aspectos no son tipos nuevos.** Un aspecto (`data/misiones/skins.ts`) solo cambia las poses: IA, vida,
  daño, monedas y tiempos son los de su tipo base. El equilibrio de la ruta no cambia y los guardados no ven tipos desconocidos.
- **Cazadores y cuervos fuera del búnker y de la farmacia.** No estaban en la lista de enemigos de esas misiones.
  Se sustituyen por corredores y lanzadores de la propia misión.
- **El sargento** es el único jefe de los desvíos. Su oleada no lleva `boss`: los desvíos nunca guardan punto de control.
- **Farmacia exterior: capó de coche.** Un mostrador en mitad de la calle no tendría sentido. El mostrador
  queda preparado (`m16-cov-mostrador`), pero ninguna escena lo usa.
- **El salón conserva el id `casa-habitacion`** (0.14), así que un guardado que lo nombre sigue valiendo. La cocina es `casa-cocina`.
- **Recompensa de la casa: de 60 a 75 monedas** (`config.sideMissions.casa`). Ahora son 4 escenas y una escolta.
  La ambulancia sigue en 60, la patrulla en 70 + granada y la farmacia en 50.
- **Avisos de Vega por aspecto** (`SKIN_THREAT_RADIO`): el sargento, los murciélagos, los frascos, la horca,
  el vigilante y el conductor. Antes el sargento recibía el aviso «¡Coloso!».
- Con un jefe en pantalla, la insignia del desvío baja y ya no tapa su nombre en la barra.

## Arte
La lámina `referencia_visual.png` y los recortes de `fondos_borrador/` (114–270 px de ancho) solo sirvieron de
referencia. Todo el arte final se **generó con Figma** (archivo «Last Order · Misiones v0.16 (arte)»).
Los originales están en `gen/` y la preparación es `tools/v16_prepare_misiones.py` (rembg isnet-general-use + scipy).

| Recurso | Ruta | Estado |
|---|---|---|
| 8 fondos + amanecer de la ambulancia, 720×1280, horizonte ≈ 540, fuga centrada | `public/assets/misiones/{bunker,casa,farmacia,ambulancia}/bg-*.jpg` | **Final** |
| 15 infectados × 6 poses (lobo/perro 7, con reposo), alfa real, pies centrados, escala por grupo | `public/assets/misiones/enemigos/<aspecto>-<pose>.png` + `src/game/data/misiones/skinFrames.ts` | **Final**. Poses distintas, no recortes repetidos |
| Murciélago | `enemigos/bk_murcielago.png` | Final (una figura; el aleteo es la escala vertical, como el cuervo) |
| Madre e hijo (quietos y caminando) | `casa/{madre,hijo}-*.png` | Final como figura fija (caminar = balanceo, igual que los sanitarios) |
| 8 coberturas recortadas + 2 terraplenes sacados del fondo | `*/cov-*.png` | **Final** |
| Objetos: diario, terminal, antibióticos, vendas, frasco | `objetos/*.png` | **Final** |
| Miniaturas de oferta (patrulla, casa, farmacia) | `mission-thumb-*.webp` | Regeneradas desde los fondos nuevos |
| Voces de Vega (líneas nuevas `vega_threat_*`) | — | **Falta** (hay ganchos `voice`) |

## Pruebas (12 dic 2026)
- `pnpm check`: typecheck, lint, **120** pruebas unitarias (6 nuevas en `tests/misiones16.test.ts`) y build.
- `scripts/e2e_v16.py` **73/73** (dev y producción). Recorre las cuatro misiones enteras, una por una:
  - aspectos en cada escena;
  - murciélagos y sargento;
  - clienta con frascos;
  - objetivos táctiles sin disparo;
  - madre e hijo rescatados y escoltados;
  - vuelta exacta al punto de la ruta;
  - misión guardada y recompensa;
  - tablet y PC.

  Las capturas quedan en `shots/v16_*.png`.
- Regresión:
  - `e2e_v15` 36/36;
  - `e2e_v14` 51/51;
  - `e2e_v11` 46/46;
  - `e2e_v09` 62/62;
  - `e2e_v08` 63/63 en producción, incluida la precarga PWA `lo-v0.16.0` con los recursos nuevos;
  - `e2e_v13` 59/59 en producción.

  En `next dev`, la PWA de v08 y el «sin errores» de v13 fallan siempre por el modo desarrollo: sin service worker y con peticiones de HMR cortadas en el modo sin conexión.

## Pendiente
- Probar en un teléfono real (rendimiento con los aspectos nuevos: ~100 PNG más, todos precargados por la PWA).
- Locuciones de Vega.
- Ciclos de paso reales para los aliados (hoy, figura fija con balanceo).
