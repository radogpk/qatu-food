# Plan técnico de proveedores simulados

- `db/migrations/026-proveedores.sql`: `invoices` (serie, correlativo, tipo, pago, estado `pendiente|aceptado`, código y huella simulados, comprobante de referencia), `invoice_series` para el correlativo sin huecos, `payment_intents` (estado `creada|aprobada|rechazada|conflicto|vencida`), medio `pasarela` en `statement_payments`, `push_devices` y `push_simulado`, con un disparador sobre `orders` que encola un mensaje por dispositivo cuando cambia el estado o el pago.
- `src/proveedores/proveedores.ts`: elección por variable de entorno y `PROVEEDOR_NO_CONFIGURADO`. Proveedores simulados de comprobantes y de pagos (firma HMAC).
- `src/proveedores/comprobantes.ts`: crea el comprobante pendiente dentro de la transacción del pago o de la anulación y lo envía al proveedor después de confirmar; reintento desde administración.
- `src/proveedores/pasarela.ts`: intención de pago del dueño, página de la pasarela simulada, aviso firmado e idempotente que registra el pago.
- `src/planes/mensualidad.ts`: registrar y anular pagos crean sus comprobantes; los estados informan el comprobante de cada pago.
- API: `POST /api/v1/gestion/plan/pago-en-linea`, `GET/POST /api/v1/pasarela-simulada/<id>`, `POST /api/v1/pagos/notificacion`, `POST /api/v1/seguimiento/<token>/push`; en administración, `POST comprobantes/<id>/reintento` e `intenciones`.
- Web: «Plan» con «Pagar en línea» y comprobantes; `/pasarela-simulada/<id>`; en `/admin`, comprobantes en «Mensualidades», intenciones en conflicto y «Push simulados».
- App: `movil/lib/compra.dart` registra un identificador de dispositivo simulado al abrir el seguimiento.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
