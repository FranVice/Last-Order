# Last Order — v0.2

Shooter de supervivencia vertical para móvil, pensado para jugarse con un pulgar.
Carretera de servicio en la montaña, niebla y una instalación abandonada: los
infectados bajan desde el fondo y hay que decidir a cuál disparar antes de que lleguen.

Next.js 16 · TypeScript · Phaser 4 · PWA preparada para Vercel.

## Arrancar

```bash
pnpm install
pnpm dev            # http://localhost:3000
```

Producción local (con service worker activo):

```bash
pnpm build && pnpm start   # http://localhost:3000
```

Comprobaciones: `pnpm check` (tipos + lint + pruebas unitarias + build).
Prueba de juego automatizada (requiere el servidor en marcha y Chrome instalado):

```bash
python scripts/e2e_play.py http://localhost:3000    # partida completa, reinicios, táctil
python scripts/e2e_cover.py http://localhost:3000   # cobertura, lanzador, recarga
```

## Controles

| Acción | Móvil | Escritorio |
| --- | --- | --- |
| Disparar | Tocar al infectado | Clic sobre el infectado |
| Disparo a la cabeza (×3 daño) | Tocar la cabeza | Clic en la cabeza |
| Cubrirse (mientras se mantiene) | Mantener el dedo sobre la barrera (franja inferior) | Mantener `Espacio`, `Mayús`, botón derecho o clic sobre la barrera |
| Recargar | Quedarse a cubierto ~1 s | Igual |
| Pausa | Botón ❚❚ (abajo a la derecha) | Botón, `Esc` o `P` |
| Silenciar | Botón de sonido en el título / pausa | `M` |
| Empezar / Reintentar | Botón | Botón, `Enter` o `Espacio` |

Los botones del HUD capturan su toque y nunca disparan; el resto de la pantalla
deja pasar los toques al juego. La pistola tiene una cadencia mínima de 210 ms.

**Sin conflicto de gestos:** la barrera ocupa la franja inferior, donde descansa el
pulgar. Pulsar ahí nunca dispara: solo cubre mientras dura la pulsación. Tocar por
encima dispara al instante, así que el disparo no espera a distinguir un toque de
una pulsación larga. A cubierto no se puede disparar.

## Novedades de la v0.2: cobertura, recarga y lanzador

- **Barrera de hormigón** en primer plano (recortada del panel 2 de la lámina). Al
  cubrirse, la barrera sube y llena la mitad inferior de la vista, el entorno se
  oscurece y la cámara baja ligeramente; al soltar, vuelves a asomarte (170 ms).
- **Cargador de 8 balas.** Sin balas, el gatillo hace clic en vacío. Se recarga
  permaneciendo a cubierto ~1 s seguido; si te asomas antes, la recarga se pierde.
- **Lanzador** (desde la oleada 3): se planta a 13–19 m. Antes de cada lanzamiento
  se tiñe de ámbar, alza una piedra y muestra un indicador circular que se llena en
  1 s; en el HUD aparece «¡Cúbrete!». La piedra tarda 1,25 s en llegar.
  - A cubierto, rebota en el hormigón sin daño.
  - Asomado, quita 16 de vida.
  - Puedes derribarla en el aire de un disparo (+50) o interrumpir la preparación
    disparando al lanzador.
- Los infectados que llegan cuerpo a cuerpo golpean igual aunque estés a cubierto:
  la cobertura protege de los objetos, no sirve para esconderse indefinidamente.
- Fin de partida con «Objetos esquivados o derribados».

## Reglas de la v0.1

- Infectados con silueta propia: **caminante** (equilibrado), **corredora**
  (rápida, frágil, zigzaguea) y **bruto** (lento, aguanta 8 impactos, golpea fuerte).
- Al recibir un impacto retroceden y se tambalean; un anillo rojo bajo los pies
  avisa de que están a punto de golpear.
- Oleadas crecientes: más infectados, aparición más rápida y más velocidad.
  La oleada 1 solo trae caminantes; la 2 introduce corredoras, la 3 lanzadores y la 4, brutos.
- Fin de partida a 0 de vida. Reinicio inmediato; récord guardado en el dispositivo.
- Subtítulos de radio breves y no bloqueantes en las oleadas 1, 3 y 5.

