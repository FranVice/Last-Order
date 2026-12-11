# Last Order — v0.15.0 · Fases 1 y 2 + Rex, Comandante Vega y misiones opcionales

Shooter de supervivencia vertical para móvil, pensado para jugarse con un pulgar.
Un helicóptero te deja en una carretera de montaña bajo la lluvia. La radio calla.
Hay que avanzar de cobertura en cobertura por la carretera hasta la puerta de un
almacén grande y oscuro (Fase 1) y salir por detrás al camino forestal que baja al
pueblo (Fase 2).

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
python scripts/e2e_v08.py http://localhost:3000            # todas las secciones
python scripts/e2e_v08.py http://localhost:3000 run        # un bot juega la Fase 1 entera (13 oleadas)
python scripts/e2e_v13.py http://localhost:3000            # 0.13: Bonus Track, oso, Coloso, vender
python scripts/e2e_v14.py http://localhost:3000            # 0.14: Rex, radio, misiones, pantallas
python scripts/e2e_v15.py http://localhost:3000            # 0.15: misión de la ambulancia
```

Secciones: `start shoot cover damage skip death touch run pwa`. Las pruebas de la 0.7
(`e2e_v07.py`, `e2e_fullrun.py`) se retiraron porque recorrían escenas fuera del flujo
activo; siguen en el historial de git.

## Recorrido de la Fase 1

Helicóptero (intro) → **coche abandonado** → *carrera* → **contenedor** → *el Coloso mueve el contenedor, huida* →
**furgón volcado** → *carrera* → **murete frente a la tienda** → *carrera, escaparate, tienda, puerta trasera* → **umbral del almacén**.

| Punto | Oleadas | Enemigos | Qué enseña / qué pasa |
| --- | --- | --- | --- |
| 1 · Coche abandonado | 1–4 | A, B | Disparar tocando al objetivo, recargar, cubrirse y deslizar. Globo amarillo (oleada 3): **cargador ampliado** 5 → 9. |
| 2 · Contenedor | 5–7 | A, B | **Escopeta** (oleada 5). Al despejar la 7, **el Coloso** sale de la niebla, agarra el contenedor y lo desplaza: huida obligatoria. No se le puede abatir ni bloquea el avance. |
| 3 · Furgón volcado | 8–10 | A, B, D | **El lanzador**: recoge un ladrillo, echa el brazo atrás (aviso ≥ 1 s) y lo lanza; la cobertura lo para. **Hacha** (8), **balas explosivas** (9). |
| 4 · Murete | 11–13 | A, B, C, D | El Coloso en combate (11 y 13), varios lanzadores, **suministros** (12). Tras la 13, carrera al escaparate. |
| Umbral del almacén | — | — | Fin de fase y punto de control. **Fusil de asalto** junto a la puerta (tócalo) y botón «Terminar la fase». |

Enemigos: **A** caminante, **B** corredor (zancadas y vaivén lateral amplio), **C** coloso
(12 PV, golpe anunciado 1,1 s), **D** lanzador. Como mucho 4–5 vivos a la vez y un solo
ataque anunciado cada vez. Las cantidades por oleada son las de
`design/v0.8/OLEADAS_PROPUESTA.json` (una prueba unitaria lo comprueba).

**Puntos de control** al llegar a cada cobertura y en el umbral del almacén
(localStorage, guardado v2): vida (mín. 60), puntos, armas, munición y mejoras.
«Reintentar» restablece el punto; el menú ofrece «Continuar» tras recargar.
Un punto de control de la 0.7 (salón, patio…) se descarta al migrar; el fusil
desbloqueado y las estadísticas se conservan.

## Cambios de la 0.15 · Misión «Señal de emergencia» (ambulancia)

Tres escenas con arte propio (llegada, rescate con vista al interior y evacuación con escolta de dos
sanitarios), botón **Investigar**, sanitarios que no reciben disparos, **Pausa › Abandonar misión** y
fracaso sin morir si caen los sanitarios. Detalle, parámetros y arte: `design/v0.15/INFORME_AMBULANCIA.md`.

## Cambios de la 0.14 · Rex, Comandante Vega y misiones opcionales

Parámetros en `src/game/config.ts` (bloques `rex`, `radio`, `sideMissions`); lógica sin motor en
`src/game/systems/{rex,radio,sidequests}.ts` (con pruebas unitarias); datos en
`src/game/data/misiones/`. Inventario de arte: `design/v0.14/INVENTARIO_ARTE.md`.

**Rex** (malinois con chaleco táctico). Estados IDLE → ALERT → RUN → JUMP → ATTACK → RETURN → RECOVERY.
- Orden manual: botón de huella (abajo a la derecha) o **H** (la Q ya cambia de arma).
- Automático (activado por defecto; se quita en Pausa › Opciones): sale solo con **≥ 4 amenazas a ≤ 12 m**.
- Recuperación compartida (manual y automática): **30 s** desde la orden (21 s con la mejora).
- Efecto: neutraliza a un infectado normal; al especial le quita el 35 % de la vida (55 % con
  Entrenamiento); al jefe (Encargado, Oso) solo lo **distrae** 1,8 s (2,8 s), nunca lo mata.
  Las bajas de Rex dan los puntos y monedas normales, una sola vez. No alcanza a los cuervos.
- Si muerde a un especial sin chaleco, recibe un golpe: +6 s de recuperación.
- La recuperación pendiente se guarda en el punto de control.

| Mejora (Armamento › Rex, nivel 2) | Precio | Efecto |
|---|---|---|
| Chaleco reforzado | 300 | Sin contragolpe al morder a especiales |
| Recuperación rápida | 360 | 30 s → 21 s |
| Entrenamiento táctico | 420 | Más daño a especiales y distracción más larga a jefes |
| Ataque múltiple | 520 | Alcanza a dos objetivos |

Ninguna es necesaria para ganar; se conservan entre partidas.

**Comandante Vega** (radio). Ventana arriba con retrato (5 expresiones), subtítulos siempre,
interferencia y sonido opcional (Pausa › Opciones). Cola por prioridad (crítico corta lo normal),
un mensaje cada vez con 2,6 s de pausa, sin repetir la misma clave en 22 s, máx. 4 en cola; nunca
pausa el combate. Avisa de amenazas especiales, poca munición, cambios de zona y señales de auxilio,
y va contando qué pasó en el puesto de la montaña. Cada línea tiene clave `voice` para locución futura.

**Misiones opcionales** (una oferta por punto; combate parado mientras decides, 20 s):

| Misión | Se ofrece en | Desvío | Recompensa (una sola vez) |
|---|---|---|---|
| Señal de emergencia (ambulancia) | Explanada | 3 escenarios (0.15) | 60 monedas, balas, salud; +15 de salud más adelante |
| Patrulla desaparecida (búnker) | Paso forestal | 2 escenarios | 70 monedas, balas, salud, +1 granada |
| Rescate de supervivientes (casa) | Bajada | 3 escenarios | 60 monedas, balas, salud; +15 de salud en el pueblo |
| Suministros médicos (farmacia) | Pueblo | 2 escenarios | 50 monedas, balas, salud |

Estados: ofrecida → aceptada → activa → completada / fallida; o rechazada. Completada no se repite;
rechazada o fallida vuelve a ofrecerse en otra partida. Los puntos de control solo se guardan en la
ruta: morir en un desvío marca la misión como fallida y el reintento vuelve a la ruta. Guardados
anteriores cargan sin cambios (misiones vacías, Rex listo).

**Pantalla adaptable.** Móvil vertical igual que antes. En tablet y PC el lienzo 9:16 crece sin
deformarse hasta el alto disponible; los fondos son 720×1280 y no permiten ver más campo, así que el
margen muestra el escenario en curso desenfocado y los controles salen a los lados. El escalado se
recalcula al cambiar el tamaño del contenedor (rotación, barra del navegador). Opciones de
accesibilidad: texto grande y alto contraste en avisos.

## Cambios de la 0.13.2 · Coloso y Oso sin aviso

- **Coloso** (normales y jefe) y **Oso** atacan en cuanto se arriman, sin aviso: ni tinte rojo
  que late, ni indicador de pata alzada, ni panel tenue, ni sonido previo, ni pulso rojo de la
  barrera. Solo libra el golpe quien **ya** está a cubierto (la barrera sigue agrietándose y
  cediendo al tercer golpe). Ajustable: `bear.raiseMs` / `raiseEnragedMs` (0 = sin aviso),
  `infected.brute.prepMs` y `colossus.warn`.
- El segundo zarpazo del oso sigue siendo independiente: llega 1 s después del primero (fuera
  de la invulnerabilidad tras un golpe).

## Cambios de la 0.13.1 · Comprar munición y Vercel Analytics

- **Armería · Comprar → Munición**: balas de reserva de cada arma desbloqueada en lotes de 10,
  50, 100 o «Llenar» (hasta el máximo de la reserva). Precio por 10 balas: pistola 2,
  escopeta 5, fusil 3, ametralladora 3 (el lote se redondea hacia arriba). Confirmación con
  saldo resultante; compra atómica (`nonce`) y se conserva en el punto de control. La munición
  normal sigue sin poder venderse (evita convertir munición recogida en monedas).
- **Vercel Analytics** (`@vercel/analytics`, `<Analytics />` en `app/layout.tsx`). Hay que
  activarlo en el panel del proyecto (Analytics → Enable) para que recoja datos.

## Cambios de la 0.13 · Combate y Bonus Track «Dead Man's Carnival»

Encargo en `design/v0.13/bonus/PROMPT_CLAUDE.md` (arte de referencia en `design/v0.13/bonus/arte`).

**Combate**
- **El Oso**: dos zarpazos independientes por acercamiento (aviso → zarpazo 1 → apoyo corto
  de 700 ms → aviso completo → zarpazo 2 → apoyo → retirada con cuervos → giro). Cada uno se
  esquiva por separado cubriéndose y aplica daño una sola vez: 50 % de la vida máxima, así que
  dos impactos directos matan desde vida completa. Vida (110) y cuervos sin cambios.
- **Barra del jefe** en una franja reservada del HUD (debajo de la salud, altura fija).
  `config.hud.reserveTop` (280 px del lienzo): los cuervos, su aviso y el del oso nunca se
  dibujan por encima de esa línea, así que siempre se ven y se pueden tocar, también en móvil.
- **El Coloso** (jefe de curva, muelle y almacén): golpe ×2 el de un coloso normal (24 → 48;
  antes 30, ×1,6). Rompe la **barrera de hormigón**: intacta → agrietada → destruida en tres
  golpes bloqueados, con aviso (la barrera late en rojo cuando le queda un golpe y prepara el
  siguiente). Destruida ya no protege (ni de él, ni de proyectiles) y no se recupera hasta el
  siguiente punto. Tramo final (≤ 35 % de vida): avanza ×1,35, sin acortar el aviso del golpe.
  El capó no se rompe. Comprobado que el encuentro se activa tras cambiar de escena y que no
  se cuela en la siguiente (e2e).
- **Punta hueca**: comprobada de punta a punta (comprar → seleccionada → sale con el disparo
  del fusil → se descuenta). Sin arma visible ni mirilla.

**Bonus Track «Dead Man's Carnival»** (`systems/carnival.ts`, `scenes/CarnivalScene.ts`)
- Puesto de feria abandonada con un feriante zombi pacífico que vuelve en cada transición:
  almacén → **ruleta** → bosque → **cabezas** → pueblo → **ruleta rápida** → autopista →
  **cabezas rápidas** → ciudad. Activos ahora: puesto I (al salir del almacén, antes del bosque)
  y puesto II (al terminar el bosque, antes del pueblo). III y IV están definidos para cuando
  existan esas zonas.
- Nunca interrumpe oleadas (va en la transición). Combate en pausa, sin Armamento, HUD de
  combate oculto. Cinco disparos gratuitos de munición de feria (no sale del arsenal ni se
  vende), una participación por transición, botón **Omitir**. Sin dinero real ni apuestas.
- **Idempotente**: el intento se guarda tiro a tiro (`lastorder.save.v2` → `bonus`); al
  recargar se retoma con los disparos que queden, y un intento cobrado no se repite. El cobro y
  el punto de control con el saldo van en la misma escritura. Una partida nueva (sin
  «Continuar») vuelve a tener puestos.
- **Ruleta**: disco independiente que gira sobre la rueda estática del fondo (aceleración
  limitada, cambios de sentido, más rápido con cada disparo). Blancos discretos y excéntricos
  dibujados en Phaser con su valor siempre derecho: centro fijo 5, cerca 10, medio 20, fuera 40,
  extremo 60 (más pequeños cuanto más valen). El toque se transforma al espacio local del disco
  en el instante del impacto; cada blanco acertado queda desactivado. Nivel 1: un 60 y un 40
  (máximo 150, para no adelantar compras de nivel 2: Fase 1 + puesto I < ametralladora en
  cualquier dificultad). Nivel 2 (rápida): tres 60 aún más pequeños (máximo 260).
- **Cabezas**: policía, oficinista, banquero, sanitario (en lugar del obrero, según la
  referencia nueva) y payaso; el feriante nunca es un blanco y se queda a un lado. Cada cabeza
  es un objeto independiente que sube desde detrás del mostrador, se queda, se desplaza de
  carril y baja; reacción al impacto. Diana de la frente 60, gorra / sombrero / gorro 5, resto
  15 (prioridad frente > accesorio > cabeza); un impacto por cabeza; escondidas sin colisión.
  Nivel 2: hasta tres a la vez y apariciones de menos de un segundo con aviso (bombilla roja).
- Feriante con poses clave fundidas (reposo, mira, invita, señala, celebra, se burla, abre las
  manos) y sus frases en bocadillo.
- Arte: `tools/v13_prepare_bonus.py` (rembg) → `public/assets/bonus` y cajas en
  `data/bonus/bonusFrames.ts`; barrera agrietada/destruida con `tools/v13_barrier_states.py`.

**Armería · Vender** (pestañas Comprar / Vender)
- Se venden balas especiales de la reserva (punta hueca, explosiva, perforante) en lotes de 1,
  10, 50, 100 o «Todo»; sin mínimo. Precio = 30 % del precio unitario de compra (kit / balas),
  calculado sobre el lote y redondeado hacia abajo: punta hueca 1 → 2, 10 → 25. Aviso si el lote
  no vale nada o no hay existencias; confirmación con cantidad, total y saldo resultante.
- Decisión: solo reserva. Las balas especiales no tienen cargador propio (la etiqueta va por
  bala), así que todo lo que se tiene es reserva vendible. La munición normal no tiene precio de
  compra y no se vende (evita convertir munición gratuita en monedas); la del Bonus Track tampoco.
- Venta atómica (existencias y saldo en el mismo paso, `nonce` contra el doble toque); vender
  nunca compensa frente a comprar (sin arbitraje). Precios de armas y mejoras sin cambios.

**Pruebas**: unitarias 91 (`tests/carnival.test.ts`, venta en `tests/economy.test.ts`);
e2e `scripts/e2e_v13.py` (57 comprobaciones).

## Cambios de la 0.12 · Limpieza y estructura por fases

- **Fase 1 = carretera + almacén; Fase 2 = bosque**, también en el código y en los recursos:
  `src/game/data/fase1/` (puntos y oleadas, poses de El Encargado), `src/game/data/fase2/`
  (puntos y oleadas del bosque, poses de lobo, cazador y oso) y `src/game/data/comun/`
  (poses y animación de A/B/C/D). `mission.ts` expone `FASE1`, `FASE2`, `PHASES` y `phaseOf()`.
- **Recursos** en `public/assets/comun/` (enemigos A/B/C/D, coberturas compartidas, intro,
  golpe, niebla, globos), `public/assets/fase1/{carretera,almacen}/` y `public/assets/fase2/bosque/`.
  Las claves de textura no cambian. El service worker (`lo-v0.12.0`) precarga los 107 recursos.
- **Fuera el código de la 0.7**: escenas de la casa rural (salón, dormitorio, patio), el jefe
  «El Defensa», saltador, escupidor (bola de ácido y charcos), infectado mayor y el de la cama,
  con su configuración, sonidos y textura de ácido. También los restos de la escena del Coloso
  y del cristal en el reproductor de secuencias y `sceneLayers.ts`.
- **Fuera las imágenes viejas**: fondos y coberturas de la 0.7, armas en primera persona,
  escenas de la 0.8 (coche, contenedor, furgón, murete, tienda) y fondos despejados de la 0.9.
  La silueta del coche rojo queda como máscara de origen en `design/v0.11.1/carretera/car-mask.png`.
- Herramientas obsoletas retiradas; las que siguen escriben en las carpetas nuevas.

## Cambios de la 0.11.1 · Carretera nueva, refuerzos, colosos y manadas

- **Fondos de la carretera** (`design/v0.11.1/carretera`, `tools/v111_prepare_road.py` → `public/assets/v111`): carretera de servicio (coche), curva de acceso (barrera), explanada del almacén (sustituye al furgón volcado) y muelle del almacén (sustituye al murete de la tienda: mismo fondo ×1,5 alrededor del punto de fuga, la puerta a ≈ 19 m). Avance continuo hasta la puerta; T04 entra por ella al umbral (ya no hay tienda ni escaparate). Coberturas bajas en los cuatro puntos; el coche rojo del arcén sigue siendo obstáculo y capa de oclusión, recortado del fondo nuevo.
- **Escena del Coloso eliminada.** Al terminar la curva se colaba la escena guionizada de T02 («otro» Coloso partiendo la barrera), activada por la secuencia que sale de ese punto. Ahora T02 es solo la carrera a la explanada; el combate contra el Coloso de la oleada 7 se conserva. Sin temporizadores pendientes al avanzar o reintentar.
- **Furia de los colosos** (normales y jefe): tras 9 s de encuentro (`colossus.rageAfterMs`, tiempo de juego) se plantan, rugen, tiemblan y se tiñen de rojo 0,9 s y después avanzan ×2,2 (`rageSpeedMult`); el paso de la animación acelera igual y el golpe mantiene su aviso.
- **Refuerzos de El Encargado en tandas:** como mucho una tanda cada vez que se esconde, de 1, 2 o 3 empleados según el tercio del combate previsto (`foreman.batchAtMs` = 14 s / 28 s de combate activo). Entradas separadas 380 ms por los accesos laterales y el pasillo interior; como mucho 4 a la vez (si no cabe, espera). La derrota o el reintento cancelan las entradas pendientes y vuelven las tandas de 1.
- **Manadas de seis** en el collado y el descenso (todas exactamente de seis, repartidas por carriles y escalonadas); el pinar conserva las de tres y el final sigue reservado al oso.
- Pruebas: `pnpm test` y `python scripts/e2e_v111.py <url>`.

## Cambios de la 0.11 · Fase 2 · Camino forestal

**Recorrido.** Tras derrotar a El Encargado, T06 sale por la puerta trasera del almacén (no hay patio) y empieza la Fase 2: seis puntos en el orden de `design/v0.11/bosque` y 12 oleadas más (29 en total).

| # | Punto | Fondo | Encuentro |
|---|---|---|---|
| 1 | `trail` · Salida del almacén | `forest-01` | zombis conocidos (A/B/D) |
| 2 | `pines` · Curva del pinar | `forest-02` | primera manada de lobos (+ zombis) |
| 3 | `stream` · Cruce del arroyo | `forest-03` | zombis y cuervos |
| 4 | `pass` · Subida al collado | `forest-04` | presentación del cazador; manada |
| 5 | `descent` · Descenso al pueblo | `forest-05` | manadas de 4 y 3, cazador y zombis |
| 6 | `village` · Entrada del pueblo | `forest-06` | cuervos y zombis; **El Oso** (jefe, punto de control antes) |

- Fondos ajustados al móvil sin estirar (los 2:3 se recortan a 9:16; los 9:16 solo se escalan) a 720×1280. Cada encuadre lleva su punto de fuga y horizonte medidos sobre la pista: los enemigos nacen donde empieza el camino y su escala sale de esa perspectiva.
- Coberturas bajas: el talud de la cuneta (hecho con el propio primer plano de cada fondo) o la barrera del muelle en la salida; a cubierto tapan ≤ 25 % de la pantalla. Lluvia, niebla fría y luces cálidas (farola del almacén y del pueblo). Sin mirilla.
- Secuencias: **T06** almacén → salida, **T07–T11** carreras entre puntos (cada una acaba en el encuadre de juego del siguiente), **T12** el pueblo y resumen.
- Armamento: en la Fase 2 se desbloquea el nivel 2 de la tienda.

**Lobos.** Manadas de al menos tres en el mismo encuentro (un aullido al entrar; la manada entra entera aunque haya otros vivos). Muy rápidos (6,2 m/s). Se agazapan a 3,2 m, saltan hacia la cámara y el daño entra en el aterrizaje; los turnos escalonan los mordiscos. Golpe con zarpazos rojos (no la embestida humana).

**Cazador.** Se planta a 11–15 m, alza la escopeta (aviso), dispara con fogonazo en la boca del cañón y se recupera. En cada bloque de tres disparos de un mismo cazador, uno (al azar) es un **fallo deliberado**: el trazo se abre a un lado y no puede hacer daño. Los otros dos se bloquean a cubierto. La cuenta es por instancia: un cazador nuevo o un reintento empiezan de cero.

**El Oso** (solo en la entrada del pueblo). Ciclo: aproximación → pata alzada (indicador rojo, momento de cubrirse) → zarpazo → apoyo → retirada (de espaldas, con una **bandada** de cuervos, máx. 4 a la vez) → regreso. Cada zarpazo conectado quita **exactamente la mitad de la vida máxima** (igual en toda dificultad; dos matan desde vida completa); una vez por zarpazo; cubierto, se estrella. Vida 110, sin regeneración entre retiradas; la escopeta le hace un 45 % y la cabeza un 80 %:

| Arma | Impactos para abatirlo |
|---|---|
| Pistola al cuerpo / cabeza | 110 / 46 |
| Escopeta a quemarropa (8 perdigones) | 31 cartuchos |
| Fusil al cuerpo | 85 balas (más de un cargador de 50) |

Al caer se cancelan las apariciones, desaparecen los cuervos y T12 lleva al pueblo y al resumen.

**Fotogramas seleccionados** (`tools/v11_prepare_forest.py` → `public/assets/v11`, alfa limpio, sin halos, mismo lienzo y pies por grupo):

| Enemigo | Poses | Secuencias |
|---|---|---|
| Lobo | `run1` carrera extendida, `run2` recogida, `prep`, `jump`, `land`, `fall` | carrera `run1↔run2` (380 ms); ataque `prep → jump → land` (daño en `land`); muerte `fall` |
| Oso | `approach`, `raise` pata alzada, `swipe`, `support`, `retreat`, `fall` | avance `approach↔support`; `raise` (aviso) → `swipe` (daño) → `support` → `retreat` → `approach` |
| Cazador | `wait`, `raise` arma alzada, `fire`, `recover`, `step`, `fall` | paso `step↔wait`; `raise` (aviso) → `fire` (sale el disparo) → `recover` |

**Pruebas.** `pnpm test` (incluye `tests/forest.test.ts`: recorrido, secuencias, manadas ≥ 3, fallo 1 de cada 3, oso solo en el pueblo, dos zarpazos matan, calibración de vida) y `python scripts/e2e_v11.py <url>` (seis escenas en móvil, velocidad y escalonado de los lobos, cazador con nueve disparos y cobertura, resistencia del oso, daño conservado en las retiradas, bandadas, derrota, reintento, pueblo y recorrido completo desde el almacén).

## Cambios de la 0.10 · El Encargado del almacén

**Encuentro.** La oleada 17, la última del almacén, antes de salir hacia el bosque, es **El Encargado**: un almacenero mayor y corpulento con chaleco naranja. Hay punto de control justo antes. Los demás encuentros no cambian.
- Se parapeta tras su **cajón** a 9,5 m, a un lado (carril 0,5), con el centro de pantalla despejado. El cajón se dibuja siempre delante de él: tapa las piernas de pie y todo el cuerpo agachado.
- **Ciclo:** asomarse (0,7 s) → incorporarse → **preparar el gesto** (0,9 s; 0,7 s con poca vida) → soltar → completar el gesto → agacharse → oculto (2,6–3,4 s).
  - Durante la preparación se tiñe de ámbar y se llena un indicador sobre su cabeza.
  - La herramienta sale **una sola vez**, al entrar en la pose de suelta. Va rotando: llave fija, martillo y vaso de carraca, cada una con su sprite.
  - El vuelo, el derribo de un disparo y el bloqueo con la cobertura son los del lanzador.
- **Daño:** solo cuando está a la vista. La caja de impacto se recorta por encima del cajón, y oculto no recibe daño. Tiene 42 de vida, pose de impacto y cae de rodillas al ser derrotado.
- **Empleados:** cada vez que se agacha sale un empleado por un pasillo lateral, alternando operario y empleada y pasillo izquierdo y derecho. Hay como mucho **2 a la vez**. Alternan sus dos pasos y usan las poses de embestida y caída.
- **Al derrotarlo:** se cancelan los lanzamientos y las apariciones, y caen los empleados que queden. La oleada se cierra y el flujo de siempre sigue con T06 («Por la puerta de atrás, el bosque») y el resumen de la fase.
- Todo va por tiempo del juego, sin temporizadores propios. Un reintento no deja jefes ni herramientas duplicados (comprobado).

**Arte.** Las láminas originales están en `design/v0.10/encargado/`. `tools/v10_prepare_foreman.py` hace lo siguiente:
- Recorta cada pose con rembg (isnet-general-use) y quita el fondo oscuro y el resplandor del jefe. En los empleados elimina los halos (alfa < 50 y bordes rojos).
- Exporta lienzos uniformes con los pies anclados.
- Genera las cajas de impacto en `src/game/data/foremanFrames.ts`.
- Separa el cajón y las herramientas del personaje.

Todo queda en `public/assets/v10/`.

**Monedas.** El Encargado da 8 monedas en Normal y 12 en Difícil; cada empleado, 1. La Fase 1 llega a 186 monedas en Normal, más lo que den los empleados. Lo de nivel 2 sigue bloqueado.

## Cambios de la 0.9.2 · Fondos nuevos de carretera

- Las dos primeras escenas usan fondos nuevos del proyecto (`Imagenes/Nueva Imagenes`): la carretera lluviosa hacia el almacén (coche abandonado) y la curva frente al almacén (barrera de hormigón). Sustituyen a los fondos limpiados con LaMa de la 0.9.1.
- El coche rojo abandonado del arcén (≈19 m) es un obstáculo: los infectados lo rodean por la izquierda y quien pasa por detrás queda tapado y no se le puede disparar a través (`public/assets/v09/car-red-occ.png`, recortado del propio fondo).
- Punto de fuga, anchura del camino, luz de farola y planos de T01/T02 ajustados a las fotos nuevas.

## Cambios de la 0.9.1 · Coberturas, aparición, munición especial y almacén

**Coberturas en primer plano.** El coche y el contenedor ya no ocupan media pantalla:
- **Capó** del coche abandonado (primera persona, chapa oscura mojada con óxido, impactos y gotas) y **barrera baja de hormigón** (grietas, suciedad y franjas amarillas) en el borde inferior.
- Ocupan un 12 % al disparar y un 25 % a cubierto, con una transición suave y casi sin cambio de escala.
- Los fondos se han limpiado: se ha borrado el coche y el contenedor con LaMa (inpainting, Apache-2.0).
- El furgón ocupa menos al cubrirse (acercamiento ×1,6 → ×1,25). El murete no cambia.
- En T02, el Coloso llega hasta la barrera y la parte de un golpe.
- Herramientas: `tools/v09_inpaint_lama.py`, `tools/v09_make_hood.py` y `tools/v09_make_barrier.py`.

**Aparición de los infectados.** Antes entraban al 55 % de opacidad y no llegaban al 100 % hasta acercarse. Ahora salen al 80 % y llegan al 100 % en 0,45 s (`systems/appear.ts`). La lejanía la da el color de la niebla. La dificultad no cambia.

**Punta hueca: qué fallaba.** La compra, el inventario y el consumo funcionaban bien. El problema era lo que se veía:
- El contador del fusil no mostraba la munición especial.
- Con la pistola en la mano no se veía nada.
- En la primera partida el fusil llegaba al final, así que no había dónde usarla.
- Al empezar otra partida se perdía lo comprado.

Ahora:
- La barra del cargador marca en rojo las balas especiales y el nombre del arma indica el tipo.
- Con otra arma aparece «… en el fusil».
- La compra avisa de que va cargada en el fusil y el agotamiento se anuncia.
- Al empezar una partida nueva vuelven el saldo y lo comprado (munición especial, granadas, mejoras, ametralladora). El límite del kit es por partida.

**Almacén.** Tras recoger el fusil en el umbral, el botón «Entrar en el almacén» lanza dos animaciones:
- **T05**: entrada al almacén, la puerta se cierra y graznan cuervos.
- Después vienen **3 oleadas más** (14–16) con más presión (hasta 6 a la vez) y **cuervos** (2, luego 3 y luego 4). El Coloso cierra la oleada 16.
- **T06**: cierre de la fase y resumen.

Con el almacén, la Fase 1 da hasta 178 monedas en Normal. Lo de nivel 2 sigue bloqueado hasta la Fase 2, sea cual sea el saldo. Los precios no cambian.

## Cambios de la 0.9 · Armamento

**Coloso (oleadas 7 y 13).** Había dos fallos:
1. *Cabeza fuera de pantalla.* Al rodear el contenedor o el murete, el Coloso (figura ancha y cercana) se desplazaba al lado libre y su cabeza salía del encuadre: no se le podía apuntar justo cuando venía a golpear. Ahora la posición se corrige para que la cabeza quede siempre a 64 px o más del borde (`keepHeadInView`, en `perspective.ts`).
2. *La cobertura no paraba su golpe anunciado* (aunque el consejo decía que sí). Ahora, si estás cubierto cuando termina la carga, el golpe se bloquea y el Coloso queda aturdido 1,5 s (la barra del jefe lo indica). Sin cubrirte, el golpe sigue haciendo daño.

**Monedas y dificultad.** Cada baja da monedas una sola vez. Normal: caminante 1, corredor 1, lanzador 2, coloso 3, Coloso jefe 6. Difícil: lanzador 3, coloso 5, Coloso jefe 10. En Difícil los enemigos son más rápidos (×1,12), hacen más daño (×1,25) y puede haber uno más a la vez. La dificultad se elige en el menú y queda fija en el punto de control. Los guardados anteriores se cargan con saldo 0 y en Normal.

**Armamento** (botón arriba a la derecha o tecla B). Es un desplegable que pausa el juego; se cierra con ✕, Esc o tocando fuera, y nada de lo que se toca llega al escenario. Comprar pide confirmación y el juego valida cada compra (un doble toque no compra dos veces).

| Artículo | Precio | Cuándo |
|---|---|---|
| Kit de punta hueca (9 balas de fusil) | 75 | Fase 1 (necesita el fusil, 1 por partida) |
| Granada (máx. 2) | 180 | Fase 2 |
| Kit explosivo (6) | 210 | Fase 2 |
| Kit perforante (6) | 230 | Fase 2 |
| Cargador ampliado (30→40) | 250 | Fase 2 |
| Compensador | 280 | Fase 2 |
| Kit de recarga | 320 | Fase 2 |
| Ametralladora | 380 | Fase 2 |
| Cargador de ametralladora (40→55) | 480 | Fase 2 |

Lo máximo que da la Fase 1 es 127 monedas en Normal y 148 en Difícil. Los artículos de Fase 2 cuestan al menos 148 × 1,2 (la prueba `economy.test.ts` lo comprueba). En el fusil se pueden equipar dos mejoras a la vez. Teclas: G para la granada y C para cambiar de munición.

**Modo de prueba local:** `?debug=1&tienda=prueba` abre todo el catálogo con 5000 monedas.

**PC y tablet en horizontal.** El área de juego ocupa todo el alto de la pantalla y los controles pasan a los laterales, así no tapan el escenario. En móvil, la barra de salud tiene su propia línea bajo la barra superior.

## Cambios de la 0.8.3

- Lanzadores: la comprobación de visibilidad recorre toda la cabeza y la mitad alta del cuerpo con margen (antes, solo dos puntos): ya no se plantan asomando a medias por el borde del furgón. Si uno plantado queda tapado (por un empujón o al balancearse), vuelve a avanzar hasta quedar a la vista; nunca lanza tapado.

## Cambios de la 0.8.2

- El Coloso jefe (×2,5 de vida, barra de jefe) también cierra la oleada 7; al caer, otro mueve el contenedor y empieza la huida.
- Los lanzadores no se plantan nunca tapados por el objeto de cobertura: si su cabeza o su pecho quedan detrás de la parte opaca, siguen avanzando hasta quedar a la vista.
- El botón «Cubrirse» funciona igual que el gesto: a cubierto mientras se mantiene pulsado, al soltar se asoma.

## Cambios de la 0.8.1

- **Cobertura integrada**: al mantener pulsado, la cámara se agacha tras el objeto real del
  escenario (coche, contenedor, furgón, murete) en lugar de subir un recorte a media pantalla.
  A cubierto el objeto tapa a los infectados, que asoman por encima. Al asomarse el encuadre
  vuelve a ser exacto (el disparo sigue saliendo donde tocas). Encuadre por punto: `coverView`
  en `data/route.ts`.
- **Nadie atraviesa los objetos**: cada punto define un `blocker` (tramo de suelo que ocupa el
  objeto, con borde en diagonal si hace falta). Los infectados lo rodean por el lado libre
  (`avoidLateral` en `systems/perspective.ts`).
- **Cuerpo a cuerpo**: el cuchillo abate a un infectado normal en 3 golpes y el hacha en 2
  (`hits` en la configuración); a los colosos les hace daño fijo.
- **El Coloso final**: cierra la oleada 13 como jefe, con barra de vida, rugido y presentación;
  vida ×2,5 la de un coloso normal (30 PV, diez veces un caminante). La escena guionizada del
  contenedor (oleada 7) no cambia.
- Lo fijo en pantalla (viñetas, avisos, secuencias) va en una segunda cámara para que el
  acercamiento no lo deforme.

## Sin arma visible y sin mirilla

No hay arma en primera persona, ni mirilla, ni cruz al disparar. El disparo sale
**exactamente** donde tocas (sin desvío ni autoapuntado): en un infectado se ve un
destello y la salpicadura en ese punto, su reacción de impacto y el sonido; en el
escenario, chispa, agujero que se apaga en menos de medio segundo y salpicadura de
agua y barro. Nada queda marcado en pantalla. El retroceso es una sacudida breve.

## Controles (un pulgar)

| Acción | Móvil | Escritorio |
| --- | --- | --- |
| Disparar | Toque corto sobre el objetivo (se dispara al soltar, en el punto tocado) | Clic corto |
| Cubrirse | Mantener pulsado (o tocar la cobertura de abajo) · soltar = asomarse | Mantener clic, botón derecho o `Espacio` |
| Cambiar de posición | Deslizar a izquierda / derecha | Arrastrar o `A` / `D` |
| Recargar | «Pulsa para recargar», botón ⟳ o cubrirse | `R` |
| Cambiar de arma | Botón de arma | `Q` |
| Cuchillo / hacha | Botón redondo · ⇄ alterna | `F` · `X` alterna |
| Saltar una secuencia | Tocar la pantalla o «Saltar» | Clic |

Los gestos se distinguen: un deslizamiento o una pulsación larga nunca disparan, y
los botones del HUD capturan su toque. Durante una carrera o secuencia no hay
apariciones ni daño, la entrada no dispara y solo queda el botón «Saltar»; saltarla
aplica igual su final (punto siguiente y punto de control).

## Animación de los enemigos

Cada tipo tiene seis poses recortadas de la lámina (`tools/prepare_v08_enemies.py`):
mismo lienzo por tipo, pies anclados y escala común. Estados por tiempo (no por
fotogramas): reposo, ciclo de avance (dos pasos alternos con la pose de reposo como
paso intermedio y fundido cruzado corto), anticipación (se echa atrás y se tiñe),
ataque (el daño se aplica una vez, al entrar en la pose), impacto y caída (visible
1–1,4 s antes de retirarlo). El lanzador: avanza con el ladrillo, se planta, prepara,
lanza (el ladrillo vuela separado de su cuerpo) y recoge otro; su impacto es
procedural (retroceso y destello) porque la lámina no trae esa pose. Las cajas de
impacto (cuerpo y cabeza) se miden **por pose** sobre la silueta
(`src/game/data/comun/enemyFrames.ts`). Las figuras fijas de la 0.7 quedan como respaldo.

## Estructura

```
src/game/
  mission.ts                Tipos y consultas de la misión (FASE1, FASE2, PHASES, phaseOf)
  data/fase1/etapas.ts      Fase 1: carretera y almacén (5 puntos, 17 oleadas)
  data/fase1/foremanFrames.ts  Poses de El Encargado y los empleados (generado)
  data/fase2/etapas.ts      Fase 2: camino forestal (6 puntos)
  data/fase2/forestFrames.ts   Poses de lobo, cazador y oso (generado)
  data/comun/animations.ts  Poses y tiempos por estado de A/B/C/D
  data/comun/enemyFrames.ts Lienzos y cajas de impacto por pose (generado)
  data/sequences.ts         Carreras entre puntos de las dos fases (planos, tiempos, sonidos)
  scenes/SequencePlayer.ts  Reproduce las secuencias (cámara, balanceo, fundidos con movimiento)
  scenes/PlayScene.ts       La partida
  entities/                 Infectado por poses, cuervo, El Encargado, oso, proyectiles…
  systems/                  Lógica pura y probada: armas, gestos, turnos, guardado v2, perspectiva…
