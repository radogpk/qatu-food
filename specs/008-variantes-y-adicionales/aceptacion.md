# Aceptación de variantes y adicionales en la carta

## AC-01 · Configurar grupos con límites y concurrencia

FR-01. El encargado de la sede A crea o edita un plato con un grupo obligatorio (`Tamaño`: Regular `+S/ 0.00`, Grande `+S/ 4.00`, mín. 1 y máx. 1) y uno opcional (`Adicionales`: Salsa `+S/ 1.00`, Queso `+S/ 2.00`, mín. 0 y máx. 2). Se rechazan configuraciones con `min > max`, recargo negativo, grupo sin opciones suficientes disponibles o edición con `versionEsperada` desactualizada (`409`). Cocina recibe `403` y la sede B no ve ni puede alterar el plato de A.

## AC-02 · Elegir variantes distintas del mismo plato y validar en servidor

FR-02 y FR-03. Desde `/tienda/polleria` y `/vitrina/polleria`, un comprador agrega al mismo carrito una unidad en tamaño Regular sin adicionales y otra unidad del mismo plato en tamaño Grande con Queso (`+S/ 6.00` sobre el base). El servidor calcula ambos precios unitarios, valida que falten selecciones obligatorias o excesos sobre `max` con error y mantiene intactos los productos sin variantes (compra en un clic).

## AC-03 · Continuación entre canales, cambios durante el turno e histórico inmutable

FR-03, FR-04 y FR-05. Un carrito armado en la web directa con variantes y adicionales continúa en `vitrina.test` conservando las líneas exactas y el origen `directo`. Tras confirmar un pedido, el encargado cambia el recargo de una opción o marca una opción agotada; el reintento idempotente y el pedido confirmado conservan los importes y nombres originales, mientras un carrito abierto sin confirmar recibe `PRECIO_CAMBIO` o `AGOTADO`, deshabilita el incremento de la línea afectada y permite retirarla para continuar.

## AC-04 · Visibilidad en cocina, gestión y seguimiento

FR-05. En gestión (`cocina.a`, `encargado.a`, `dueno.a`) y en `/seguimiento/[token]`, cada línea muestra la cantidad, el nombre del plato y las variantes/adicionales seleccionados al momento de confirmar, manteniendo el aislamiento financiero de cocina y el contrato compatible para el cliente móvil.
