# Acta 037 · Correcciones de la 036 y ensayo Docker + Caddy

**Fecha:** 2026-12-16 (hora de Lima)
**Responsable:** Implementador local

## 1. Resumen de verificación
- **Parte A (A1–A7):** Implementada y verificada en local (`T001`–`T003` cerradas):
  - **A1:** `040-correcciones-piloto.sql` (`last_step`, `key_version`), 2FA obligatorio en 2 pasos (`403 CONFIGURA_2FA`), anti-replay (`last_step`), 10 códigos Base32 HMAC-SHA256 atómicos (carrera 20× -> 1 éxito), límite 5 fallos Admin y reautenticación para reiniciar 2FA.
  - **A2:** `delivery_riders` nuevos en `pendiente`/`false`, juego completo de documentos requerido (`409 DOCUMENTOS_INCOMPLETOS`), barrido horario `depurar_documentos` en `ciclo.ts` y retención de 30 días en baja.
  - **A3:** `QATU_CLAVE_DOCUMENTOS` obligatoria (`>= 32` chars) en producción sin respaldo fijo, `comprobar-publicacion.mjs` valida longitud y que difiera de `QATU_PASARELA_SECRETO`, `scripts/rotar-clave-documentos.mjs` y auditoría en `admin_audit` al leer documentos.
  - **A4:** Versión legal fijada en servidor (`versionLegalActual()`), casilla legal en checkout (`src/compra/carta.tsx`), bloqueo `409 ACEPTAR_TERMINOS` en compra/comercio/reparto, `POST`/`GET /api/v1/legales` ligados a sesión activa (`401`/`403`) y parámetro `aceptaTerminos` en `movil/lib/compra.dart`.
  - **A5:** Límite por fallos por usuario (`10/15m` gestión y repartidor, `5/15m` Admin, reinicio al entrar) y actualización de `010 T003` + prueba de rotación de IP.
  - **A6:** `scripts/preparar-produccion.mjs` estricto (rechaza `REPARTIDORES_DEMO`, personal semilla, cualquier Admin existente, códigos pendientes en `buyer_codes`/`sms_simulado`, `QATU_PRUEBAS_URL` y `QATU_RELOJ_PRUEBA`; también corregido para aceptar el servicio `postgres` de Compose).
  - **A7:** `docker-compose.ensayo.yml` sin puertos publicados de `app1`/`app2`, `docker-compose.depurar.yml`, `Caddyfile.ensayo-https` (`tls internal` + `lb_retries 2`), `Caddyfile.produccion` y `sdd/operacion/decisiones-pendientes.md` con regiones Sudamérica y fuentes públicas.
- **Parte B (Docker + Caddy en Windows, `T004` cerrada):**
  - Stack completo (`postgres:17`, `app1`, `app2`, `caddy:2-alpine`, `respaldo`) compilado y levantado con `.env.ensayo-produccion`.
  - `preparar-produccion.mjs` y `crear-admin.mjs` ejecutados dentro de `app1` (`admin.piloto` con 2FA confirmado y 10 códigos).
  - `tests/despliegue/humo.test.mjs` (`QATU_ENSAYO_DOCKER=1`) aprobado contra Caddy HTTPS.
  - Resiliencia: al añadir `lb_retries 2` / `lb_try_duration 3s` en Caddy, detener `app1` durante 50 peticiones simultáneas resultó en **50/50 HTTP 200 (0 errores 5xx)**; reinicio de `postgres` recuperado; `SIGTERM` en `app2` limpio.
  - Carga contra Caddy HTTPS: **100/100** HTTP 200 (`p50=1234 ms`, `p95=1593 ms`, `p99=1618 ms`).
  - Respaldo y restauración en contenedor `postgres`: dump de `296 096` bytes restaurado en `ensayo_restore` con `platform_admins=1`.
  - Captura `037-ensayo-docker.png` a 412×915 y cierre limpio con `docker compose -f docker-compose.ensayo.yml down -v`.

## 2. Evidencia ejecutada
- `pnpm run typecheck` y `pnpm build` -> limpios (`0` errores).
- `node --env-file=.env.local --test tests/integration/piloto-037.test.mjs` -> **4/4** aprobadas.
- `node --env-file=.env.local --test tests/integration/despacho-externo.test.mjs` -> **3/3** aprobadas.
- `node --env-file=.env.local --test tests/integration/repartidores.test.mjs tests/integration/reparto-030.test.mjs` -> **13/13** aprobadas.
- `node --env-file=.env.local --test tests/integration/administracion.test.mjs` -> **2/2** aprobadas; E2E `administracion.test.mjs` -> **1/1** aprobada.
- `node --env-file=.env.local tests/e2e/ejecutar.mjs tests/e2e/piloto-037.test.mjs` -> **1/1** aprobada, `axe-core` limpio en 360 y 412 px, capturas 412×915: `037-admin-configura-2fa.png`, `037-admin-codigos-recuperacion.png`, `037-aceptar-terminos.png`, `037-documentos-incompletos.png`.
- `pnpm run test:carga` -> limpio (`compradores50Simultaneos`: 50 únicas, 0 5xx, `p95PorPasoMs: 268.81 ms`; `franjasConcurrentes`: 4/16/4; `presupuestoConcurrente`: 10/9; `referidosConcurrentes`: 1/1; `saldoConcurrente`: 2000/0; `dosInstanciasCompartidas`: 429).
- `tests/despliegue/humo.test.mjs` (`QATU_ENSAYO_DOCKER=1`) -> **1/1** aprobada (`798 ms`); carga Caddy **100/100**; resiliencia `stop app1` **50/50** `0` 5xx; respaldo en contenedor `296 096` bytes; `037-ensayo-docker.png`; `docker compose down -v` limpio.
- `node scripts/comprobar-publicacion.mjs --env .env.ensayo-produccion` -> solo 5 bloqueos esperados de proveedores/TLS reales.
- `pnpm audit --prod --audit-level=high` -> `0` críticas, `0` altos (1 moderada).
- `flutter analyze --no-pub` -> limpio (`0` problemas); `flutter test --no-pub` -> **29/29** aprobadas.
