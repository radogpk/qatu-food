# Plan técnico de horarios de atención y pausa temporal por sede

La migración `db/migrations/014-horarios-y-pausa.sql` añade a `branches` las columnas `schedule jsonb`, `orders_paused boolean NOT NULL DEFAULT false`, `delivery_paused boolean NOT NULL DEFAULT false` y `pause_reason text NOT NULL DEFAULT ''`, inicializando los días `0..6` abiertos (`00:00`–`23:59`) para preservar compatibilidad.

En `src/lib/horarios.ts` se centralizan el esquema semanal en hora `America/Lima`, la validación de horarios y motivos, y la evaluación determinista (`estadoAtencionSede`) reutilizable entre servidor y cliente. `src/gestion/carta.ts` y `/api/v1/gestion/atencion` permiten consultar el estado de atención al personal autorizado (`dueno` y `encargado`), actualizar la pausa en turno a ambos roles y reservar la edición de horarios semanales para `dueno`.

En `src/compra-servidor/compras.ts`, `openCart`, `reviewCart` y `confirmOrder` validan el estado de atención vigente tras resolver reintentos idempotentes, devolviendo `409 SEDE_PAUSADA`, `409 SEDE_CERRADA` o `409 DELIVERY_PAUSADO`. En `src/app/gestion/panel.tsx`, `src/compra/carta.tsx`, `src/compra/entrega.tsx` y `movil/lib/compra.dart` se refleja el estado en vivo sin bloquear pedidos confirmados ni el recojo cuando solo está pausado el delivery. [Especificación](spec.md) · [Escenarios](aceptacion.md)
