# Resultado de la fase 039 · Cierre de la 038, carga real por Caddy y TLS verificable

**Fase cerrada.** `pnpm test` completo pasó en verde (**229 de 229**: 178 de integración + 51 E2E en 41 suites, 0 fallos) después del último cambio de código.

## 1. Resumen ejecutivo

- **A1 (Cierre de la 038):** `tests/e2e/repartidores.test.mjs` (029) conserva intactas todas sus aserciones y ahora verifica antes el bloqueo sin requisitos (sin oferta y con avisos pendientes en `/aliado`), sube los 5 documentos obligatorios en la interfaz de `/aliado`, aprueba documentos y capacitación vía Admin API con 2FA TOTP (RFC 6238), y acepta `terminos-repartidores` desde la UI de `/aliado` (`GET /api/v1/operador/documentos` y `POST /api/v1/operador/legales` en `src/app/api/v1/operador/[...ruta]/route.ts`, dado que la cookie `ayp_aliado` tiene `path: "/api/v1/operador"`). La tarea `T004` de la fase 038 queda cerrada.
- **A2 (Carga real por Caddy y resistencia 50/50):** Se crearon `Caddyfile.carga` (`trusted_proxies static private_ranges`) y `docker-compose.carga.yml` (`QATU_PROXIES_CONFIABLES=2`), dejando intactos `Caddyfile.produccion` y `Caddyfile.ensayo-https` (verificado en `tests/integration/publicacion.test.mjs` y `scripts/comprobar-publicacion.mjs`). Durante el ensayo de resistencia se corrigió un interbloqueo real en `src/compra-servidor/compras.ts` (`evaluarSaturacionSede` ejecutándose dentro de la transacción de `orders`; se movió tras el `COMMIT`). Por Caddy se completaron **50/50** compras simultáneas (`p95PorPasoMs: 588.04 ms` ≤ 1000 ms) y **50/50** en caída de `app1` (`0` errores, `referenciasUnicas: 50`, `deltaOrders: 50`, `3` con reintento idempotente). Al restaurar la configuración normal (`QATU_PROXIES_CONFIABLES=1`), la ráfaga con `X-Forwarded-For` falsificado devolvió `429`.
- **A3 (TLS verificable y `--conservar`):** Se eliminó `NODE_TLS_REJECT_UNAUTHORIZED=0` de `scripts/ensayo-docker.mjs`. Para `localhost`, el script extrae `root.crt` de Caddy y usa `NODE_EXTRA_CA_CERTS` y `https.Agent({ ca })`; fuera de `localhost`, rechaza arrancar con `NODE_TLS_REJECT_UNAUTHORIZED=0` (cubierto por prueba). `--conservar` activa `QATU_HUMO_SOLO_LECTURA=1` en `tests/despliegue/humo.test.mjs` sin crear datos de ensayo. `docker compose down -v` ejecutado al final.

## 2. Verificación ejecutada y números exactos

- `pnpm run typecheck`: **0 errores**.
- `pnpm test` (corrido después del último cambio de código, código de salida `0`):
  - `pnpm run test:integracion`: **178/178** en verde (`0` fallos).
  - `pnpm run build`: compilación limpia en verde.
  - `pnpm run test:navegador`: **51/51** en verde en 41 archivos E2E (`0` fallos; incluye `tests/e2e/repartidores.test.mjs` en verde en `28584.62 ms`).
- `node scripts/ensayo-docker.mjs` (informe `.ayp-local/ensayo-docker/2026-12-16T19-46-22-865Z.json`, `ok: true`):
  - `arranque.tlsConCaPropia`: `true` (sin `NODE_TLS_REJECT_UNAUTHORIZED=0`).
  - `humo.ok`: `true` (`QATU_ENSAYO_DOCKER=1`).
  - `cargaCaddy` (`.ayp-local/evidencia-010/carga-caddy.json`): `compradores50Simultaneos`: **50/50** referencias únicas, `0` errores 5xx, `p95PorPasoMs: 588.04 ms` (`duracionTotalMs: 1873.39 ms`); `dosInstanciasCompartidas.ultimoStatusInstanciaB: 429`.
  - Comparación con `pnpm run test:carga` local: local `p95PorPasoMs: 350.93 ms` (`duracionTotalMs: 1573.82 ms`, 50/50 únicas, `0` 5xx, `ultimoStatusInstanciaB: 429`) vs Caddy `588.04 ms` (+237.11 ms por TLS + proxy + 2 instancias en contenedor, dentro del límite ≤ 1000 ms).
  - `resistencia.caidaApp1` (deteniendo `app1` a mitad de 50 compras simultáneas con IPs distintas y 1 reintento idempotente): `exitosas: 50`, `errores: 0`, `referenciasUnicas: 50`, `deltaOrders: 50`, `desgloseEstados: {"200": 50}`, `comprasConReintento: 3`, `duracionMs: 10583`.
  - `verificacionXffNormal`: `ok: true`, `status: 429` (ráfaga con `X-Forwarded-For` falsificado bloqueada tras volver a `docker-compose.ensayo.yml`).
  - `reinicioPostgres`: `recuperado: true`, `duracionMs: 2911`.
  - `paradaApp2`: `sigtermMs: 518`.
  - `respaldo` (en contenedor): `dumpBytes: 362839`, conteos idénticos antes y después (`orders: 132, merchants: 4, products: 7, delivery_riders: 6, platform_admins: 2, admin_audit: 8`).
  - `docker compose down -v`: ejecutado al cierre (`docker compose -f docker-compose.ensayo.yml ps` vacío).
