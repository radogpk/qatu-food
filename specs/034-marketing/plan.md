# Plan de 034 · Marketing administrable

1. **Parte A (A1–A3)**: Alinear franjas programadas a múltiplos de 15 minutos y tope `cierre - 15 min` en `src/tiempos/calculos.ts` y `compras.ts`; usar `calcularRuta` de `src/mapa/rutas.ts` en ETA, franjas y liberación; recalcular ETA al liberar en `src/tiempos/saturacion.ts` con aviso al comprador si supera +15 min.
2. **Esquema `db/migrations/037-marketing.sql`**: Tablas `marketing_banners`, `marketing_collections`, `marketing_collection_items`, `marketing_promotions`, `marketing_budgets`, `marketing_budget_ledger`, `marketing_settings`, `marketing_referral_codes`, `marketing_referrals`, `marketing_stamp_programs`, `marketing_stamp_cards`, `marketing_consents`, `marketing_news`, `marketing_metrics_daily`; columnas de descuento/promo/referido/sello en `orders`; `wallet_type` y `expires_at` en `wallet_movements`.
3. **Motor servidor (`src/marketing/`)**:
   - `banners.ts`: CRUD Admin, procesado WebP 1200×600 sin EXIF vía `sharp`, selección vigente por fecha/vertical/zona y colecciones manuales/automáticas.
   - `promociones.ts`: CRUD Admin y local (con aislamiento estricto por sede), evaluación de promos en servidor, presupuesto mensual atómico con bloqueo asesor (`pg_advisory_xact_lock`), integración con `compras.ts`, `cotizacion.ts` y `liquidaciones/periodo.ts`.
   - `referidos.ts`: códigos, validación antifraude, reserva concurrente única por invitado, abono promocional al entregar y reverso al devolver/cancelar.
   - `fidelizacion.ts`: tarjetas de sellos por local, canje automático en el pedido N+1 y reinicio.
   - `novedades.ts` y `medicion.ts`: consentimiento Ley 29733, envío simulado con tope diario y horario 09:00–21:00, y métricas diarias sin PII.
   - `src/soporte/saldo.ts`: soporte a `wallet_type='promo'` con vencimiento a 60 días y prioridad de gasto sobre `soporte`.
4. **APIs, Web, `/demo` y Flutter**: Rutas `/api/v1/marketing/*`, `/api/v1/admin/marketing/*`, `/api/v1/gestion/marketing/*`, `/api/v1/cuenta/marketing/*`; carrusel accesible y colecciones en portada, insignias y desglose en carta/carrito, Invita y gana / sellos / Novedades / saldo promocional en `/cuenta`, pestañas en `/gestion` y `/admin`, recorrido en `/demo`, y soporte completo en `movil/`.
5. **Verificación**: `typecheck`, `pnpm test` (`marketing.test.mjs` integración + E2E), `test:carga` (presupuesto concurrente 30→10 y referidos concurrentes 10→1), respaldo, `comprobar-publicacion`, axe-core 360/412, capturas 412×915, `flutter analyze` y `flutter test`, y cierre SDD.
