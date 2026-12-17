# Entrega 002 · Despacho manual con aliado

El comprador elige entre recoger su pedido o recibirlo por un aliado. El comercio prepara la misma orden que ve el comprador. Un operador autorizado acepta el viaje, lo retira y registra el resultado. La modalidad de prueba usa direcciones, dinero, tarifas y cupos ficticios de Huamanga.

| Requisito | Comportamiento |
| --- | --- |
| FR-01 | Una sede habilitada ofrece su zona, fecha, franja, plazas y tarifa. El comprador indica una dirección y ve productos, envío y total antes de confirmar. La entrada directa o por vitrina conserva su atribución cuando cambia la modalidad. |
| FR-02 | Una revisión de carrito vincula productos, sede, dirección, fecha y tarifa durante diez minutos. El envío se reserva junto con el pedido. Los reintentos devuelven la misma referencia y el último cupo solo puede adjudicarse una vez entre todas las sedes del aliado. |
| FR-03 | El comercio prepara desde su bandeja. El aliado usa su propia sesión, decide sobre sus viajes, retira únicamente pedidos listos y registra entrega o incidencia con trazabilidad. El comprador ve el avance mediante su acceso privado. |
| FR-04 | Un rechazo o una incidencia exige motivo. Un viaje retirado conserva su cupo incluso ante incidencia. Solo las entregas completadas generan datos para la rendición de contraentrega. El cierre de caja de recojo conserva sus propios cobros. |
| FR-05 | Antes del primer viaje comercial, fundador y operador acuerdan corredor, cobertura, horario, tarifa, tenencia del dinero y resolución de incidencias. Ambos registran una prueba real autorizada con su resultado. |
| FR-06 | El aliado puede aceptar hoy una reserva futura. El retiro requiere un pedido listo y que haya llegado la fecha y hora de inicio reservada en Lima. La entrega registra la fecha efectiva incluso si cruza la medianoche. |
| FR-07 | Configurar otro corredor con cuenta individual, sedes y tarifas propias. La pausa de admisiones y un cambio de tarifa deben conservar los viajes ya aceptados. |

Se eligió el despacho manual porque permite ensayar el flujo con una empresa que atiende por referencia. El alcance de esta versión comprende asignación al operador por sede y un turno por operador. Una integración con su sistema de flota dependerá de la interfaz que ofrezca el aliado elegido. [Plan técnico](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)