- Respaldos locales:
  - `node --env-file=.env.local scripts/ensayar-respaldo.mjs`: `dumpBytes: 305746`, `copiaMs: 2433`, `recuperarYVerificarMs: 3760`.
  - `node --env-file=.env.local scripts/respaldo-programado.mjs --solo-una-vez`: `bytes: 404374`, `sha256: c62f27fc074604a201445975e1f2baf926462c495cacfc98a5ef1f57d18f9ba2`.
- `node scripts/comprobar-publicacion.mjs`:
  - `--env .env.example`: `No lista: 16 bloqueo(s)`.
  - `--env .env.ensayo-produccion`: `No lista: 5 bloqueo(s)`.
- Flutter (`movil/`):
  - `flutter analyze --no-pub`: `No issues found! (ran in 3.3s)`.
  - `flutter test --no-pub --concurrency=1`: **31/31** en verde (`All tests passed!`, `00:21`).

## 3. Cambios realizados en el código

- `src/app/api/v1/operador/[...ruta]/route.ts`: añadido `legalVigente` en `GET /api/v1/operador/documentos` y handler `POST /api/v1/operador/legales` para que `/aliado` pueda aceptar `terminos-repartidores` usando su cookie con `path: "/api/v1/operador"`.
- `src/app/aliado/portal.tsx`: sección `requisitos-repartidor` con estado de documentos/capacitación/términos, carga de los 5 archivos obligatorios en UI y aceptación de `terminos-repartidores` vía `operacion("legales", "POST", ...)`.
- `tests/e2e/repartidores.test.mjs`: actualizado según A1 manteniendo todas las aserciones de 029.
- `Caddyfile.carga` y `docker-compose.carga.yml`: configuración aislada del ensayo de carga con `trusted_proxies static private_ranges` y `QATU_PROXIES_CONFIABLES=2`.
- `Caddyfile.ensayo-https`, `Caddyfile.produccion`, `docker-compose.ensayo.yml`, `src/lib/db.ts`: `health_interval 2s`, `HOSTNAME: "0.0.0.0"`, `QATU_DB_POOL_MAX: "30"` y `connectionTimeoutMillis: 8000`.
- `src/compra-servidor/compras.ts` y `src/tiempos/saturacion.ts`: `evaluarSaturacionSede` movida fuera de la transacción `COMMIT` de `orders` para evitar interbloqueos bajo alta concurrencia.
- `scripts/ensayar-carga.mjs`, `scripts/ensayo-docker.mjs`, `tests/despliegue/humo.test.mjs`: soporte `--base-url` e `--ip-por-comprador`, resistencia 50/50 con 1 reintento idempotente, verificación `X-Forwarded-For` en modo normal, TLS verificable con `root.crt`/`NODE_EXTRA_CA_CERTS` y `--conservar` de solo lectura.
- `scripts/comprobar-publicacion.mjs` y `tests/integration/publicacion.test.mjs`: bloqueo de `QATU_PROXIES_CONFIABLES > 1` sin `QATU_PROXIES_CONFIABLES_MOTIVO`, verificación de ausencia de `trusted_proxies` en Caddyfiles de producción/ensayo-https y prueba de rechazo TLS fuera de `localhost`.
- `sdd/operacion/despliegue-vps.md`: documentado `--conservar` como solo lectura y la regla de `QATU_PROXIES_CONFIABLES` / `trusted_proxies`.

## 4. Documentos SDD actualizados

- Expediente `specs/039-cierre-038-carga-real/{spec,plan,tasks,aceptacion}.md` (`T001`–`T004` cerradas).
- Cerrada `T004` de `specs/038-cierre-037-y-ensayo-reproducible/tasks.md`.
- `sdd/evaluacion/acta-039-cierre-038-carga-real.md`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.

## 5. Problemas abiertos

- Ningún problema técnico bloqueante en local. Quedan pendientes únicamente las decisiones del fundador en `sdd/operacion/decisiones-pendientes.md` (hosting Sudamérica, OTP, pasarela y OSE/PSE) y las pruebas en dispositivos físicos reales antes de autorizar el piloto.

## 6. Descargas / dependencias (§8)

- Sin descargas nuevas en el equipo. Dentro de la imagen Docker (`docker-compose.ensayo.yml` / `docker-compose.carga.yml`) se reinstalaron únicamente las dependencias del `pnpm-lock.yaml` existente (`pnpm install --frozen-lockfile`).
