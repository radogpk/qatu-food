# Plan SDD de Delivery

**Negocio B · Reparto local para comercios de Huamanga**

## Oferta y alianza comercial

Se buscará una empresa de delivery que ya opere con motorizados en Huamanga. La propuesta es que el fundador aporte las aplicaciones, la trazabilidad y la atención al comercio sobre el uso del sistema, y que el aliado gestione su red, turnos, asignaciones, incidencias de reparto y pagos a motorizados. Ambos captarían negocios mediante visitas y referidos. Antes del piloto definirán quién sigue cada prospecto, presenta el precio y responde al comercio. La empresa aliada, el acuerdo y las tarifas están por confirmar.

El comercio podrá contratar solo el reparto. El envío puede originarse en su web propia, en la app del marketplace o en un canal externo como WhatsApp o teléfono. Para este último caso, una cuenta ligera permite indicar su referencia, recojo, destino, contacto y hora de preparación. El comercio conserva el cobro de sus productos en el piloto. Pedir reparto para una venta propia no genera comisión de venta ni requiere contratar el SaaS. El reparto de pedidos captados por el comercio sirve como patrón de oferta. La demanda y la capacidad en Huamanga se medirán en el piloto. [Uber Direct](https://merchants.uber.com/uber-direct.html)

## Despacho, atención y contingencias

La aplicación muestra precio y ventana antes de confirmar. El aliado devuelve disponibilidad y registra aceptación, recojo, entrega o incidencia desde su app de despacho o mediante una API si está disponible. Para el piloto puede usarse un registro compartido con las mismas referencias y estados. El comercio atiende cambios de producto, la plataforma canaliza consultas y comunica el estado al cliente, y el aliado resuelve asignaciones, demoras y fallas en ruta. Cada incidencia conserva hora, responsable, decisión y evidencia.

Para ensayar, se propone un radio de 2 km y dos franjas, con cupo confirmado por el aliado. Antes de seleccionar a un operador se compararán cobertura, tiempos, tarifas, rechazos, soporte y respuesta ante incidentes. Si el aliado está ausente, se suspende la cotización en esa franja y se avisa al comercio. Las entregas ya aceptadas tienen seguimiento hasta su entrega o resolución. Se puede ofrecer recojo o reparto propio del comercio, o derivar a un respaldo previamente probado. Para derivar una solicitud aceptada, se debe confirmar que el primer operador la liberó y, si ya hubo recojo, acordar la entrega física del pedido.

## Cobros, contribución y caja

El consumidor paga el envío y el comercio puede subsidiarlo voluntariamente. Antes de operar se acuerda quién cobra, quién entrega el comprobante correspondiente y cómo se liquidan envíos, subsidios, propinas, devoluciones y fallos. Se propone conciliación semanal. Si la plataforma recauda el envío, liquida al aliado el importe pactado. Si el aliado recauda, la plataforma registra solo la remuneración por intermediación que le corresponda. Cada envío tiene un responsable del cobro y una sola referencia de liquidación. Se propone entregar las propinas íntegramente al motorizado por medio del aliado.

El 88% para el motorizado y 12% para la plataforma era el objetivo del esquema de red directa. Puede servir de referencia al negociar condiciones que preserven el pago al repartidor. El precio del operador incluye su propia gestión y se negocia por separado. La plataforma mantiene la gratuidad para los motorizados. Las tarifas anteriores son hipótesis del expediente. [Modelo Comercial y Financiero](02_Modelo_Comercial_y_Financiero.md#5-tarifario-ilustrativo-de-lanzamiento)

Ejemplo hipotético con productos de S/40 y envío de S/9. El cliente desembolsa S/49. Si la plataforma intermedia y cobra el envío, S/8 se liquidan al aliado por el servicio y S/1 queda como ingreso bruto de la plataforma. Los S/8 son un precio del operador, que paga a su propia red según sus condiciones. Los S/40 son del comercio. Con un costo de cobro supuesto de S/0.57 y otros costos variables de S/0.50, la contribución es −S/0.07 por viaje. Si el cobro costara S/0.35, sería S/0.15, antes de gastos fijos.

Se medirá la contribución por operador, zona, franja y medio de pago, imputando minutos de soporte y costos de espera, fallos y devoluciones. El capital se mantiene en S/2,850, con S/2,300 asignados y S/550 de reserva. Los S/350 de contingencia de delivery forman parte de lo asignado. Antes de asumir adelantos al operador se calcula el desfase entre el cobro disponible y el vencimiento, manteniendo los fondos de terceros identificados por separado.

## Capacidad por operador

Si el aliado confirma dos motos durante dos horas, con ciclos de 30 minutos y ocupación del 75%, la capacidad ilustrativa es de seis viajes por franja. Con tres motos sería de nueve. El cupo se ajusta con tiempos reales de acercamiento, espera, entrega y regreso, y con los minutos de soporte de la plataforma. La capacidad de un segundo operador solo se suma después de verificar sus turnos y disponibilidad efectiva.

## Fases y criterios de avance

| Días | Evidencia esperada |
| --- | --- |
| 0–14 | Buscar operador, comparar ofertas, acordar responsabilidades y simular despacho, cobro y falla. |
| 15–30 | Con aliado y condiciones acordadas, captar comercios juntos, probar los tres orígenes, completar al menos 10 entregas y conciliar todos los cobros. |
| 31–90 | Medir margen y servicio. Antes de ampliar, acumular 60 entregas completadas en cuatro semanas, 90% completas sobre solicitudes confirmadas y aceptadas y 85% puntuales sobre entregas completadas. Registrar rechazos aparte. |
| 91–180 | Abrir una zona o franja por vez si hay contribución no negativa, cupo, caja y conciliación al día. Probar un operador de respaldo antes de ofrecer continuidad adicional. |

## Fichas SDD y aceptación

| Trabajo | Prueba de aceptación |
| --- | --- |
| Despachar sin duplicados | Un pedido externo se reintenta y conserva una solicitud. El aliado devuelve una asignación. Si la libera, el respaldo puede recibirla una sola vez. |
| Resolver una falla | Simular operador sin cupo y cancelación después del recojo. Se informa al comercio y al cliente y quedan registrados el estado, la devolución y cualquier importe acordado por el viaje. |
| Conciliar una semana | Cruzar cobros, comprobantes, propinas, subsidios, ajustes y pagos al aliado. Detectar un cobro duplicado de prueba, explicarlo y corregirlo antes de cerrar. |

[Estrategia SDD y escalabilidad](06_Estrategia_SDD_y_Escalabilidad.md) · [Análisis y potenciación del negocio](05_Analisis_y_Potenciacion_del_Negocio.md)
