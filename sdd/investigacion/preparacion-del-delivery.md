# Preparación de la función 002 — Delivery con aliado

Ficha para entrevistar a operadores y ensayar el despacho antes de especificar la función. El operador, sus tarifas y las condiciones del piloto están por confirmar. Priorizar un corredor y una franja que el candidato pueda demostrar en turno.

## Qué obtener del operador

| Tema | Evidencia que debe dejar la reunión |
| --- | --- |
| Cobertura y capacidad | Zona, franja, cupo verificable, tiempo para aceptar o rechazar, ventana de entrega y contacto responsable por turno. Observar cómo despacha, actualiza el cupo y atiende un rechazo. |
| Tarifa y contingencias | Cotización escrita que indique precio por zona, espera, retorno y cancelaciones. Acordar quién responde ante falta de cupo, retraso, fallo después del recojo, devolución y reclamo. |
| Cobro y liquidación | Determinar quién cobra productos y envío en cada medio, quién emite el comprobante correspondiente y cómo se tratan contraentrega, subsidios, propinas, diferencias y devoluciones. Pedir un ejemplo sin datos personales. Definir referencias, plazo de rendición y responsables del cierre. |
| Despacho y datos | Confirmar si existe API, entorno de prueba, referencia externa y avisos de estado. Si se opera manualmente, nombrar a quien recibe, acepta y actualiza. Acordar qué datos recibe el operador para cotizar y qué contacto y dirección necesita para atender cada viaje aceptado. |

## Flujo que se ensaya

1. El comprador pide desde la web propia o la vitrina común. Registrar la referencia del pedido, la sede y el origen. Un enlace propio que abre la app conserva `directo` y 0% de comisión de venta. Una compra captada por la vitrina conserva `marketplace` y la regla de su plan. Registrar por separado al operador del viaje y quién refirió al comercio.
2. Verificar cobertura y cupo para la sede, el destino y la franja. Mostrar productos, envío, total, ventana y vigencia antes de confirmar. La cotización por sí sola no reserva una moto.
3. Con la confirmación del comprador, registrar una solicitud vinculada al pedido. El operador acepta o rechaza con motivo y, al aceptar, asigna a su motorizado y comunica los estados de recojo, entrega o incidencia.

**Opción manual para un piloto acordado.** Usar un registro compartido con acceso restringido. La plataforma registra referencia única, zona, franja, total y estado. El despachador confirma recepción y aceptación, y actualiza las horas y el resultado. Para un viaje aceptado se comparte solo el contacto y la dirección necesarios en el canal operativo autorizado. Ante una respuesta perdida, consultar por la misma referencia antes de reenviar o derivar. Una API se evalúa cuando exista acceso de prueba o cuando el trabajo manual limite el cupo o genere errores repetidos.

## Ensayos con datos ficticios

| Caso | Resultado que deben poder demostrar juntos |
| --- | --- |
| Sin cupo | El operador rechaza o informa que se agotó el cupo. La plataforma informa que el envío no se confirmó y ofrece recojo, si está habilitado, con un total que el comprador debe aceptar. Quedan el motivo y la hora, sin viaje activo ni cargo de envío. |
| Solicitud o aviso repetidos | Reenviar la solicitud tras simular una respuesta perdida y repetir el aviso de entrega. Queda un solo viaje y un solo importe liquidable, vinculados al pedido original. Si hay que derivar un viaje aceptado, verificar primero que el operador lo liberó. |
| Contraentrega y cierre | Simular un pedido directo con S/ 40.00 de productos y S/ 9.00 de envío. Con S/ 8.00 al operador como supuesto de ensayo, el registro explica S/ 49.00 entre S/ 40.00 del comercio, S/ 8.00 del operador y S/ 1.00 bruto de la plataforma. Si la rendición ficticia es S/ 48.00, queda S/ 1.00 pendiente de explicar y el cierre sigue abierto. Ensayar también un fallo tras el recojo y registrar quién decide el ajuste. |

Guardar operador, fecha, franja, referencia ficticia, resultado y pendientes en el [registro de evidencia](registro-de-evidencia.md). La conciliación con **dinero real** pertenece al cierre operativo del piloto autorizado, con cobros y rendiciones efectivas, comprobantes, ajustes y fondos de terceros separados. Esta ficha y la entrega 001 de recojo no acreditan ese cierre.

## Decisión para el siguiente paso

- **Avanzar a especificar 002** si el candidato confirma por escrito la viabilidad de zona, franja, tarifa, cupo y responsables, y los ensayos cuadran. Comparar los dos esquemas del plan 08. Si cobra la plataforma, su ingreso logístico es la tarifa menos el pago al operador. Si cobra el operador, es el cargo de despacho que se pacte. En ambos casos estimar el aporte por viaje restando costos de procesamiento asumidos, fallos y tiempo de coordinación.
- **Habilitar un piloto real acotado** cuando el acuerdo defina cobros, contingencias y cierre, el cupo se confirme en turno y se pueda atender y conciliar la operación. Registrar alcance, fecha y responsables antes de publicar la modalidad.
- **Ajustar o pausar** si falta acuerdo, el cupo es incierto, se duplican viajes o saldos, quedan diferencias de dinero sin resolver o el precio no sostiene el servicio. Mantener recojo cuando esté habilitado. Si la falla ocurre durante el piloto, suspender nuevas cotizaciones en la franja y dar seguimiento a los viajes ya aceptados. Anotar qué cambio y qué prueba permitirían volver a decidir.

[Plan de delivery con aliado](../../08_Plan_SDD_Delivery.md) · [Modelo de negocio de Huamanga](../../09_Modelo_de_Negocio_Huamanga.md) · [Plan de campo](plan-de-campo.md)
