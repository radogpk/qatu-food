# Criterios de aceptación 038

## AC-01 · Suite completa en verde (FR-01, FR-06)
`pnpm run typecheck` y `pnpm test` completos en verde, corridos después del último cambio, con números exactos.

## AC-02 · Pruebas 036 AC-06/07 y 034 A1 adaptadas (FR-01)
`036 AC-06/07` sube el juego completo y comprueba `409 DOCUMENTOS_INCOMPLETOS`; `034 A1` no depende de fecha fija; no quedan otras fechas fijas que caduquen.

## AC-03 · Endurecimiento de crear-admin.mjs (FR-02)
`crear-admin.mjs` no acepta `--password`, no confirma solo en producción y usa una sola implementación de TOTP y cifrado.

## AC-04 · Confirmación 2FA idempotente y anti-replay (FR-03)
`confirmarConfiguracionTotp` con 2FA ya activo da `409 2FA_YA_ACTIVO` y respeta `last_step`.

## AC-05 · Scripts con base remota en producción (FR-04)
Los scripts de administración solo tocan una base no local con `--base-remota` y `NODE_ENV=production`.

## AC-06 · Aviso moderado del audit documentado (FR-05)
El aviso moderado de `pnpm audit --prod` queda identificado y explicado.

## AC-07 · Pruebas ACEPTAR_TERMINOS en Flutter (FR-05)
Flutter tiene pruebas de `ACEPTAR_TERMINOS` (compra y portal repartidor).

## AC-08 · Ensayo Docker reproducible con informe JSON (FR-06)
`scripts/ensayo-docker.mjs` corre de principio a fin con un solo comando y deja su informe JSON.

## AC-09 · Prueba de humo completa Docker + Caddy (FR-06)
`tests/despliegue/humo.test.mjs` cubre comercio 5 pasos + CSV, repartidor docs + Admin 2FA, compra, soporte, cancelación, cabeceras/cookies, `X-Forwarded-For`, puertos cerrados, `/prueba-error` 404 y `/api/v1/metricas` 401.

## AC-10 · Resiliencia y respaldo en contenedor (FR-06)
Caída de `app1` durante 50 compras completas no duplica ni pierde pedidos, y el respaldo se restaura con los mismos conteos en todas las tablas principales.

## AC-11 · Carga contra Caddy comparada con local (FR-06)
`test:carga` corrido contra Caddy y diferencia con local explicada.

## AC-12 · Guía de despliegue VPS actualizada (FR-06)
`sdd/operacion/despliegue-vps.md` usa `scripts/ensayo-docker.mjs` (con `--conservar` en VPS).
