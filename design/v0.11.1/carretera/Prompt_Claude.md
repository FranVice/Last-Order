# Last Order · Fondos de carretera y refuerzos del almacén

Aplica esta actualización al proyecto actual. Conserva el ciclo de El Encargado: se asoma, lanza la herramienta y se esconde tras el cajón. Reutiliza los dos empleados zombi y sus animaciones existentes.

## Refuerzos de El Encargado

Durante cada fase en que el jefe se esconde, emite como máximo una tanda desde los accesos laterales. El tamaño aumenta de 1 a 2 y después a 3 según el tiempo activo del encuentro. Usa umbrales configurables. Como punto de partida, toma el primer tercio de la duración prevista para salir de uno en uno, el segundo para salir de dos en dos y el último para salir de tres en tres. Los tiempos se cuentan desde el inicio del combate y se congelan con la pausa. Si un umbral vence mientras el jefe está expuesto, aplica el nuevo tamaño en la siguiente tanda.

Reparte cada tanda por los accesos y carriles actuales, con una ligera separación entre entradas para que se lean las siluetas. Limita la acumulación de empleados en pantalla. Si no cabe una tanda completa, retrásala al siguiente momento válido. Al derrotar al jefe o reiniciar el encuentro, cancela entradas pendientes. Prueba que se observan tandas de uno, dos y tres durante un combate prolongado y que al reiniciar vuelve la fase de uno.

## Fondos iniciales

Sustituye los fondos de las tres primeras escenas en el orden indicado. Usa el encuadre vertical y conserva el centro y el tercio inferior libres para el combate. Los coches abandonados forman parte del fondo. Reutiliza los puntos de aparición y las capas de cobertura actuales, revisando su alineación en móvil. Comprueba el avance visual al almacén y la legibilidad de enemigos y efectos de impacto.

![01-carretera-servicio](arte/01-carretera-servicio.png)

![02-curva-acceso](arte/02-curva-acceso.png)

![03-entrada-almacen](arte/03-entrada-almacen.png)


## Coloso y manadas del tramo final

- Reproduce la transición donde se cuela la escena del Coloso al terminar un tramo. Localiza qué evento activa esa escena y corrige la activación fuera de su punto previsto. Conserva el encuentro del Coloso en el punto que marque la progresión existente. Comprueba que se activa una sola vez cuando corresponde y que al avanzar o reiniciar no quedan eventos pendientes de la escena anterior.
- Da a los colosos una fase inicial con su velocidad habitual y una fase avanzada en la que se muevan muy rápido. Usa un umbral de tiempo activo del encuentro configurable y un multiplicador de velocidad. Anticipa el cambio con un gesto legible. Verifica que la aceleración se nota y que las animaciones e impactos siguen sincronizados.
- En las últimas partes jugables del bosque, haz que cada manada aparezca en grupos de exactamente seis lobos. Mantén su ataque rápido y escalona sus entradas por carriles como parte de una misma tanda. Conserva las manadas iniciales de al menos tres y el final reservado al oso con las bandadas existentes. Como punto de partida, aplica los grupos de seis a los tramos 4 y 5 si se configuran allí encuentros con lobos, con una manada de seis como mínimo en el descenso al pueblo. Comprueba que el límite de enemigos activos permite la tanda completa y que el reinicio no duplica apariciones.
