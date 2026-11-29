# Last Order — v0.7 · Misión 1 completa

Shooter de supervivencia vertical para móvil, pensado para jugarse con un pulgar.
Un helicóptero te deja en una carretera de servicio de montaña. La radio calla,
hay una casa rural con la luz encendida y algo en su interior que no está muerto.

Next.js 16 · TypeScript · Phaser 4 · PWA desplegada en Vercel (cada push a `main`).

## Arrancar

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

Producción local (con service worker activo): `pnpm build && pnpm start`.
Comprobaciones: `pnpm check` (tipos + lint + pruebas unitarias + build).

Pruebas de juego automatizadas (servidor en marcha y Chrome instalado):

```bash
python scripts/e2e_v07.py     http://localhost:3000   # intro, controles, armas, salón, dormitorio, patio, jefe, guardado, táctil, encuadre
python scripts/e2e_fullrun.py http://localhost:3000   # un bot juega la misión entera con ratón y teclado reales
```

## Recorrido de la Misión 1

Helicóptero (intro) → **carretera de servicio** → **salón** → **dormitorio** → **patio** → **El Defensa** → fusil y salida.

| Escena | Qué enseña / qué pasa |
| --- | --- |
| Intro | 4 fotogramas con sonido y subtítulos. Saltarla lleva al mismo inicio jugable. |
| Carretera (4 oleadas) | Apuntar, recargar (5 balas), cubrirse del lanzador y deslizar entre 3 coberturas. Globo amarillo: **cargador ampliado** (5 → 9). Escopeta en la oleada 4. |
| Salón | Hacha junto a la chimenea. **Dos infectados mayores** (8 PV): se acercan, golpean y se apartan; sus golpes nunca coinciden. |
| Dormitorio | El cadáver de la cama despierta, corre de lado a lado, **se agacha** (aviso) y **salta**: cúbrete tras la mesita y quedará aturdido. |
| Patio (5 oleadas) | Globo rojo: **balas explosivas**. Infectados normales → **saltadores** → **escupidores** → combinación con cuervos (globo azul: suministros) → **jefe**. |
| El Defensa | Avanza, baja el hombro y embiste. Cubierto en el impacto: se estrella y queda aturdido (más daño). Retrocede: ventana para disparar y recargar. Con media vida acelera (el aviso nunca baja de 0,9 s). |
| Recompensa | Suelta un **fusil de asalto** (tócalo). Queda guardado. Tramo breve de prueba y botón «Salir de la misión». |

**Punto de control** al entrar en cada escena y **justo antes del jefe** (localStorage):
guarda vida (mín. 60), puntos, armas, munición y mejoras de ese momento. Al morir,
«Reintentar» restablece el encuentro; el menú ofrece «Continuar» tras recargar la página.
El desbloqueo del fusil es permanente.

## Controles (un pulgar)

| Acción | Móvil | Escritorio |
| --- | --- | --- |
| Disparar | Toque corto (se dispara al soltar, en el punto tocado) | Clic corto |
| Cubrirse | Mantener pulsado (o tocar la cobertura de abajo) · soltar = asomarse | Mantener clic, botón derecho o `Espacio` |
| Cambiar de cobertura | Deslizar a izquierda / derecha | Arrastrar o `A` / `D` |
| Recargar | «Pulsa para recargar», botón ⟳ o cubrirse | `R` |
| Cambiar de arma | Botón de arma | `Q` |
| Cuchillo / hacha | Botón redondo · ⇄ alterna | `F` · `X` alterna |

Los gestos se distinguen: un deslizamiento o una pulsación larga nunca disparan, y
los botones del HUD capturan su toque. Un solo aviso principal cada vez (abajo,
lejos de la mirilla): «Mantén pulsado para cubrirte» (primeros ataques y primeras
embestidas del jefe), «Desliza a otra posición» (ácido), «Pulsa para recargar».
La vibración está desactivada.

**Mirilla**: aparece en ~90 ms al asomarse. El cansancio (disparos seguidos,
tiempo asomado) y las heridas la hacen oscilar de forma graduada (máx. ~34 px) y
se recupera a cubierto. A la cabeza: triple daño (el casco del jefe amortigua).