public/assets/comun/        Enemigos A/B/C/D, coberturas compartidas, intro, golpe, respaldos
public/assets/fase1/        carretera/ (fondos y coche) y almacen/ (interior, El Encargado, empleados)
public/assets/fase2/        bosque/ (fondos, taludes, lobo, cazador y oso)
design/                     Paquetes de diseño por versión (origen de los recursos)
tools/                      Preparación reproducible de los recursos
tests/                      Pruebas unitarias (node --test)
scripts/e2e_v*.py           Partidas automatizadas con Playwright
```

## Recursos de la 0.8

Origen: `design/v0.8/` (bocetos de láminas: no se publican tal cual).

- `tools/prepare_v08_enemies.py` segmenta la lámina de 24 poses completa con rembg
  (los recortes de 256 px cortan manos y caídas), limpia el halo gris, ancla los pies,
  amplía ×2 con enfoque suave, separa el ladrillo del lanzador y mide las cajas por pose.

## Limitaciones conocidas (0.8)

- **Resolución del arte**: los escenarios vienen a 333×760 y las poses a ~230 px de
  alto. Se amplían ×2,2 y ×2: en pantallas grandes se ven blandos. Ampliar no añade
  detalle; hace falta arte de mayor resolución para la versión final.
- **Secuencias**: el paquete no trae fotogramas intermedios ni vídeo. Las carreras se
  componen con los fondos de cada punto (avance de cámara, balanceo, fundidos con
  desplazamiento, lluvia, pasos, respiración, cristales). El Coloso «agarra» el
  contenedor con su pose de golpe; el hueco que deja se rellena por difusión y queda
  tapado por el movimiento y la sacudida. Es una solución provisional.
- **Lanzador**: sin pose de impacto propia (reacción procedural).
- La oclusión tapa a los infectados a más de ~3,8 m que pasan por detrás del objeto;
  los caminos de aparición de cada punto los llevan por el asfalto libre.

## Créditos

- Arte de concepto y bocetos de la 0.8: proporcionados por el autor del proyecto.
- Herramientas de preparación (no se distribuyen con el juego):
  [rembg](https://github.com/danielgatis/rembg) (MIT) con el modelo IS-Net `isnet-general-use`
  (Apache-2.0); [OpenCV](https://opencv.org) (Apache-2.0).
- Fuentes: Big Shoulders e IBM Plex Mono (SIL Open Font License), servidas con `next/font`.
- Motor: [Phaser](https://phaser.io) (MIT). Todo el audio se sintetiza en tiempo real.

## Siguiente

Ruta general: carretera → almacén → **bosque** → pueblo → carretera/autopista → ciudad.
