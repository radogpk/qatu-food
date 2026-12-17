# Resultado 038 · Cierre de la 037 y ensayo reproducible

## 1. Resumen

**Fase NO cerrada.** Se implementaron completas la Parte A (A1–A5) y la Parte B (`scripts/ensayo-docker.mjs`, `tests/despliegue/humo.test.mjs`, `Caddyfile.*`, `sdd/operacion/despliegue-vps.md`), y pasaron `pnpm run typecheck`, `test:integracion` (**176/176**), `pnpm run build`, `node scripts/ensayo-docker.mjs` (`ok: true`, con `docker compose down -v` ejecutado), `pnpm run test:carga` local (**50/50**), respaldos locales, `flutter analyze --no-pub` y `flutter test --no-pub` (**31/31**). Sin embargo, en la corrida final de `pnpm test` falló **1** prueba antigua de navegador (`tests/e2e/repartidores.test.mjs`, fase 029, línea 94) porque da de alta a `rocio.e2e` sin completar documentos, capacitación ni `terminos-repartidores`, requisitos que `src/despacho/asignacion.ts` y `040-correcciones-piloto.sql` exigen desde la fase 037 para recibir ofertas (y la instrucción de fase 038 prohíbe modificar pruebas antiguas distintas de `036 AC-06/07` y `034 A1`).

## 2. Tareas

| Tarea | Estado | Evidencia principal |
| --- | --- | --- |
| T001 · Parte A1 (pruebas 036 AC-06/07, 034 A1 y barrido de fechas) | Cerrada | `tests/integration/piloto.test.mjs`, `tests/integration/tiempos.test.mjs` |
| T002 · Parte A2–A4 (`crear-admin.mjs`, `totp.ts`, `--base-remota`, `piloto-038.test.mjs`) | Cerrada | `scripts/crear-admin.mjs`, `scripts/db.mjs`, `src/gestion/totp.ts`, `tests/integration/piloto-038.test.mjs` |
| T003 · Parte A5 (`pnpm audit --prod` y pruebas `ACEPTAR_TERMINOS` en Flutter) | Cerrada | `movil/test/compra_test.dart`, `movil/lib/{compra,main,vistas_local}.dart` |
| T004 · Parte B y cierre final (`ensayo-docker.mjs`, `humo.test.mjs`, `pnpm test` completo) | Abierta (1 fallo E2E) | `.ayp-local/ensayo-docker/2026-12-16T18-31-30-201Z.json`, `tests/e2e/repartidores.test.mjs:94` |

## 3. Pruebas y verificaciones

- **`pnpm run typecheck`** (tras el último cambio de código): 0 errores.
- **`pnpm test`** (corrida final tras el último cambio de código, finalizada a las `2026-12-16T13:39:25-05:00` / `18:39:25Z`, más corrida de las 10 suites E2E posteriores a `repartidores.test.mjs` finalizada a las `18:42:45Z`):
  - `test:integracion`: **176 de 176** en verde (0 fallos, 0 omitidas, `79430 ms`).
  - `pnpm run build`: **en verde** (`next@16.5.1`).
  - `test:navegador`: **50 de 51** en verde (40/41 hasta `repartidores.test.mjs` + 10/10 en las suites posteriores). Único fallo: `tests/e2e/repartidores.test.mjs:94` (`Timeout 20000ms` esperando `Oferta de viaje`).
- **`node scripts/ensayo-docker.mjs`** (`.ayp-local/ensayo-docker/2026-12-16T18-31-30-201Z.json`, `ok: true`):
  - Arranque Docker + Caddy HTTPS: `ok: true` (`48105 ms`).
  - `preparar-produccion.mjs --base-remota --si`: `ok: true`, ciudad `huamanga`.
  - `crear-admin.mjs` (`admin.piloto`): `ok: true`, 10 códigos de recuperación.
  - `tests/despliegue/humo.test.mjs` (`QATU_ENSAYO_DOCKER=1`): **1 de 1** en verde (`4028 ms`) — cabeceras HSTS/CSP/`nosniff`, `/prueba-error` 404, `/api/v1/metricas` 401, puertos `3001`/`3002` cerrados, cookies `HttpOnly`+`Secure`, alta comercio 5 pasos + CSV, repartidor 5 docs + aprobación/capacitación 2FA + términos, `X-Forwarded-For` falsificado -> `429`, compra efectivo + cancelación + soporte.
  - `cargaCaddy` (50 compradores concurrentes vía `https://localhost`): `9` exitosas únicas, `41` limitadas por IP compartida entre `app1` y `app2` (rate limit compartido detrás de Caddy), `duracionTotalMs: 12533`, `p50PasoMs: 571`, `p95PasoMs: 10362`, `p99PasoMs: 11215`.
  - `resistencia`: caída de `app1` durante 50 compras (`3` exitosas, `referenciasUnicas: 3`, `deltaOrders: 3`, 0 perdidos ni duplicados); reinicio de `postgres` (`recuperado: true`, `1634 ms`); parada `SIGTERM` de `app2` (`3392 ms`).
  - `respaldo` en contenedor: `dumpBytes: 311795`, conteos idénticos tras restaurar (`orders: 14`, `merchants: 2`, `products: 3`, `delivery_riders: 1`, `platform_admins: 1`, `admin_audit: 8`).
  - `docker compose down -v` ejecutado al cierre (`docker compose -f docker-compose.ensayo.yml ps` vacío).
