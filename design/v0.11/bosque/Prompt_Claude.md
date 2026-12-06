# Last Order · Camino forestal

Trabaja de forma autónoma como desarrollador e integrador de arte 2D. Inspecciona la versión actual de Last Order e implementa el recorrido entre la salida del almacén y la entrada del pueblo. Usa los sistemas existentes de progresión, oleadas, daño y controles. Conecta el recorrido a la salida efectiva del almacén según el flujo del proyecto. Si existe un patio intermedio, conserva su encuentro y enlaza su salida con el bosque.

## Recorrido y fondos incluidos

| Paso | Fondo | Encuadre y encuentro propuesto |
|---|---|---|
| 1 | ![Salida](arte/fondos/01-salida-almacen.png) | Desde la salida exterior, el hormigón da paso a la pista de tierra. Introduce el tramo con zombis existentes. |
| 2 | ![Pinar](arte/fondos/02-curva-pinar.png) | Cámara desplazada a un lado de la curva. Primera manada. |
| 3 | ![Arroyo](arte/fondos/03-cruce-arroyo.png) | Cámara baja en el cruce del arroyo. Reutiliza zombis y pájaros existentes. |
| 4 | ![Collado](arte/fondos/04-subida-collado.png) | Curva en subida entre roca y murete. Presenta al cazador. |
| 5 | ![Descenso](arte/fondos/05-descenso-pueblo.png) | Vista abierta al pueblo desde la pista. Combina una manada con enemigos existentes si hay espacio. |
| 6 | ![Entrada](arte/fondos/06-entrada-pueblo.png) | La tierra se convierte en adoquines. Combate final del oso y bandadas antes de entrar al pueblo. |

Usa los seis fondos en este orden. Ajusta cada encuadre al móvil sin estirar la imagen, conservando el camino y la línea de avance. Vincula aparición, escala y desplazamiento de enemigos al punto de fuga de cada fondo. Evita coberturas grandes que tapen la parte inferior. Mantén la lluvia, el tono frío y las luces cálidas del almacén y del pueblo como referencias. Usa los efectos de impacto existentes sin introducir una mirilla.

## Selección y preparación de fotogramas

Selecciona de cada lámina únicamente las poses necesarias para construir cada secuencia. Ordénalas por acción, ajusta sus duraciones y comprueba el movimiento en el juego. Mantén escala, apoyo en el suelo y pivotes coherentes entre recortes. Efectúa el recorte según la silueta real, elimina fondos oscuros y halos, y verifica el canal alfa sobre el fondo final. Conserva las láminas completas como referencia y exporta al juego solo los fotogramas elegidos. Haz coincidir la aplicación de daño con el fotograma de contacto y el disparo con la animación correspondiente.

### Lobos infectados

![Lobo](arte/enemigos/01-lobo-infectado.png)

Orden de referencia por filas de izquierda a derecha: carrera extendida, carrera recogida, preparación, salto, aterrizaje, caída. Alterna las dos primeras poses para la carrera y encadena preparación, salto y aterrizaje. Cada manada comienza con **al menos tres lobos** en el mismo encuentro. Entran rápido y atacan con una embestida muy veloz. Escalona el contacto de los ataques sin convertir la manada en apariciones aisladas.

### Oso infectado

![Oso](arte/enemigos/02-oso-infectado.png)

Orden por filas: aproximación, pata alzada, zarpazo, apoyo, retirada, caída. Aparece **solo en la escena 6**. Es enorme y tiene **mucha más resistencia a los disparos que los enemigos normales**. Ajusta su vida a partir del daño real del armamento inicial para que aguante muchos impactos y requiera varios ciclos, con progreso visible y persistente entre retiradas. Calibra el tiempo de combate también con las armas mejoradas disponibles en esa fase.

Su ciclo es aproximación, aviso de pata alzada, zarpazo, recuperación, retirada y regreso. Cada zarpazo conectado quita la mitad de la vida máxima por defecto: dos impactos matan desde vida completa sin curación. Aplica daño una vez por zarpazo y respeta las protecciones existentes. Acompáñalo de muchos pájaros infectados reutilizados, en bandadas sucesivas. Coordina sus pasadas con las retiradas y deja visible el aviso del zarpazo. Tras la derrota cancela nuevas apariciones y habilita la entrada al pueblo siguiendo el flujo existente.

### Zombi cazador

![Cazador](arte/enemigos/03-zombi-cazador.png)

Orden por filas: espera, arma alzada, disparo, recuperación, paso y caída. Implementa un fallo deliberado por cada bloque de tres disparos del mismo cazador. Puedes variar cuál de los tres falla, pero en ese intento ningún proyectil puede hacer daño al jugador. Los otros dos disparos pueden evitarse con las reglas normales de cobertura. Lleva la cuenta por instancia y reiníciala si se reinicia el encuentro.

## Verificación

Prueba el recorrido desde el almacén, la carga de las seis escenas en móvil, el mínimo de tres lobos por manada, la velocidad de sus ataques y un fallo del cazador por cada bloque de tres. Comprueba que el oso solo sale en la última escena, que sobrevive a muchos disparos con armas iniciales, que conserva el daño al retirarse, que dos zarpazos conectados matan desde vida completa y que aparecen varias bandadas. Verifica derrota, reinicio y avance al pueblo. Entrega la lista de fotogramas seleccionados, sus secuencias y las pruebas ejecutadas.
