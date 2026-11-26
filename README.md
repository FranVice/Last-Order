# Last Order — v0.5 · Misión 1

Shooter de supervivencia vertical para móvil, pensado para jugarse con un pulgar.
Anochecer en una carretera de servicio de montaña: niebla, bosque, asfalto mojado y
una caseta con luz ámbar. Un helicóptero te deja en tierra, la radio pierde el
contacto con el puesto de la montaña y algo camina por la carretera.

Next.js 16 · TypeScript · Phaser 4 · PWA preparada para Vercel.

## Arrancar

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

Producción local (con service worker activo): `pnpm build && pnpm start`.
Comprobaciones: `pnpm check` (tipos + lint + pruebas unitarias + build).

Pruebas de juego automatizadas (servidor en marcha y Chrome instalado):

```bash
python scripts/e2e_mission.py http://localhost:3000   # intro, armas, cuchillo, embestida, reinicio (61 comprobaciones)
python scripts/e2e_play.py    http://localhost:3000   # partida completa, fin, reinicios, táctil (40)
python scripts/e2e_cover.py   http://localhost:3000   # cobertura, lanzador, recarga a cubierto (23)
python scripts/e2e_advance.py http://localhost:3000   # avance entre coberturas (13)
```

## Controles

| Acción | Móvil (un pulgar) | Escritorio |
| --- | --- | --- |
| Disparar | Tocar el escenario (dispara a ese punto) | Clic |
| Cambiar de arma | Botón de arma (abajo a la izquierda) | Botón o `Q` / `Tab` |
| Recargar | Botón ⟳ (encima del arma) o cubrirse | Botón, `R` o cubrirse |
| Cuchillo | Botón redondo (abajo a la derecha) | Botón, `F` o `E` |
| Cubrirse (mientras se mantiene) | Mantener el centro de la barrera | `Espacio`, `Mayús` o botón derecho |
| Avanzar (entre oleadas) | Botón «Avanzar» o deslizar hacia arriba desde la barrera | Botón o `W` / `↑` |
| Pausa | ❚❚ arriba a la derecha | `Esc` / `P` |
| Intro | Toque = siguiente fotograma · «Saltar intro» | Clic / `Espacio` / `→` · `Esc` salta |

Los botones del HUD capturan su toque: pulsarlos nunca dispara. El cuchillo brilla en
ámbar si hay un infectado a su alcance y late en rojo si además está preparando la
embestida. La misión completa se puede jugar solo con el ratón.

## Introducción

Cuatro fotogramas fijos de la lámina «Aterrizaje en la carretera de niebla»,
reencuadrados a 9:16, con fundidos, un empuje lento de cámara y sonido propio:

1. **Aproximación**: rotor y viento.
2. **Descenso**: el rotor pierde presencia; pisadas y entorno.
3. **Radio**: estática entrecortada y la línea de Control en subtítulos.
4. **Primer infectado**: nota grave; el encuadre termina igual que el juego.

Se puede saltar desde el primer fotograma y volver a ver desde el menú
(«Ver introducción»). La primera vez, «Empezar» la reproduce; después entra directo.
Al terminar o saltar se carga la misión una sola vez y con el mismo estado inicial.
El audio y los temporizadores de la intro se detienen al salir, y durante 450 ms se
ignora la entrada para que el toque que la cierra no dispare.

El fondo jugable es el panel 4 **sin la silueta pintada** (borrada con inpainting).
El primer infectado real aparece exactamente donde estaba: a 29,4 m, con los pies en
x≈300, y≈660. La perspectiva se calibró con ese panel: el horizonte pasa por la cabeza
de la silueta.

## Misión 1 «Carretera de servicio»

Seis oleadas guionizadas (`src/game/mission.ts`): primero un solo infectado; luego
grupos para probar la escopeta, el lanzador y, al final, brutos. Cada oleada
despejada da algo de munición. Tras la sexta: «Misión completada».

## Armas (todo ajustable en `config.ts → weapons`)

| | Pistola | Escopeta | Cuchillo |
| --- | --- | --- | --- |
| Munición | 8 + 32 de reserva (máx. 64) | 5 + 10 (máx. 20) | — |
| Cadencia | 210 ms | 850 ms | 380 ms tras acertar · 800 ms tras fallar |
| Recarga | 1,1 s | 1,9 s (carga completa) | — |
| Daño | 1 cuerpo / 3 cabeza | 8 perdigones de 1 (2 a la cabeza) × caída por distancia: 100 % hasta 6 m, 20 % a 22 m | 2, retroceso 1,5 m, tambaleo 0,65 s |
| Alcance | Punto tocado | Disco visible de 92 px; puede alcanzar a varios | 3,4 m, el más cercano |

