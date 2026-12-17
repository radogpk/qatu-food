# Aceptación del despacho

## AC-01 · Elegir modalidad y conocer el total

Para FR-01, comparar el mismo combo de S/ 40 por canal directo y marketplace en A1. Elegir Centro, Almuerzo y una dirección de ensayo. El total es S/ 49, con S/ 9 de envío. Continuar el carrito conserva domicilio y franja. Una sede sin convenio ofrece recojo. Direcciones vacías y zonas desconocidas producen un error. Al pasar a recojo el cargo de envío es cero.

## AC-02 · Conservar el cupo y la referencia

Para FR-01 y FR-02, en una franja de un cupo preparar un pedido en A1 y otro en B1. Enviarlos en paralelo produce una entrega. Reintentar la confirmación del ganador devuelve la misma referencia. Modificar la tarifa o vencer la cotización exige nueva revisión y aceptación antes de crear una orden.

## AC-03 · Preparar y entregar con roles independientes

Para FR-03 y FR-04, autenticar al aliado, aceptar la entrega e intentar retirarla antes de que el comercio la marque lista. El servidor pide completar la preparación. El aliado ajeno carece de acceso y la cuenta de comercio carece de acceso al portal del aliado. Al quedar listo, el operador retira y entrega. El acceso privado del comprador refleja el mismo estado. Reenviar la misma acción con la misma clave conserva un solo movimiento.

## AC-04 · Resolver fallos y conciliar

Para FR-02 y FR-04, rechazar antes del retiro libera el cupo. Una incidencia documentada tras el retiro mantiene el cupo consumido y deja el caso fuera de entregas liquidadas. Con un pedido entregado de S/ 40, envío de S/ 9 y 4% histórico, la vista devuelve S/ 8 para el operador y S/ 1,60 de comisión. El pago de recojo sigue en cero.

## AC-05 · Primer viaje en campo

Para FR-05, sumar a la [ficha del aliado](../../sdd/investigacion/preparacion-del-delivery.md) el convenio aplicable, responsables, cupo declarado y un cierre por referencia de un viaje real autorizado. Registrar los tiempos observados y las diferencias. Pendiente del piloto con operador y comercio.

## AC-06 · Reservar para mañana y entregar después de medianoche

Para FR-03, FR-04 y FR-06, aceptar un pedido de un día futuro, prepararlo y marcarlo listo. Intentar retirarlo hoy devuelve conflicto y conserva el viaje aceptado. También se deniega el retiro en el día reservado si su franja aún no empezó. Desde la apertura se puede retirar. Si el motorizado entrega después de medianoche, la rendición corresponde al día efectivo de entrega en Lima. La franja «Ensayo local» de las sedes ficticias está abierta hoy desde las 00:00 y permite repetir el flujo sin esperar al almuerzo o a la noche. [Prueba de fecha y franja](../../tests/integration/despacho.test.mjs)

## AC-07 · Replicar y pausar la operación

FR-07. Importar dos veces una ficha del segundo aliado, mantener separadas sus sedes y las del primero, cambiar la tarifa y pausar la admisión. El viaje ya aceptado conserva todos sus importes y puede terminar. [Prueba de incorporación](../../tests/integration/cobertura.test.mjs)