## Armas (`config.ts → weapons`)

| | Pistola | Escopeta | Fusil | Cuchillo | Hacha |
| --- | --- | --- | --- | --- | --- |
| Cargador | 5 (9 con mejora) | 5 | 30 (ráfaga de 3) | — | — |
| Daño | 1 / 3 cabeza (+onda explosiva) | 8 perdigones, caída por distancia | 1,3 / 3,4 | 2, corta embestidas | 5, alcanza a dos |

## Enemigos nuevos

- **Saltador**: postura agachada con anillo rojo antes de saltar; a cubierto se estrella.
- **Escupidor**: escupitajo directo (anillo verde, lo para la cobertura) y bola en arco
  (anillo amarillo con flecha: marca tu posición en el suelo y deja un charco; hay que deslizarse).
- **Turnos de ataque**: solo un ataque anunciado a la vez y 0,65 s de margen entre uno y otro;
  los golpes cuerpo a cuerpo de distintos infectados se separan 0,7 s y queda marcado quién golpea.

## Estructura

```
src/app/                    Next.js: layout, página, manifiesto PWA
src/components/             Interfaz (React): título, intro, HUD y controles, pausa, fin
src/game/
  createGame.ts             Crea/destruye Phaser; controlador para la interfaz
  bridge.ts                 Eventos y órdenes tipados juego ⇄ interfaz
  config.ts                 Valores ajustables (armas, enemigos, embestida, perspectiva…)
  mission.ts                Misión 1: escenas (carretera, salón, dormitorio, patio) y oleadas guionizadas
  scenes/                   BootScene (carga), IntroScene (cinemática), PlayScene (misión)
  entities/                 Infected, Leaper (saltador y cadáver), Boss, Crow, AcidLob, WeaponView, Pickup…
  systems/                  Lógica pura y probada: armas, gestos, mirilla, turnos de ataque,
                            guardado, globos, combate, cobertura, perspectiva
  audio/Sfx.ts              Sonido sintetizado con Web Audio (canal propio para la intro)
public/assets/              Fondo de misión, fotogramas de intro y embestida, sprites
tools/                      Scripts que generan los recursos desde Imagenes/
tests/                      Pruebas unitarias (node --test): 41
scripts/e2e_*.py            Partidas automatizadas con Playwright
```

## Recursos

Los originales de `Imagenes/` no se modifican.

- `tools/make_intro.py` recorta los 4 paneles del helicóptero a 720×1280.
- `tools/make_mission_bg.py` borra la silueta del panel 4 con `cv2.inpaint` (OpenCV).
- `tools/make_lunge.py` recorta los 3 paneles de la embestida.
- `tools/make_sprites.py` y `tools/make_cover.py` recortan los infectados y la barrera con rembg.
- `tools/make_icons.py` genera los iconos PWA.
- `tools/make_patio_assets.py` recorta mayor, saltador, cuervo y globos de sus láminas.
- `tools/make_house_assets.py` modela salón y dormitorio con la cámara del juego y texturas de la lámina de la puerta; genera coberturas, escupidor, el jefe (a partir del infectado mayor) y las armas en primera persona.

## Créditos

- Arte de concepto (las tres láminas de `Imagenes/`): proporcionado por el autor del proyecto.
- Herramientas de preparación (no se distribuyen con el juego):
  [rembg](https://github.com/danielgatis/rembg) (MIT) con el modelo IS-Net `isnet-general-use`
  (Apache-2.0); [OpenCV](https://opencv.org) (Apache-2.0) para el inpainting.
- Fuentes: Big Shoulders e IBM Plex Mono (SIL Open Font License), servidas con `next/font`.
- Motor: [Phaser](https://phaser.io) (MIT). Todo el audio se sintetiza en tiempo real.

## Pendiente

- Arte definitivo del salón, el dormitorio, el jefe y las armas (ahora generados con `tools/make_house_assets.py` a partir de las láminas).

- Probar en un teléfono real (todo lo táctil se ha comprobado con emulación Pixel 7).
- Voz real para la radio: ahora es estática sintetizada con subtítulos.
- Fatiga y mirilla inestable, y ampliar cobertura y avance, en próximas iteraciones.
