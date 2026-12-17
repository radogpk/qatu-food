# Acta 040 · Apagado sin cortes, piloto mínimo y ensayo público gratis

**Estado:** **Fase cerrada** (`pnpm test` completo **237/237** en verde tras el último cambio de código, `node scripts/ensayo-docker.mjs` completo en verde con `docker compose down -v`, build y humo `linux/arm64` en verde y `scripts/firmar-apk.ps1` verificado).
**Fecha:** 16 de diciembre de 2026 (hora de Lima).

## Parte A (A1–A3)

- **A1:** Creado `src/lib/apagado.ts` con contador de peticiones activas, `NEXT_MANUAL_SIG_HANDLE=1` en `Dockerfile` y `docker-compose.ensayo.yml`, `/api/v1/salud` y `/api/v1/salud/lista` devolviendo `503` cuando `apagando=true`, drenaje `QATU_DRENAJE_MS` (5 000 ms), `detenerCiclo(5000)` y espera de peticiones activas (10 s) en único manejador `SIGTERM`/`SIGINT` (`src/lib/db.ts` e `src/instrumentation.ts`). Verificado en integración y en `ensayo-docker.mjs` (parada normal `stop app1`: **50/50** en `6472 ms`; parada abrupta: **50/50**).
- **A2:** `evaluarSaturacionSeguro` post-`COMMIT` en `src/compra-servidor/compras.ts` y `src/gestion/turno.ts` envuelta en `try/catch` con log `warn`, métrica `qatu_saturation_errors_total` (`src/lib/metricas.ts`) y encolado `evaluar_saturacion` (`src/avisos/ciclo.ts`). En `src/tiempos/saturacion.ts`, los `INSERT` en `branch_status_events` se condicionan a `rowCount > 0`. Prueba de 30 compras concurrentes en `capacity_active=4` (1 solo `pausa_saturacion`) y fallo forzado en verde.
- **A3:** `QATU_DB_POOL_MAX=20` en `docker-compose.ensayo.yml` y regla `instancias × pool + 10 ≤ max_connections − 10` en `scripts/comprobar-publicacion.mjs`.

## Parte B (B1–B6)

- **B1:** Modos `QATU_PROVEEDOR_PAGOS=ninguno`, `QATU_PROVEEDOR_COMPROBANTES=manual`, `QATU_PROVEEDOR_PUSH=ninguno` y `QATU_INGRESO_COMPRADOR=apagado` implementados en `src/proveedores/`, `src/app/api/v1/cuenta/[...ruta]/route.ts`, `src/app/api/v1/admin/[...ruta]/route.ts`, `src/planes/mensualidad.ts`, `src/app/gestion/plan.tsx`, `src/app/admin/mensualidades.tsx`, `src/webs/identidad.tsx`, `src/app/cuenta/` y `src/compra/carta.tsx`. `comprobar-publicacion.mjs` los acepta y sigue bloqueando `simulado` y marcadores `ENSAYO`.
- **B2–B6:** Configurado PostgreSQL con TLS (`scripts/docker/pg-tls-entrypoint.sh`, `ssl=on`, `uselibpqcompat=true&sslmode=require`, sin puertos publicados), `scripts/desplegar.mjs` con migración previa y rollback, `scripts/firmar-apk.ps1`, `.env.produccion.plantilla`, `sdd/operacion/despliegue-vps.md` y `sdd/operacion/decisiones-pendientes.md`.

## Parte C (C.2–C.4) y Adenda 2 (D1–D3)

- **C.2:** Migración `041-ensayo-publico.sql` (`es_prueba`, `invitation_code`), franja fija en `src/app/layout.tsx`, `src/reclamaciones/libro.ts` y `movil/lib/main.dart`, código de invitación en `POST /api/v1/pedidos` y `/admin` (`src/app/admin/piloto.tsx`), etiqueta «Comercio de prueba» en vitrina, `scripts/sembrar-ensayo-publico.mjs` y `scripts/cerrar-ensayo-publico.mjs`.
- **C.3–C.4:** Límites de memoria en `docker-compose.ensayo.yml` (`1536m` apps, `3072m` Postgres + `shared_buffers=512MB`, `256m` Caddy/respaldo), `docker-compose.arm64.yml`, `sdd/operacion/despliegue-oracle.md` y `sdd/operacion/despliegue-tunel.md`.
- **D1:** `scripts/comprobar-publicacion.mjs` consulta `merchants`, `delivery_riders` y `orders` (`es_prueba=true`) desde consola con `--base` / `--consultar-base` / `--entorno-proceso` y bloquea con `"no se pudo verificar datos de prueba"` si falla la conexión; `scripts/desplegar.mjs` y `scripts/ensayo-docker.mjs --conservar` lo ejecutan contra la base.
- **D2:** `scripts/cerrar-ensayo-publico.mjs` ejecuta `respaldo-programado.mjs --solo-una-vez` antes de borrar (aborta si falla), sustituye `SAVEPOINT` por `to_regclass` con reporte por tabla y borra todo dato personal ligado a pedidos `es_prueba` o celulares exclusivos de prueba (`0` coincidencias en el barrido completo de columnas texto/jsonb).
- **D3:** `src/app/api/v1/pedidos/route.ts` compara el código de invitación con `timingSafeEqual` sobre SHA-256 y cuenta únicamente fallos con `verificarBloqueoFallosUsuario` + `registrarFalloUsuario` (10 en 10 min por IP y `qf_dev`).

## Verificación final

- **Espacio en disco tras mover Docker a `D:\Docker`:** `C:` pasó de **0,52 GB** libres a **20,44 GB** tras mover `docker_data.vhdx` (**19,32 GB** libres al cierre); `D:` **871,64 GB** libres.
- **`pnpm run typecheck`:** 0 errores.
- **`pnpm test` completo (corrido tras el último cambio):** **237/237** en verde (**184/184** integración + `build` + **53/53** E2E en 42 suites, con axe 360/412, D1, D2 y D3).
- **`node scripts/ensayo-docker.mjs`:** `ok: true`, carga por Caddy **50/50** (`p95PorPasoMs: 914,03 ms`), caída abrupta **50/50**, parada normal **50/50** (`6472 ms`), `desplegar.mjs` **50/50** + rollback, Postgres TLS (`ssl=on`, sin puerto publicado), respaldo (`399 053` bytes) y `docker compose down -v`.
- **`linux/arm64`:** Build y humo de lectura `--conservar` en verde (`11938,5 ms`); `docker stats` totales **559,5 MiB** (dentro de 12 GB).
- **`scripts/firmar-apk.ps1`:** `app-release.apk` (`52,4 MB`) firmado con esquema v2 y verificado con `apksigner.bat`; keystore temporal y `key.properties` eliminados.
- **Flutter:** `flutter analyze --no-pub` limpio y `flutter test --no-pub --concurrency=1` **31/31** en verde.