Todo lo ajustable (velocidades, daño, vida, cadencia, oleadas, perspectiva) está en
[`src/game/config.ts`](src/game/config.ts).

## Estructura

```
src/app/                Next.js: layout, página, manifiesto PWA
src/components/         Interfaz web (React): título, HUD, pausa, fin de partida
src/game/
  createGame.ts         Crea/destruye Phaser y expone el controlador
  bridge.ts             Eventos tipados juego ⇄ interfaz
  config.ts             Valores ajustables
  scenes/               BootScene (carga) y PlayScene (partida)
  entities/Infected.ts  Infectado: avance, golpes, impactos, muerte
  systems/              Lógica pura y probada: perspectiva, oleadas, combate
  audio/Sfx.ts          Efectos sintetizados con Web Audio
public/assets/          Fondo, niebla y sprites optimizados
public/sw.js            Service worker (caché sin conexión)
tools/                  Scripts que generan los recursos desde Imagenes/
tests/                  Pruebas unitarias (node --test)
scripts/e2e_play.py     Partida automatizada con Playwright
```

Phaser se carga solo en cliente con `import()` dinámico; hay una única instancia
(protegida frente a StrictMode y recarga en caliente) y `destroy()` libera lienzo,
contexto WebGL, audio y oyentes. Cada reinicio recrea la escena con estado limpio.

## Recursos

- `Imagenes/Supervivencia en la carretera neblinosa.png` es el original y no se modifica.
- `tools/make_background.py` reencuadra el panel de la carretera a 9:16, prolonga el
  primer plano, aplica gradación y genera la textura de niebla.
- `tools/make_cover.py` recorta la barrera del panel 2: detecta el borde superior por
  columna y conserva las asas con rembg.
- `tools/make_sprites.py` recorta los tres infectados con rembg (modelo
  `isnet-general-use`) y añade una luz de recorte para que la silueta se lea en la
  oscuridad. `tools/make_icons.py` genera los iconos PWA.
- Peso total de recursos del juego: ~680 KB. El audio no usa archivos.

## PWA: qué se ha comprobado y dónde

| Comprobación | Entorno |
| --- | --- |
| Manifiesto válido, iconos 192/512 y maskable servidos | Chrome de escritorio (build de producción) |
| Service worker activo y juego cargando sin conexión | Chrome de escritorio, móvil emulado |
| Criterios de instalación de Chrome (`Page.getInstallabilityErrors`): solo aparece `in-incognito`, propio del navegador de pruebas | Chrome de escritorio automatizado |
| Disparo táctil, HUD sin disparos accidentales, sin scroll | Emulación Pixel 7 |
| **Teléfono real** | **Pendiente** |

## Hoja de ruta (propuestas de diseño)

- **v0.2 Cobertura y recarga.** Hecha (ver arriba).
- **v0.3 Mirilla inestable.** Deriva gradual ligada a causas visibles: vida baja
  (latido y viñeta) y fatiga por disparo continuado. Se recupera a cubierto.
- **v0.4 Avance entre coberturas.** Deslizar hacia arriba sobre un icono de cobertura
  marcado; transición con travelling corto. Cada posición cambia carriles y distancias.
- **v0.5 Escopeta y cuerpo a cuerpo.** Escopeta: dispersión en cono, potente de cerca,
  recarga lenta. Cambio de arma deslizando en horizontal sobre el HUD (fuera del área
  de juego). Cuerpo a cuerpo: deslizar sobre un infectado que ya está encima; un toque
  sigue siendo disparo, así que no hay conflicto.
- **Narrativa.** Secuencias opcionales de 4–5 ilustraciones fijas con voz, sonido y
  subtítulos, saltables desde el primer fotograma, y continuidad de personajes y escenarios.

## Créditos

- Arte de concepto (fondo y personajes): lámina proporcionada por el autor del proyecto.
- Recorte de sprites: [rembg](https://github.com/danielgatis/rembg) (MIT) con el modelo
  IS-Net / DIS `isnet-general-use` (Apache-2.0). Se usa solo como herramienta; no se distribuye.
- Fuentes: Big Shoulders e IBM Plex Mono (SIL Open Font License), servidas con `next/font`.
- Motor: [Phaser](https://phaser.io) (MIT). Audio sintetizado en tiempo real; sin muestras de terceros.
