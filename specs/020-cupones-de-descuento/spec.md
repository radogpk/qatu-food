# 020 · Cupones de descuento del comercio

Un comercio que empieza en la plataforma necesita atraer su primer pedido y premiar al cliente que vuelve. Con esta entrega, el dueño crea cupones en `/gestion` y el comprador escribe el código al revisar su pedido en la web propia o en la vitrina. El descuento lo asume el comercio, se aplica solo a los productos y queda congelado en el pedido. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — El `dueno` crea un cupón para su comercio con código único (4 a 20 letras o números, sin distinguir mayúsculas; `CUPON_DUPLICADO`), tipo porcentaje (1 a 50 %) o monto fijo (S/ 1 a S/ 500) (`VALOR_INVALIDO`), compra mínima en productos, vigencia por fechas de Lima (`VIGENCIA_INVALIDA`) y usos máximos opcionales. Lo pausa o reactiva. `encargado` y `cocina` reciben `403`.
- FR-02 — Al revisar el carrito, el código se valida contra la sede: inexistente, de otro comercio o pausado (`CUPON_INVALIDO`), fuera de vigencia (`CUPON_VENCIDO`), sin usos (`CUPON_AGOTADO`) o bajo el mínimo (`MINIMO_NO_ALCANZADO`). La revisión muestra el descuento y el nuevo total; el envío no se descuenta y el total nunca es negativo.
- FR-03 — Al confirmar, el cupón se vuelve a validar con bloqueo (su valor no se edita después de creado; solo se pausa): si se pausó o venció, el error de la revisión; si el mismo contacto ya lo usó, `CUPON_YA_USADO`; si se agotó entre la revisión y la confirmación, `CUPON_AGOTADO`. El canje y el pedido se guardan en la misma transacción y el reintento idempotente no gasta otro uso.
- FR-04 — El pedido guarda el descuento: el importe de productos queda descontado, la comisión de la vitrina se calcula sobre ese importe y el seguimiento, el panel y los reportes muestran el descuento.

Fuera de alcance: cupones de la plataforma pagados por AYP, cupones por plato y campañas automáticas.
