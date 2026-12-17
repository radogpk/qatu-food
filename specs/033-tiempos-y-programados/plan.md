# Plan técnico · 033 Tiempos de preparación, pedidos programados y saturación

1. **Parte A (A1–A4):** Sesión verificada obligatoria para saldo Qatu en `compras.ts` y `carritos/revisar` + `pedidos`; `excedeLimite` en rutas de seguimiento/envíos; `QATU_PRUEBAS_URL` en `comprobar-publicacion.mjs`; normalización de teléfonos en `src/soporte/chat.ts`.
2. **Esquema (`db/migrations/036-tiempos-y-programados.sql`):** `products.prep_minutes`, columnas de capacidad/ocupado/pausa en `branches`, `carts.scheduled_for`, columnas de programación/ETA/retraso en `orders`, `branch_special_dates` y `branch_status_events`.
3. **Motor (`src/tiempos/`):** `calculos.ts` (preparación, rango ETA, fechas especiales, franjas de 15 min con bloqueo asesor) y `saturacion.ts` (ocupado, pausas con duración, saturación 100%/150%, 2 vencidos, liberación atómica en `ciclo.ts`, alertas +15 min, métricas de 7 días).
4. **APIs y UI Web/Móvil:** `/api/v1/comercios/[slug]/franjas`, `/api/v1/gestion/tiempos*`, `/api/v1/admin/tiempos*`; integración en `carta.tsx`, `portada.tsx`, `seguimiento.tsx`, `gestion/{panel,tiempos}.tsx`, `admin/{panel-admin,tiempos}.tsx`, `/demo` y `movil/`.
5. **Verificación:** `typecheck`, `pnpm test`, `test:carga` (20 checkouts concurrentes a una franja de capacidad 4 y liberación concurrente), `ensayar-respaldo.mjs`, `comprobar-publicacion.mjs`, `axe-core`, capturas 412×915 y Flutter.