- El estado del arsenal está centralizado y probado en `src/game/systems/weapons.ts`.
- La recarga transfiere las balas **una vez** al completarse: el mínimo entre el hueco
  del cargador y la reserva.
- **Cambiar de arma a mitad de recarga la cancela** sin transferir nada (las balas
  siguen en la reserva) y deja 280 ms de preparación.
- Acierto, fallo y disparo en vacío tienen marca y sonido distintos.
- Al morir, reiniciar o salir al menú se limpian recargas, cadencias y recuperación.

## Ataque físico en primera persona

- Al llegar a corta distancia, el infectado **prepara la embestida** de forma visible
  (0,56–1 s según el tipo):
  - se inclina, se tiñe de rojo y sobre su cabeza se llena un indicador;
  - el primer panel de «Embestida» aparece muy tenue (20 %), sin tapar al infectado
    ni el aviso del cuchillo.
- **Golpe**: un único evento aplica el daño, el sonido, la sacudida y el fotograma
  central a pantalla completa. El HUD sigue visible y los controles operativos.
- **Retirada**: el tercer panel lleva de vuelta a la vista normal. Después el
  infectado se recupera antes de volver a preparar otro golpe.
- **El cuchillo interrumpe** la preparación: se cancelan el golpe y su fotograma.
  Un disparo que le haga retroceder también la corta.
- Si varios golpean casi a la vez, las imágenes no se apilan. Al morir o reiniciar no
  queda ninguna.

## También en el juego (iteraciones anteriores, sin ampliar en esta entrega)

- **Cobertura** tras la barrera (mantener pulsado). Protege de las piedras del
  lanzador y recarga automáticamente a cubierto.
- **Avance** entre tres coberturas: barrera, quitamiedos y caseta. Da más puntos
  (×1,5 y ×2) y suministros, y los infectados aparecen más cerca.

## Estructura

```
src/app/                    Next.js: layout, página, manifiesto PWA
src/components/             Interfaz (React): título, intro, HUD y controles, pausa, fin
src/game/
  createGame.ts             Crea/destruye Phaser; controlador para la interfaz
  bridge.ts                 Eventos y órdenes tipados juego ⇄ interfaz
  config.ts                 Valores ajustables (armas, enemigos, embestida, perspectiva…)
  mission.ts                Misión 1: oleadas guionizadas y primer infectado
  scenes/                   BootScene (carga), IntroScene (cinemática), PlayScene (misión)
  entities/                 Infected (avance, embestida, lanzamiento) y Projectile
  systems/                  Lógica pura y probada: armas, combate, cobertura, perspectiva, oleadas
  audio/Sfx.ts              Sonido sintetizado con Web Audio (canal propio para la intro)
public/assets/              Fondo de misión, fotogramas de intro y embestida, sprites
tools/                      Scripts que generan los recursos desde Imagenes/
tests/                      Pruebas unitarias (node --test): 22
scripts/e2e_*.py            Partidas automatizadas con Playwright
```

## Recursos

Los originales de `Imagenes/` no se modifican.

- `tools/make_intro.py` recorta los 4 paneles del helicóptero a 720×1280.
- `tools/make_mission_bg.py` borra la silueta del panel 4 con `cv2.inpaint` (OpenCV).
- `tools/make_lunge.py` recorta los 3 paneles de la embestida.
- `tools/make_sprites.py` y `tools/make_cover.py` recortan los infectados y la barrera con rembg.
- `tools/make_icons.py` genera los iconos PWA.

## Créditos

- Arte de concepto (las tres láminas de `Imagenes/`): proporcionado por el autor del proyecto.
- Herramientas de preparación (no se distribuyen con el juego):
  [rembg](https://github.com/danielgatis/rembg) (MIT) con el modelo IS-Net `isnet-general-use`
  (Apache-2.0); [OpenCV](https://opencv.org) (Apache-2.0) para el inpainting.
- Fuentes: Big Shoulders e IBM Plex Mono (SIL Open Font License), servidas con `next/font`.
- Motor: [Phaser](https://phaser.io) (MIT). Todo el audio se sintetiza en tiempo real.

## Pendiente

- Probar en un teléfono real (todo lo táctil se ha comprobado con emulación Pixel 7).
- Voz real para la radio: ahora es estática sintetizada con subtítulos.
- Fatiga y mirilla inestable, y ampliar cobertura y avance, en próximas iteraciones.
