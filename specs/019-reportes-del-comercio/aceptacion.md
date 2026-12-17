# Aceptación de los reportes de ventas

## AC-01 · Totales y desgloses

FR-01 y FR-02. Con un recojo en la web propia (efectivo), uno en la vitrina (Yape), un delivery y un pedido cancelado, el reporte del día cuenta 3 pedidos, suma productos y envíos, calcula la comisión solo de la vitrina, reparte por canal, modalidad y medio, ordena los platos por unidades e informa 1 cancelado. Un pedido cerrado ayer no entra en el rango de hoy.

## AC-02 · Permisos y rango

FR-01. `encargado` y `cocina` reciben `403`. Un rango invertido o de más de 92 días da `RANGO_INVALIDO`. Otra sede del mismo comercio filtra; una sede ajena da `403`.

## AC-03 · CSV y administración

FR-03 y FR-04. El CSV empieza con BOM, usa `;` y trae una fila por pedido cerrado sin nombre ni contacto. La administración ve una fila por comercio y el total de la plataforma.

## AC-04 · Recorrido en el navegador

FR-01 a FR-03. El dueño abre «Reportes», ve los totales de hoy con los platos más vendidos y descarga el CSV. Sin errores de consola.
