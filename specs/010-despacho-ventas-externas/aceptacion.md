# Aceptación de despacho de ventas externas

## AC-01 · Registro, permisos, validación e idempotencia

FR-01 y FR-03. `encargado.a` o `dueno.a` solicitan un envío externo válido y obtienen `referencia`, `trackingToken`, `envioCentimos` y `totalCentimos` con `origin = "directo"` (`comisionCentimos = 0`). `cocina.a` recibe `403`. Se rechazan importes negativos, medios de pago no habilitados en la sede (`409`), vuelto menor al total (`400`) y reutilización de `intento` con datos distintos (`409`), mientras que el reintento idempotente devuelve la misma referencia sin descontar dos cupos.

## AC-02 · Reserva de cupos y respeto a pausas de atención

FR-02. Si `deliveryPausado = true` o `pedidosPausados = true`, el registro de despacho externo devuelve `409` (`DELIVERY_PAUSADO` o `SEDE_PAUSADA`) sin reservar cupo. Con atención abierta, descuenta exactamente un cupo de la franja elegida.

## AC-03 · Ciclo completo con aliado, seguimiento y liquidación

FR-04 y FR-05. Desde `/gestion`, `encargado.a` solicita el envío externo y obtiene el enlace `/seguimiento/[token]`. `operador.local` ve el viaje en `/aliado` con el medio de pago y vuelto, lo acepta, retira y entrega; `cocina.a` ve el detalle sin montos financieros; `dueno.a` rinde y cierra la liquidación del día viendo comisión S/ 0.00 para el comercio y pago exacto al aliado.
