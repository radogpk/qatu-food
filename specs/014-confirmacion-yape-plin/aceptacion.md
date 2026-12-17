# Aceptación de la confirmación de Yape y Plin

## AC-01 · Billetera de la sede

FR-01. El encargado recibe `403`. Un celular `123` o un titular de una letra responden `400`. El dueño guarda `987 654 321`, que se normaliza a `987654321`, sin cambiar los medios de pago, y la otra sede sigue sin billetera.

## AC-02 · Constancia del comprador

FR-02, FR-03 y FR-08. Un pedido en efectivo no muestra pago digital y rechaza constancias con `SIN_PAGO_DIGITAL`. Un Yape nuevo muestra `por_pagar` con la billetera. Sin datos o con un código no numérico se responde `400`, y con un token inexistente `404`. El código `0012 3456` queda en revisión; su reintento devuelve `repetido`, el mismo intento con otro código responde `INTENTO_REUTILIZADO` y un segundo envío responde `COMPROBANTE_PENDIENTE`. El mismo código en otro pedido responde `CODIGO_REPETIDO`. Un archivo que no es imagen responde `415`. La captura PNG se guarda como WebP: el encargado la abre, cocina recibe `403`, otro comercio `404` y un visitante sin sesión `401`. La vista de cocina no incluye datos de pago.

## AC-03 · Rechazo, reenvío y confirmación

FR-04. Cocina `403`, otro comercio `404`, rechazo sin motivo `400`. Con motivo, el comprador ve «No encuentro la operación en Yape.». Rechazar sin constancia pendiente responde `SIN_COMPROBANTE`. Un código nuevo vuelve a revisión y el dueño confirma; repetir la confirmación o enviar otra constancia responde `YA_CONFIRMADO`. Quedan las dos constancias con su decisión y su autor. Un pedido rechazado no admite constancias (`PEDIDO_CERRADO`). En el navegador, todo el ciclo (rechazo, reenvío con captura, apertura de la captura y confirmación) se hace sin escribir JSON.

## AC-04 · Cierre y cobro en el local

FR-05 y FR-06. Un Yape sin constancia que el encargado registra como recogido queda confirmado por `encargado.a`. En «Cierre», los confirmados suben en 1 pedido y S/ 8,00, y los pedidos sin constancia en 1. Cocina no ve el resumen.

## AC-05 · Liquidación del reparto

FR-05 y FR-07. Un Yape confirmado antes de la entrega aparece en `/aliado` como confirmado. En la liquidación es `prepagado`, con esperado y saldo en `0`, y el reparto entre comercio y plataforma no cambia. Un Plin cobrado por el aliado en la puerta queda confirmado por `aliado-demo`, no es prepagado y su esperado es productos más envío.

## AC-06 · Coherencia en la base

FR-08. Un Yape nuevo queda `por_pagar`, sin fecha de confirmación. La base rechaza quitarle el estado, confirmarlo sin fecha y poner estado a un pedido en efectivo.
