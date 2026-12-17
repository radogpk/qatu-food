# Plan de 035 · Endurecimiento para producción

1. **Esquema `db/migrations/038-endurecimiento.sql`**: `wallet_allocations`, `wallet_promo_debts`, tabla `UNLOGGED rate_limits`, cola `jobs`, `client_errors`, `backup_runs`, columna e índice `orders.buyer_phone_norm`, e índices de consultas frecuentes.
2. **Parte A (A1–A5)**:
   - `src/soporte/saldo.ts`, `src/soporte/cancelaciones.ts`, `src/gestion/turno.ts`, `src/marketing/referidos.ts`: lotes FIFO en `wallet_allocations`, reversos por lote con mínimo 7 días si venció, y deuda promocional en `wallet_promo_debts`.
   - `src/marketing/promociones.ts` + hooks en cancelación/devolución: `liberarGastoPresupuesto` idempotente y recálculo de alerta 80 % / corte 100 %.
   - `src/lib/limite.ts`: `QATU_PROXIES_CONFIABLES` (0 por defecto) + almacén compartido PostgreSQL (`rate_limits`) con fallback en memoria.
   - `src/lib/dispositivo.ts` + `src/compra-servidor/compras.ts` + `movil/`: cookie `qf_dev` firmada con HMAC.
3. **Cola, líder, registro y rutas de sistema**:
   - `src/cola/cola.ts`: encolar, tomar (`FOR UPDATE SKIP LOCKED`), reintentar (máx. 5), listar fallidos y reintentar desde Admin; líder en `src/avisos/ciclo.ts` con `pg_try_advisory_lock`.
   - `src/lib/registro.ts` + `src/lib/metricas.ts`: JSON estructurado con enmascaramiento de teléfonos/nombres/direcciones/tokens, `X-Request-Id` y `/api/v1/metricas`.
   - `src/app/api/v1/salud/{route.ts,lista/route.ts}`, `src/app/api/v1/metricas/route.ts`, `src/app/api/v1/errores/route.ts`, `src/app/error.tsx`.
4. **Seguridad, BD, respaldos, Docker y Admin**:
   - `next.config.ts`, `src/proxy.ts` / cookies `Secure`, `src/lib/db.ts` (`SIGTERM`, timeouts, pool).
   - `scripts/respaldo-programado.mjs`, `Dockerfile`, `.dockerignore`, `docker-compose.ensayo.yml`, `sdd/operacion/manual-de-operacion.md`.
   - `src/app/admin/sistema.tsx` integrado en `/admin`.
5. **Verificación**: `typecheck`, `pnpm test` (`saldo-lotes`, `cola`, `limites`, e2e `sistema`), `test:carga` (50 compradores + 2 instancias), respaldos, `comprobar-publicacion`, `pnpm audit --prod`, `axe-core` 360/412, capturas `035-*.png`, Flutter y cierre SDD.
