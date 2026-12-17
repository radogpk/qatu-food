# Acta 039 · Cierre de la 038, carga real por Caddy y TLS verificable

**Estado:** **Fase cerrada** (`pnpm test` completo **229/229** en verde después del último cambio de código; `T004` de la 038 cerrada).
**Fecha:** 16 de diciembre de 2026 (hora de Lima).

## A1 · Cierre de la 038 (`tests/e2e/repartidores.test.mjs`)

- `tests/e2e/repartidores.test.mjs` (029) conserva todas sus aserciones originales y comprueba primero que, sin completar requisitos, `rocio.e2e` no recibe la oferta y el portal muestra los pendientes (`Faltan 5 documento(s)...`, `Capacitación pendiente`, `Términos pendientes`).
- Luego sube los 5 documentos obligatorios en `/aliado` (`src/app/aliado/portal.tsx`), aprueba documentos y capacitación vía API `/admin` autenticada con 2FA TOTP (RFC 6238), y acepta `terminos-repartidores` en la interfaz de `/aliado` (respaldado por `GET /api/v1/operador/documentos` y `POST /api/v1/operador/legales` en `src/app/api/v1/operador/[...ruta]/route.ts`, dado que la cookie `ayp_aliado` tiene `path: "/api/v1/operador"`).
- La revisión de `tests/integration/repartidores.test.mjs` y `tests/e2e/` confirmó que no quedan otras pruebas dependientes del estado por defecto antiguo.

## A2 · Carga real por Caddy, resistencia 50/50 y protección `X-Forwarded-For`

- Creados `Caddyfile.carga` (`servers { trusted_proxies static private_ranges }`, `health_interval 2s`) y `docker-compose.carga.yml` (`QATU_PROXIES_CONFIABLES=2`, montando `Caddyfile.carga` solo para el ensayo). `Caddyfile.produccion` y `Caddyfile.ensayo-https` no declaran `trusted_proxies`.
- `scripts/ensayar-carga.mjs` admite `--base-url` e `--ip-por-comprador` (IPs `198.18.x.y`), guardando evidencia en `.ayp-local/evidencia-010/carga-caddy.json`.
- `scripts/comprobar-publicacion.mjs` bloquea `QATU_PROXIES_CONFIABLES > 1` si falta `QATU_PROXIES_CONFIABLES_MOTIVO`.
- Durante las pruebas de resistencia concurrente se detectó y corrigió un interbloqueo real en `src/compra-servidor/compras.ts` (`evaluarSaturacionSede` ejecutándose dentro de la transacción de `orders` con `FOR KEY SHARE` sobre `branches`; se movió después del `COMMIT` con guardas en `src/tiempos/saturacion.ts`), además de ajustar `QATU_DB_POOL_MAX: "30"`, `HOSTNAME: "0.0.0.0"` en `docker-compose.ensayo.yml` y `connectionTimeoutMillis: 8000` en `src/lib/db.ts`.
- Resultados del ensayo Docker (`2026-12-16T19-46-22-865Z.json`, `ok: true`):
  - **Carga por Caddy (`--ip-por-comprador`):** 50/50 compras simultáneas con referencias únicas, 0 errores 5xx, `p95PorPasoMs: 588.04 ms` (≤ 1000 ms; local: `350.93 ms`), `dosInstanciasCompartidas.ultimoStatusInstanciaB: 429`.
  - **Resistencia al caer `app1`:** 50 compras simultáneas con `X-Forwarded-For` distinto y 1 reintento idempotente ante 502/503/red: **50/50 confirmadas (`200`)**, `errores: 0`, `referenciasUnicas: 50`, `deltaOrders: 50`, `comprasConReintento: 3`, `duracionMs: 10583`.
  - **Vuelta a configuración normal (`QATU_PROXIES_CONFIABLES=1`):** una ráfaga con `X-Forwarded-For` falsificado desde la misma IP devolvió `429`.
  - **Reinicio de `postgres`:** recuperado en `2911 ms`. **Parada `app2` (`SIGTERM`):** `518 ms`. **Respaldo/restauración en contenedor:** `dumpBytes: 362839`, conteos idénticos (`orders:132, merchants:4, products:7, delivery_riders:6, platform_admins:2, admin_audit:8`). `docker compose down -v` ejecutado al cierre.

## A3 · TLS verificable, `--conservar` de solo lectura y guía de despliegue

- Eliminado `NODE_TLS_REJECT_UNAUTHORIZED=0` de `scripts/ensayo-docker.mjs`. Para `localhost`, copia `/data/caddy/pki/authorities/local/root.crt` del contenedor Caddy y usa `NODE_EXTRA_CA_CERTS` y `https.Agent({ ca })`. Fuera de `localhost`, `validarSeguridadTls` rechaza `NODE_TLS_REJECT_UNAUTHORIZED=0` antes de arrancar (verificado en `tests/integration/publicacion.test.mjs`).
- `--conservar` en `scripts/ensayo-docker.mjs` activa `QATU_HUMO_SOLO_LECTURA=1` en `tests/despliegue/humo.test.mjs`, ejecutando solo salud, lectura pública y respaldo sin crear datos de ensayo.
- Actualizada `sdd/operacion/despliegue-vps.md`.

## Verificación final

- `pnpm run typecheck`: 0 errores.
- `pnpm test`: **229/229** en verde (`test:integracion` **178/178**, `pnpm run build` en verde, `test:navegador` **51/51** en 41 suites, 0 fallos).
- `pnpm run test:carga` local: 50/50 compras simultáneas, 0 errores 5xx, `p95PorPasoMs: 350.93 ms`.
- Respaldos locales: `ensayar-respaldo.mjs` (`dumpBytes: 305746`, `copiaMs: 2433`, `recuperarYVerificarMs: 3760`) y `respaldo-programado.mjs --solo-una-vez` (`404374` bytes, `sha256: c62f27fc074604a201445975e1f2baf926462c495cacfc98a5ef1f57d18f9ba2`).
- `comprobar-publicacion.mjs`: `.env.example` (16 bloqueos), `.env.ensayo-produccion` (5 bloqueos).
- Flutter: `flutter analyze --no-pub` limpio (0 avisos) y `flutter test --no-pub --concurrency=1` **31/31** en verde.
