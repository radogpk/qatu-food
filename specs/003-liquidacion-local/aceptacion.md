# Escenarios de liquidación

## AC-01 · Entregas y permisos

FR-01, FR-04. Un dueño consulta únicamente entregas completadas de su sede en la fecha de Lima. Una venta para recojo, una solicitud de otra sede, la fecha contigua y el laboratorio quedan fuera. Una sesión de cocina o encargado obtiene acceso denegado.

## AC-02 · Diferencias por referencia

FR-01, FR-02, FR-03. Con S/ 40 en productos y S/ 9 de envío, registrar S/ 48 deja S/ 1 por rendir. Una rendición excesiva de otra entrega no permite compensarlo. Repetir la rendición reproduce el asiento. Un ajuste de +S/ 1 con motivo cuadra la primera referencia y conserva el registro original.

## AC-03 · Cierre inmutable y suplementario

FR-02, FR-03, FR-04. Cerrar dos veces la misma selección produce el mismo corte. Un cambio posterior en el conjunto pendiente obliga a revisarlo. Las entregas tardías pueden generar un segundo corte del día con referencias distintas y el primer corte conserva su desglose.

## AC-04 · Recorrido del dueño

FR-01, FR-02, FR-03, FR-05. Desde gestión, consultar un pedido enviado y entregado por el circuito integrado, rendirlo, explicar una diferencia, cerrar y descargar una constancia con los importes del comercio, del operador y de la plataforma.

## Resultado técnico local

Las cuatro comprobaciones de integración en PostgreSQL y la prueba en navegador pasaron. Se cerró una entrega de marketplace de S/ 40 en productos y S/ 9 de envío. El comercio recibió una asignación de S/ 38,40, el operador S/ 8 y la plataforma S/ 2,60, que comprenden S/ 1,60 de comisión y S/ 1 de despacho. El archivo original conserva la rendición de S/ 48, el ajuste de +S/ 1 y su motivo. Un dueño de otra sede recibió HTTP 404 al solicitar la misma constancia. Todos los importes corresponden al ensayo. [Evidencia descargada](../../.ayp-local/evidencia-003/003-constancia.json) · [Captura del cierre](../../.ayp-local/evidencia-003/003-corte-cerrado.png)
