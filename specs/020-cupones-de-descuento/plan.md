# Plan técnico de los cupones

La migración `db/migrations/023-cupones.sql` crea `coupons` y `coupon_redemptions` (un canje por pedido y uno por contacto y cupón), y añade `carts.coupon_code` y `orders.discount_cents`.

- `src/cupones/cupones.ts`: `evaluarCupon` (validación y descuento, con bloqueo al confirmar), `canjearCupon`, `listarCupones`, `crearCupon` y `cambiarCupon`.
- `src/compra-servidor/compras.ts`: `reviewCart` acepta `cupon` y lo guarda en el carrito; `confirmOrder` lo revalida, descuenta `total_cents` y registra el canje en la misma transacción. `trackOrder` informa `descuentoCentimos`.
- API: `GET/POST /api/v1/gestion/cupones` y `PATCH /api/v1/gestion/cupones/<id>`.
- Interfaz: campo «Cupón» en la revisión del carrito, descuento en el seguimiento y vista «Cupones» en el panel del dueño.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
