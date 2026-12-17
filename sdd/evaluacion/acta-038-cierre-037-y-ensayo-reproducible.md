# Acta 038 · Cierre de la 037 y ensayo reproducible Docker + Caddy

**Estado:** **Fase NO cerrada** (`pnpm test` completo registró 1 fallo en `tests/e2e/repartidores.test.mjs`; el resto de la Parte A y toda la Parte B pasaron).
**Fecha:** 16 de diciembre de 2026 (hora de Lima).

## Parte A (A1–A5)

- **A1:** `tests/integration/piloto.test.mjs` (`036 AC-06/07`) sube ahora los 5 documentos obligatorios y valida además `409 DOCUMENTOS_INCOMPLETOS` con juego parcial. `tests/integration/tiempos.test.mjs` (`034 A1`) calcula la fecha dinámica (`mananaLima`) sin depender de `2026-12-15`. El barrido de `2026-12-*` en `tests/` confirmó que el resto usa `QATU_RELOJ_PRUEBA` o cálculos relativos.
- **A2:** `scripts/crear-admin.mjs` rechaza `--password`, lee desde `QATU_ADMIN_PASSWORD_FILE` (eliminando el archivo tras leerlo) o stdin sin eco, restringe `--confirmar-auto` en producción a `QATU_ENSAYO_LOCAL=1` sin `https://` en `QATU_URL_PUBLICA`, muestra URI `otpauth://` y QR ASCII, reutiliza `src/gestion/totp.ts` y revierte con `ROLLBACK` ante código TOTP inválido.
- **A3:** `confirmarConfiguracionTotp` en `src/gestion/totp.ts` devuelve `409 2FA_YA_ACTIVO` si el 2FA ya está habilitado y valida `last_step` vía `verificarCodigoTotpConPaso`.
- **A4:** `scripts/db.mjs` (`resolverConexionScript`), `scripts/preparar-produccion.mjs` y `scripts/crear-admin.mjs` exigen `--base-remota` y `NODE_ENV=production` para bases no locales (sin excepción por host `postgres`) y muestran host/base pidiendo confirmación interactiva en TTY. `scripts/comprobar-publicacion.mjs` bloquea `QATU_ENSAYO_LOCAL=1`.
- **A5:** `pnpm audit --prod` reporta 1 aviso moderado en `semver` (`>=7.0.0 <7.8.6`, `GHSA-rfgr-cjwv-66j6`, ruta `.>sharp>semver`), no expuesto a entrada no confiable en tiempo de ejecución. `movil/test/compra_test.dart` incluye pruebas de `ACEPTAR_TERMINOS` en compra y portal repartidor (`flutter analyze --no-pub` limpio, `flutter test --no-pub` 31/31).

## Parte B (Ensayo reproducible Docker + Caddy)

- `scripts/ensayo-docker.mjs` ejecutado de principio a fin (`ok: true`, informe en `.ayp-local/ensayo-docker/2026-12-16T18-31-30-201Z.json`), con `preparar-produccion.mjs --base-remota --si`, `crear-admin.mjs`, `tests/despliegue/humo.test.mjs` (`QATU_ENSAYO_DOCKER=1`), carga de 50 compradores por Caddy (`9` exitosas únicas + `41` limitadas por IP compartida entre `app1` y `app2`), caída de `app1` (`3` exitosas, `referenciasUnicas=3`, `deltaOrders=3`, 0 perdidos/duplicados), reinicio de `postgres` (`1634 ms`), parada `SIGTERM` de `app2` (`3392 ms`), respaldo/restauración (`311795` bytes, conteos idénticos) y `docker compose down -v`.
- `sdd/operacion/despliegue-vps.md` actualizado para usar `node scripts/ensayo-docker.mjs --env .env.produccion --conservar`.

## Verificación y brecha abierta

- `pnpm run typecheck`: 0 errores.
- `pnpm test`: `test:integracion` **176/176** en verde; `pnpm run build` en verde; E2E **50/51** en verde (40/41 en la corrida principal + 10/10 en las suites posteriores a `repartidores.test.mjs`). Único fallo: `tests/e2e/repartidores.test.mjs:94` (fase 029), porque da de alta a `rocio.e2e` sin completar documentos, capacitación ni `terminos-repartidores`, requisitos exigidos por `src/despacho/asignacion.ts` y `040-correcciones-piloto.sql` desde la fase 037.
- `pnpm run test:carga` local: 50/50 compras simultáneas, 0 errores 5xx, `p95PorPasoMs: 303.42 ms`.
- Respaldos locales: `ensayar-respaldo.mjs` (`dumpBytes: 305757`) y `respaldo-programado.mjs --solo-una-vez` (`404288` bytes) en verde.
