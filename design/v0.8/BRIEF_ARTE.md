# Dirección artística
Estilo actual: terror cinematográfico semirrealista, desaturado, luz fría y acentos ámbar, carretera húmeda y niebla. Mantener diseño, vestimenta, cara y proporciones constantes. Cámara frontal en enemigos para shooter en primera persona.

Los recortes de 6 poses por tipo proceden de una lámina 1536×1024; no son sprites transparentes ni animaciones completas. Revisar bordes (sobre todo Coloso y poses caídas), eliminar fondo gris con segmentación y revisar manualmente, exportar PNG RGBA. No eliminar zonas grises del personaje. Preparar lienzo uniforme con margen suficiente para manos y caída, anclar pies o suelo, conservar escala entre poses. Generar arte de mayor resolución si hace falta; no fingir que reescalar añade detalle.

A/B/C: reposo o preparación, dos pasos alternos, ataque, reacción, caída. D: reposo, recoger, aproximarse, preparar, lanzar, caída; falta reacción de impacto específica. Las dos poses de avance son un mínimo; añadir contactos intermedios si el ciclo resulta brusco. Proyectil separado del sprite durante lanzamiento. Mantener caída visible antes de retirar enemigo.

Escenarios: seis referencias verticales recortadas. Adaptar encuadre a lienzo real sin estirar, mantener horizonte y camino coherentes; crear fondo limpio y cobertura independiente con alfa para oclusión. No reutilizar infografía como fondo.

Sin arma ni mirilla; impacto de bala localizado, sin marcas persistentes de apuntado.
