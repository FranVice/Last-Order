# Last Order · El Encargado del almacén

Actúa de forma autónoma como desarrollador sénior de videojuegos, integrador de arte 2D y responsable de pruebas. Abre el repositorio Last Order, inspecciona el estado actual y ejecuta la implementación. Localiza la escena del almacén, sus enemigos, coberturas y el flujo de avance al patio. Reutiliza el motor y los sistemas existentes. Coloca a El Encargado al final del almacén, antes del patio, y conserva los demás encuentros.

## Arte adjunto

![Ataque y escondite](arte/01-encargado-ataque.png)

Fila superior de izquierda a derecha: alerta con llave, preparación, suelta. Fila inferior: final del gesto, agachado, asomado.

![Reaparición, derrota y objetos](arte/02-encargado-objetos.png)

Fila superior: se incorpora, recibe impacto, cae de rodillas. Fila inferior: llave fija, martillo y vaso de carraca en la celda central, cajón de madera a la derecha.

![Empleados zombi](arte/03-empleados-zombi.png)

Fila superior: operario con casco. Fila inferior: empleada de chaqueta verde. Cada fila contiene dos pasos, embestida y caída.

Recorta cada pose y objeto según sus límites reales. Elimina el fondo oscuro de las láminas del jefe y los halos de los zombis. Exporta PNG con alfa comprobado sobre el fondo del almacén. Mantén escala, apoyo de pies y punto de anclaje estables entre poses. Separa cajón y herramientas del personaje. Integra los recursos en la estructura de assets del proyecto. Conserva el aspecto semirrealista con sombras azul grisáceo y luz ámbar.

## Encuentro

- El Encargado es un almacenero mayor y corpulento con chaleco naranja. Sitúa su cajón a media distancia con el centro de pantalla despejado. El cajón se dibuja delante del jefe cuando se agacha.
- Encadena asomarse, preparar el gesto, lanzar rápido, completar el gesto y agacharse. Mantén una señal visual breve y legible antes de cada lanzamiento. Genera el proyectil una sola vez en el fotograma de suelta y anímalo con el sprite independiente. Reutiliza las reglas de impacto y cobertura del jugador.
- El jefe puede recibir daño mientras está expuesto. Durante la fase oculta, los empleados zombi salen de pasillos laterales y avanzan por los carriles existentes. Alterna los dos pasos de cada variante y usa las poses de embestida y caída. Limita los refuerzos simultáneos para que el jugador conserve margen de reacción.
- Usa la pose de impacto y la caída de rodillas del jefe. Al derrotarlo, cancela sus lanzamientos y nuevas apariciones y resuelve el avance al patio mediante el flujo existente.
- Mantén la experiencia vertical de un pulgar y usa los efectos de impacto existentes. Ajusta las ventanas de ataque y exposición con pruebas de juego.

## Verificación y entrega

Prueba la secuencia completa desde la entrada al almacén hasta el patio. Comprueba el lanzamiento único, la protección al cubrirse, las ventanas de daño del jefe, la aparición de ambos empleados, la victoria y el reinicio sin proyectiles ni temporizadores duplicados. Revisa la composición y el alfa en formato móvil. Ejecuta las comprobaciones disponibles del repositorio e indica qué cambiaste, qué verificaste y cualquier limitación concreta.
