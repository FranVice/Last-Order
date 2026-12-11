# 0.14 · Inventario de arte (Rex, Vega y misiones opcionales)

Las tres láminas de `upgrade/LastOrder_Upgrade/arte/` son **referencia**, no recursos finales:
se han recortado las partes aprovechables, sin damero, sin rótulos y sin texto.

| Recurso | Ruta | Estado | Notas |
|---|---|---|---|
| Rex · hoja de animación (7 estados × 6) | `public/assets/comun/rex/rex-sheet.webp` (+ `.json`) | **PROVISIONAL** | Recortado de la lámina (rembg + clave de saturación). Faltan fotogramas reales: se repiten poses y se escala la respiración. RETURN = carrera volteada. Script: `tools/v14_prepare_upgrade.py`. |
| Vega · 5 retratos (neutral, informa, alerta, preocupada, decidida) | `public/assets/comun/vega/vega-*.webp` | **Final usable** (192 px) | Recortados del collage. Sirven para la ventana de radio. |
| Miniaturas de misión (casa, ambulancia, farmacia, patrulla) | `public/assets/misiones/mission-thumb-*.webp` | **Final usable** | Del collage, sin texto. |
| Iconos de objetivo (rescate, medicinas, diario, señal) | `public/assets/misiones/obj-*.svg` | **Final** | Vectoriales hechos a mano. |
| Iconos de la tienda de Rex (chaleco, cronómetro, zarpazo, estrella) | `src/components/ShopIcons.tsx` | **Final** | SVG en línea, según la lámina. |
| Botón de huella, iconos de radio | `src/components/Companions.tsx` | **Final** | SVG en línea. |
| Fondos de los desvíos (9 escenarios) | reutilizan fondos de la ruta + tinte (`DETOUR_STAGES`) | **PROVISIONAL** (salvo la ambulancia) | 0.15: la ambulancia ya tiene fondos propios (ver `design/v0.15/INFORME_AMBULANCIA.md`). Faltan casa, farmacia y búnker/patrulla. |
| Voz de Vega | — | **FALTA** | Hay ganchos (`voice` en cada línea) pero no audios. Sonido de radio sintetizado (`Sfx.radioOpen/Close`). |
| Ladridos y mordida de Rex | `Sfx.bark/growl/bite` | Provisional (síntesis) | Sustituibles por grabaciones. |

## Pendiente para arte final
1. Hoja de Rex dibujada a 6 fotogramas reales por estado (mismo tamaño de celda 215×203).
2. Cuatro fondos 720×1280 para los desvíos (mismo encuadre que la ruta: suelo con perspectiva y punto de fuga centrado).
3. Locuciones de Vega (los textos están en `src/game/data/misiones/radio.ts` y `misiones.ts`).
