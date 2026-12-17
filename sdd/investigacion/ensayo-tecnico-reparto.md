# Ensayo local de despacho y contraentrega

**Alcance.** Ensayar una solicitud de reparto desde dos comercios y dos canales, operar un turno con cupo limitado y explicar un cierre por referencia. Usar únicamente datos ficticios. Los valores de zona, horario, comisión y servicio son supuestos del laboratorio. El acuerdo con el operador y el piloto de campo siguen pendientes. [Preparación con el futuro aliado](preparacion-del-delivery.md) · [Plan de reparto](../../08_Plan_SDD_Delivery.md)

## Cómo repetirlo

Con el [entorno local](../desarrollo-local.md) preparado, abrir PowerShell en la raíz e iniciar la demo.

```powershell
pwsh -NoProfile -File ./scripts/servicio-local.ps1
```

Abrir `http://127.0.0.1:3000/ensayo/delivery`. Elegir Pollería Prueba, el combo familiar, canal directo, Centro y Almuerzo. Guardar la cotización y solicitar el viaje ficticio. La solicitud devuelve una referencia de envío y otra del pedido simulado. Para el turno, iniciar sesión en `/gestion` y regresar al ensayo. El encargado puede despachar los viajes de su sede. El dueño también puede registrar contraentregas y ajustes. La cuenta de cocina carece de acceso al turno de reparto.

## Comportamientos que se evalúan

| Decisión | Resultado observable |
| --- | --- |
| Mostrar una cotización | La carta vigente identifica el producto, su sede y su precio. La tarifa depende de la zona y franja. La cotización dura diez minutos y muestra productos, envío y total. El enlace de compra simulado conserva el canal elegido. |
| Simular el despacho | Ambas sedes comparten el cupo de cada zona, fecha y franja. En Centro hay dos aceptaciones en Almuerzo y una en Noche. La cotización muestra disponibilidad en ese momento. La aceptación del operador consume el cupo en una transacción. Si otro viaje tomó el último cupo, se registra rechazo con el motivo correspondiente. |
| Reenviar por pérdida de respuesta | Una misma clave y los mismos datos conservan la cotización, el pedido simulado o la acción de turno. Reutilizar la clave con datos distintos devuelve un conflicto. |
| Cerrar la entrega o una incidencia | Un viaje aceptado puede pasar a retirado y después a entregado. Una incidencia requiere motivo. Antes del retiro libera el cupo. Después del retiro deja registrada la incidencia y se conserva el consumo de capacidad. La política comercial de retorno y compensación requiere acuerdo con el futuro socio. |
| Conciliar contraentrega | Al completar la entrega, el dueño registra el importe rendido por referencia. Conserva ese dato original. Si hay una diferencia, un único ajuste firmado con motivo debe explicarla en su totalidad. Se guardan actor, hora y eventos. |

Para el combo de S/ 40.00 en Centro y Almuerzo, el comprador ficticio debe S/ 49.00. En canal directo, S/ 40.00 son del comercio, S/ 8.00 corresponden al servicio del operador y S/ 1.00 al despacho de la plataforma. Si la rendición observada es S/ 48.00, queda S/ 1.00 por explicar. En el ensayo, registrar un ajuste de **+S/ 1.00** con su motivo cuadra la referencia. Si la venta proviene del marketplace y el plan vigente es 4%, los S/ 40.00 contienen S/ 38.40 del comercio y S/ 1.60 de comisión. El pago supuesto al operador conserva los mismos S/ 8.00.

Los datos de este flujo residen en seis tablas de PostgreSQL con prefijo `ensayo_`. El laboratorio lee el catálogo y reutiliza las sesiones del panel. Genera sus propias referencias y eventos. Las operaciones de prueba no incorporan pedidos ni importes a la bandeja o a las cuentas reales del flujo de recojo. El comprador ve el total cotizado y su referencia. El turno interno y el desglose económico exigen los permisos de la sede.

## Evidencias técnicas

El ensayo automatizado crea una base temporal, aplica migraciones y carga los dos comercios ficticios. Al finalizar retira su propia base. Para repetirlo:

```powershell
node --env-file=.env.local --test tests/integration/ensayo-delivery.test.mjs
```

En la ejecución local pasaron **5 de 5** pruebas de reparto. D01 verificó la cotización, vigencia, producto de otra sede, cobertura y agotado. D02 simuló dos sedes compitiendo por el último cupo y un aviso duplicado. D03 probó permisos, una entrega con diferencia, corrección y reintento del ajuste. D04 comprobó la comisión del marketplace y un cierre exacto, y verificó que las tablas de negocio seguían vacías. D05 recorrió rechazo con motivo e incidencia antes y después del retiro. En la misma ejecución pasaron **6 de 6** pruebas transaccionales de recojo. [Pruebas de reparto](../../tests/integration/ensayo-delivery.test.mjs) · [Pruebas de recojo](../../tests/integration/recojo.test.mjs)

Para evaluar el socio harán falta tarifas y cupos confirmados, responsables de turno y cobro, una política de incidencias y evidencia de un cierre acordado. Esta prueba local queda como insumo para especificar ese trabajo. [Registro de evidencia de campo](registro-de-evidencia.md)
