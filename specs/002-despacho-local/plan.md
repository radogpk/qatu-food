# Implementación del despacho

La [migración 005](../../db/migrations/005-despacho.sql) añade convenios por sede, reglas por zona y franja, sesión propia del aliado, viajes, eventos, intentos y una vista de entregas conciliables. La [importación local](../../scripts/db.mjs) habilita al operador ficticio para las dos fichas de demostración reconocidas. Otras sedes solo ofrecen delivery cuando tienen un convenio y reglas vigentes en el sistema.

## De la cotización al pedido

### Incorporar una sede y otro aliado en local

Para repetir el servicio en un corredor nuevo, publicar primero su sede mediante la [ficha de alta](../../plantillas/Ficha_de_alta_de_comercio.md). Copiar la [ficha de cobertura](../../db/seed/cobertura-ejemplo.json) y sustituir las claves de comercio y sede. El ejemplo identifica una sede ficticia C1 del comercio C y un segundo operador. Elegir su usuario, asignar una contraseña individual en la variable indicada por `passwordEnv` dentro de `.env.local` y conservar ese archivo en el equipo. La primera alta exige una clave de al menos 12 caracteres. El proceso guarda su huella y conserva la cuenta al repetir la carga.

Por cada zona y franja, indicar inicio y corte en hora de Lima, cupo diario compartido entre sus sedes, tarifa al comprador e importe del aliado en céntimos. En el ejemplo, el envío cuesta S/ 7,50 y corresponden S/ 6,50 al aliado. Cada sede se vincula expresamente a un operador. Si ya está asignada a otro, la herramienta rechaza la ficha completa.

```powershell
node --env-file=.env.local scripts/cobertura.mjs aplicar db/seed/cobertura-ejemplo.json
node --env-file=.env.local scripts/cobertura.mjs pausar db/seed/cobertura-ejemplo.json
```

Ejecutar `aplicar` al incorporar la sede y cuando cambien tarifas o cupos. `pausar` pone en cero el cupo de las franjas mencionadas para todas las sedes del aliado, manteniendo su sesión y los viajes confirmados. Para reabrir, aplicar de nuevo la ficha con su cupo acordado. Las franjas omitidas conservan su configuración. El pedido confirmado retiene la tarifa y el importe del aliado vigentes al comprar. [Herramienta de cobertura](../../scripts/cobertura.mjs) · [Prueba con dos corredores](../../tests/integration/cobertura.test.mjs)

### Operar un pedido

1. Consultar `GET /api/v1/despacho/opciones?sede=A1`. Las opciones disponibles corresponden a hoy y los dos días siguientes según la hora de Lima. La capacidad se comparte por aliado, zona, fecha y franja. La demo usa Centro, con S/ 9 por almuerzo y S/ 11 por noche.
2. Enviar `entrega` con `zona`, `franja`, `fecha` y `direccion` al revisar el carrito. Para recojo, omitir este campo. Mostrar el total y conservar la revisión emitida por el servidor. Cambiar el domicilio o la franja exige volver a revisar.
3. Confirmar con el mismo protocolo de idempotencia de recojo. La transacción comprueba disponibilidad del producto, convenio, tarifa, vigencia y cupo. Al confirmar crea una orden y un viaje con la misma referencia. Si hay un conflicto, ofrecer otra franja o recojo. [Cotización](../../src/despacho/cotizacion.ts) · [Confirmación](../../src/compra-servidor/compras.ts)

## Turno del comercio y del aliado

La [migración de horarios](../../db/migrations/009-inicio-franja.sql) guarda la hora de apertura acordada junto al viaje. El aliado puede aceptar una reserva futura. El servidor autoriza el retiro desde la fecha y hora guardadas, según el reloj de PostgreSQL y la zona `America/Lima`, cuando el comercio marcó listo el pedido. El fin de la franja es el límite para admitir pedidos nuevos. Los pedidos aceptados que se atrasan pueden terminar su recorrido. La fecha efectiva de entrega determina a qué día se imputa la rendición.

En las dos sedes ficticias, Almuerzo empieza a las 11:00 y cierra la recepción a las 14:00. Noche empieza a las 18:00 y cierra a las 21:00. Para realizar toda la prueba en el momento, elegir **Ensayo local** y la fecha de hoy. Esta franja de demostración abre a las 00:00, recibe pedidos hasta las 24:00 y cobra S/ 9 de envío. Las demás sedes usan los horarios de su convenio.

El encargado confirma, cocina prepara y el comercio marca listo en la bandeja ordinaria. El aliado se autentica en `POST /api/v1/operador/sesion` con su cuenta de demostración `operador.local` y clave `AliadoLocal-002!`. Consulta sus viajes por `GET /api/v1/operador/viajes` y comunica cambios a `POST /api/v1/operador/viajes/{referencia}` con `estado`, `intento` y, cuando corresponde, `motivo`. Una cookie propia, revocable y con vigencia de ocho horas limita el acceso al portal. El domicilio y contacto solo se muestran al aliado en las fases de aceptación y retiro. [Operaciones de turno](../../src/despacho/operador.ts)

El estado `entregado` refleja que el motorizado efectuó la contraentrega. Los productos, cargo de envío, importe del aliado y comisión histórica se ofrecen por referencia en `entregas_para_liquidar`. El pago efectivamente rendido se contrasta por separado en la liquidación. El recorrido de la entrega 002 utiliza los comercios de la demo. El [laboratorio de simulación independiente](../../sdd/investigacion/ensayo-tecnico-reparto.md) mantiene sus propios viajes de práctica.
