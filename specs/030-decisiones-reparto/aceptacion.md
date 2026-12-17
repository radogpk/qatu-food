# Aceptación de 030

## AC-01 · Soltar antes del recojo y reasignar después
FR-01. Motivo inválido u «otro» sin detalle: rechazo. Un viaje ajeno no se suelta. Al soltar, el viaje vuelve a «solicitado» sin repartidor, el pedido no se cancela, la oferta pasa al otro repartidor y repetir es idempotente. Tras el recojo: `YA_RECOGIDO` al soltar e `INCIDENCIA_DEL_DESPACHO` al intentar cancelarlo. El despachador reasigna con motivo y decisión de pago; el efectivo es de quien entrega y la ganancia, de quien decidió el despachador.

## AC-02 · Prioridad de lo soltado
FR-01. Con un viaje nuevo y otro soltado esperando, el primero en ponerse disponible recibe el soltado.

## AC-03 · Tope de efectivo
FR-02, FR-03. Reglas inválidas: rechazo. Con el repartidor en su tope, un Envío en efectivo no se le ofrece y uno con Yape sí; la ficha marca el tope y el saldo. Al subir el tope, lo pendiente se ofrece.

## AC-04 · Horario sin efectivo
FR-04. Dentro del horario: pedido con delivery y Envío en efectivo rechazados con `EFECTIVO_NOCTURNO`; con Yape, aceptados. Fuera del horario, el efectivo vuelve.

## AC-05 · Liquidación del operador
FR-05. Firma sha256, cuadre del efectivo, «a rendir» = efectivo − ganancia por repartidor, diferencia y nota por repartidor tras cerrar con faltante, que queda como deuda en su saldo.

## AC-06 · Avisos push
FR-06, FR-07. Suscripciones inválidas rechazadas. Oferta urgente con la vida de la oferta (≤ 60 s), pedido nuevo al local y estado al comprador, sin nombre, teléfono ni dirección. Simulado: nada sale. Web Push: cifrado aes128gcm descifrable y VAPID válido hacia el receptor local; el servicio externo queda retenido sin ninguna conexión; una suscripción que responde 410 se revoca.

## AC-07 · En el teléfono, accesible
FR-01, FR-02, FR-05, FR-06. El repartidor no ve «Informar incidencia», suelta el viaje con motivo, el local lo sigue viendo en pie, la ficha muestra los soltados, y reglas y liquidación están en el despacho. axe sin infracciones.

## AC-08 · Carga y app
FR-03, FR-06. Asignación concurrente sin dobles ni sobrecapacidad con el ciclo de fondo activo; `flutter analyze` limpio y `flutter test` con la capa de avisos.
