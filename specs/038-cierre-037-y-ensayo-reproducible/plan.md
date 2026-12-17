# Plan 038 · Cierre de la 037 y ensayo reproducible

1. **Parte A (A1–A5):**
   - A1: actualizar `tests/integration/piloto.test.mjs` (`036 AC-06/07`) y `tests/integration/tiempos.test.mjs` (`034 A1`), más búsqueda de fechas fijas caducables en `tests/`.
   - A2: refactorizar `scripts/crear-admin.mjs` (sin `--password`, `QATU_ADMIN_PASSWORD_FILE`, QR ASCII propio, restricción `--confirmar-auto`, uso de `totp.ts` y `repartidores-docs.ts`).
   - A3: endurecer `confirmarConfiguracionTotp` en `src/gestion/totp.ts` (`409 2FA_YA_ACTIVO` + `last_step`).
   - A4: añadir `conectarScript()` con `--base-remota` + `NODE_ENV=production` en `scripts/preparar-produccion.mjs` y `scripts/crear-admin.mjs` (y `scripts/comprobar-publicacion.mjs` bloqueando `QATU_ENSAYO_LOCAL`).
   - A5: inspeccionar `pnpm audit --prod` y añadir pruebas en `movil/test/` para `ACEPTAR_TERMINOS`.
2. **Parte B (Ensayo reproducible):**
   - Ampliar `tests/despliegue/humo.test.mjs` (comercio 5 pasos + CSV, repartidor docs + Admin 2FA, compra + soporte + cancelación, cabeceras/cookies, `X-Forwarded-For`, puertos cerrados, `/prueba-error` 404, `/api/v1/metricas` 401).
   - Crear `scripts/ensayo-docker.mjs` (levantar compose, `preparar-produccion.mjs --base-remota`, `crear-admin.mjs`, `humo.test.mjs`, `test:carga` contra Caddy, resistencia 50 compras con `stop app1`, `restart postgres`, `stop app2`, respaldo/restauración con conteos de tablas, `down -v` en `finally` y JSON en `.ayp-local/ensayo-docker/`).
   - Actualizar `sdd/operacion/despliegue-vps.md` con `--conservar`.
3. **Verificación final:** `pnpm run typecheck`, `ensayo-docker.mjs`, `test:carga`, respaldos, `comprobar-publicacion.mjs`, `flutter analyze/test`, y `pnpm test` completo en verde después del último cambio de código.
