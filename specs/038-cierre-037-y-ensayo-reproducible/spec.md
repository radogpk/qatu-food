# Especificación 038 · Cierre de la 037, suite en verde y ensayo reproducible

## Requisitos funcionales
- **FR-01:** (A1 · Suite en verde) Adaptar `036 AC-06/07` (`piloto.test.mjs`) al requisito de juego completo de documentos + aserción `409 DOCUMENTOS_INCOMPLETOS`, y reemplazar fechas fijas que caduquen en `034 A1` (`tiempos.test.mjs`) y otras pruebas usando `QATU_RELOJ_PRUEBA` o fecha actual en Lima.
- **FR-02:** (A2 · `crear-admin.mjs` seguro) Eliminar `--password`, leer contraseña por consola sin eco o `QATU_ADMIN_PASSWORD_FILE` (borrado al terminar), prohibir `--confirmar-auto` en `NODE_ENV=production` o con `QATU_URL_PUBLICA` HTTPS, mostrar QR ASCII propio en consola y reutilizar `src/gestion/totp.ts` y `src/piloto/repartidores-docs.ts`.
- **FR-03:** (A3 · Confirmación 2FA) `confirmarConfiguracionTotp` devuelve `409 2FA_YA_ACTIVO` si `enabled=true` y valida `last_step` anti-replay.
- **FR-04:** (A4 · Scripts con base remota) Retirar excepción por hostname `postgres`; exigir `--base-remota` y `NODE_ENV=production` mostrando host/base y pidiendo confirmación interactiva del nombre de la base.
- **FR-05:** (A5 · Auditoría y Flutter) Documentar el aviso moderado de `pnpm audit --prod` y agregar pruebas de `ACEPTAR_TERMINOS` en `movil/test/`.
- **FR-06:** (Parte B · Ensayo reproducible) Crear `scripts/ensayo-docker.mjs` (orquestación completa con informe JSON y `docker compose down -v` garantizado), ampliar `tests/despliegue/humo.test.mjs`, medir y explicar tiempos local vs Caddy, y actualizar `sdd/operacion/despliegue-vps.md`.
