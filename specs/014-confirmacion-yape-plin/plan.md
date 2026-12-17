# Plan técnico de la confirmación de Yape y Plin

La migración `db/migrations/018-confirmacion-pagos.sql` añade `wallet_phone` y `wallet_holder` a `branches`, y `payment_state`, `payment_confirmed_at` y `payment_confirmed_by` a `orders`. Un disparador `BEFORE INSERT` fija el estado inicial. Las restricciones `orders_pago_digital` y `orders_pago_confirmado` se crean después de completar los pedidos existentes: los abiertos quedan por pagar y los cerrados, confirmados con la fecha de la migración, de modo que no se vuelven prepagados. Se crean `payment_proofs`, con un único pendiente por pedido, y la vista `entregas_para_liquidar` con la columna `prepagado` (confirmado antes de `delivered_at`).

- `src/lib/imagenes.ts` reúne la validación y recodificación de imágenes que antes estaba en `src/gestion/fotos.ts`.
- `src/pagos/confirmacion.ts` contiene `registrarComprobante` (bloqueo por intento, huella de la solicitud, código repetido), `decidirPago`, `confirmarAlCobrar`, `capturaComprobante` y `pagoPublico`.
- API: `POST /api/v1/seguimiento/<token>/pago` (JSON o multipart, con comprobación de origen y un límite de 12 cada 10 minutos), `GET /api/v1/seguimiento/<token>` con el bloque `pago`, `POST /api/v1/gestion/pedidos/<ref>/pago` y `GET /api/v1/gestion/comprobantes/<id>` (privado, `nosniff` y CSP estricta). La configuración del dueño acepta `celularBilletera` y `titularBilletera`.
- `src/gestion/turno.ts` proyecta `estadoPago` y `comprobante` fuera de la vista de cocina, confirma al registrar el recojo y suma `pagosDigitales` al resumen. `src/despacho/operador.ts` expone `estadoPago` y confirma al entregar. `src/liquidaciones/periodo.ts` calcula el efectivo esperado según `prepagado`.
- Interfaz: `src/compra/pago-digital.tsx` en el seguimiento, el bloque de pago de la tarjeta, «Yape y Plin» en «Cierre», «Billetera» en «Configuración», el aviso «no cobres» en `/aliado` y la nota en liquidaciones.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
