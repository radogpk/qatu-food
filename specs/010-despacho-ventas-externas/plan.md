# Plan técnico de despacho de ventas externas

La migración `db/migrations/015-despacho-externo.sql` agrega `external_summary text NOT NULL DEFAULT ''` a `orders` y `external_attempt text` (único por `(branch_id, external_attempt)`), evitando insertar filas ficticias en `order_items`.

En `src/despacho/externo.ts` se implementa `despacharVentaExterna`, reutilizando `cotizarEntrega`, `reservarEntrega`, `estadoAtencionSede` y `calcularVuelto`, validando los medios de pago habilitados en la sede, generando el `trackingToken` privado e insertando el pedido con `origin = 'directo'` (`rate_bps = 0`) y su viaje en `delivery_trips`. `src/gestion/turno.ts` y `src/compra-servidor/compras.ts` (`trackOrder`) proyectan `external_summary` como ítem único cuando `order_items` está vacío.

Complementariamente se incorporan el límite básico de peticiones en memoria (`src/lib/limite.ts`), encabezados de caché en fotos públicas de carta, el modo LAN (`-RedLocal` + código QR local) en `scripts/servicio-local.ps1` + `scripts/acceso-telefono.mjs` para abrir la app desde teléfonos sin instalar nada, y el ensayo de carga local `scripts/ensayar-carga.mjs`. [Especificación](spec.md) · [Escenarios](aceptacion.md)
