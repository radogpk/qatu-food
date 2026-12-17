# 003 · Liquidación diaria de contraentregas

El dueño de una sede contrasta los importes rendidos con los productos y el envío de cada pedido entregado. Puede explicar una diferencia, cerrar el día y recuperar su constancia. El circuito se ejecuta en la instalación local con datos ficticios. [Plan](plan.md) · [Escenarios](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — Consultar las entregas completadas de la sede por fecha de entrega en Lima. Incluir su referencia, origen, productos, envío, tarifa del operador y comisión histórica.
- FR-02 — Registrar una rendición por referencia. Mantener el importe original y registrar un ajuste único con actor y motivo cuando exista diferencia.
- FR-03 — Cerrar solo un conjunto de entregas rendidas y cuadradas individualmente. Registrar los importes por parte, el dueño, la hora y las referencias del cierre. Los reintentos deben conservar el mismo corte.
- FR-04 — Un dueño solo consulta y modifica su sede. El personal de cocina y los encargados tienen vedados los movimientos de liquidación. Los cierres conservan su desglose aunque se entregue otro pedido del mismo día.
- FR-05 — Permitir que el dueño consulte desde gestión la constancia histórica de cada corte y descargue su desglose en el equipo.