- **`pnpm run test:carga` (local) vs Caddy:**
  - Local (`18:43:08Z`): `compradores50Simultaneos`: **50/50** referencias únicas, `0` errores 5xx, `p95PorPasoMs: 303.42 ms`, `duracionTotalMs: 1250.27 ms` (comparación con 037: `297,05 ms` — equivalente dentro de la variabilidad local). `dosInstanciasCompartidas`: intento 11 -> `429`.
  - Explicación de diferencia con Caddy (`p95PasoMs: 10362 ms` vs `303.42 ms` local): en Docker/WSL2 se suma terminación TLS en Caddy, doble salto de red de contenedores, menor concurrencia efectiva por virtualización WSL2 y saturación del presupuesto de rate limit compartido por IP tras `humo.test.mjs` (`41` rechazos `429` rápidos + cola de peticiones simultáneas en Postgres).
- **Respaldos locales:**
  - `ensayar-respaldo.mjs`: `dumpBytes: 305757`, `copiaMs: 2563`, `recuperarYVerificarMs: 3257` (en verde).
  - `respaldo-programado.mjs --solo-una-vez`: `404288` bytes, SHA-256 `114d364bf1918c089925d4aa66b76f8eb3cb46316fea9b6ec95ed6be64934526` (en verde).
- **`comprobar-publicacion.mjs`:**
  - `.env.example`: `No lista: 16 bloqueo(s)`.
  - `.env.ensayo-produccion`: `No lista: 5 bloqueo(s)` (`DATABASE_URL` sin TLS, 3 proveedores simulados, falta `QATU_URL_PUBLICA`).
- **`pnpm audit --prod`:** 1 vulnerabilidad moderada: `semver` (`>=7.0.0 <7.8.6`, parche `>=7.8.6`, ReDoS `GHSA-rfgr-cjwv-66j6`, ruta `.>sharp>semver`). No está expuesta a entrada de usuario no confiable en tiempo de ejecución; no se modificaron dependencias.
- **Flutter (`movil/`):** `flutter analyze --no-pub` sin hallazgos; `flutter test --no-pub` **31/31** en verde (incluye pruebas de `ACEPTAR_TERMINOS` en compra y portal repartidor).

## 4. Archivos principales

- `scripts/ensayo-docker.mjs`, `tests/despliegue/humo.test.mjs`, `Caddyfile.ensayo-https`, `Caddyfile.produccion`, `Dockerfile`, `sdd/operacion/despliegue-vps.md`
- `scripts/crear-admin.mjs`, `scripts/preparar-produccion.mjs`, `scripts/db.mjs`, `scripts/comprobar-publicacion.mjs`
- `src/gestion/totp.ts`, `src/piloto/alta-comercio.ts`
- `tests/integration/piloto.test.mjs`, `tests/integration/tiempos.test.mjs`, `tests/integration/piloto-038.test.mjs`, `package.json`
- `movil/lib/{compra,main,vistas_local}.dart`, `movil/test/compra_test.dart`

## 5. Desviaciones del plan

- Ninguna en la implementación; la única prueba que no pudo cerrarse en verde es `tests/e2e/repartidores.test.mjs` (fase 029), dejada intacta para respetar la regla de no alterar pruebas antiguas distintas de `036 AC-06/07` y `034 A1`.

## 6. Problemas abiertos

1. **`tests/e2e/repartidores.test.mjs` (fase 029):** falla en la línea 94 porque da de alta a `rocio.e2e` sin subir los 5 documentos, aprobarlos desde Admin, completar capacitación ni aceptar `terminos-repartidores`, requisitos obligatorios desde la fase 037 (`src/despacho/asignacion.ts:88` y `db/migrations/040-correcciones-piloto.sql`). Requiere autorización del fundador para actualizar esa prueba E2E antigua y volver a correr `pnpm test` completo.

## 7. Decisiones tomadas

- Se mantuvo sin cambios `src/despacho/asignacion.ts` (no relajar requisitos legales/documentales de repartidores) y se mantuvo sin cambios `tests/e2e/repartidores.test.mjs`, reportando honestamente la fase como **NO cerrada** hasta autorizar la actualización de dicha prueba.
- Se corrigió `src/piloto/alta-comercio.ts` para guardar `null` en `products.description` cuando la descripción importada tiene menos de 3 caracteres (`products_description_check`).

## 8. Datos descargados

- Ninguno nuevo en el equipo: solo reinstalación de dependencias del `pnpm-lock.yaml` existente dentro de la imagen Docker durante `docker compose build`.
