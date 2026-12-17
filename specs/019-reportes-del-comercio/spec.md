# 019 · Reportes de ventas del comercio

El dueño quiere saber cuánto vendió, por dónde llegan sus pedidos y qué platos salen más, sin sumar a mano. Con esta entrega, `/gestion` ofrece «Reportes» para un rango de fechas, con descarga CSV, y `/admin` ve el mismo resumen por comercio. Todo se calcula de los pedidos cerrados en la base local. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — El reporte cuenta solo pedidos cerrados (`recogido` o `entregado`) por la fecha de cierre en `America/Lima`, dentro de un rango de 1 a 92 días (`RANGO_INVALIDO`). Solo el `dueno` lo ve (`403` para `encargado` y `cocina`), de todas las sedes de su comercio o de una sede (`?filtroSede=`; el parámetro `sede` del panel sigue limitado a la sede de la sesión).
- FR-02 — Trae totales (pedidos, ventas de productos, envíos cobrados, ticket promedio, comisión estimada de AYP) y desgloses por día, por canal (`web propia`, `vitrina`, `venta externa`), por modalidad (`recojo`, `delivery`), por medio de pago y los 10 platos con más unidades. Los cancelados y rechazados se informan aparte, sin importe.
- FR-03 — La descarga CSV (separador `;`, UTF-8 con BOM, importes en soles con dos decimales) tiene una fila por pedido cerrado: fecha, hora, referencia, sede, canal, modalidad, medio de pago, productos, envío y comisión. No incluye nombre ni contacto del comprador.
- FR-04 — La administración ve en `/admin` → «Reportes» el mismo rango con una fila por comercio (pedidos, ventas, comisión estimada) y el total de la plataforma.

Fuera de alcance: gráficos interactivos, reportes contables o tributarios y envío programado por correo.
