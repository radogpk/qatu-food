# Criterios de aceptación 040

## AC-01 · Apagado ordenado sin cortes (FR-01)
Con `docker compose stop app1` normal en medio de 50 compras: 50/50 pedidos, 0 duplicados, apagado en < 20 s, y `/api/v1/salud` responde `503` mientras drena.

## AC-02 · Saturación robusta (FR-02)
Un fallo en la evaluación de saturación no hace fallar un pedido creado; 30 compras simultáneas en una sede con `capacity_active=4` terminan sin interbloqueo y con un solo evento `pausa_saturacion`.

## AC-03 · Regla de pool (FR-03)
`comprobar-publicacion.mjs` aplica la regla del pool, y la carga por Caddy con 20 por instancia queda en p95 ≤ 1 000 ms (o con causa medida).

## AC-04 · Modos piloto mínimo (FR-04)
Los modos `ninguno`, `manual` y `apagado` funcionan, la interfaz no muestra lo apagado (sin tarjeta, sin "Mi cuenta", sin saldo/referidos; comprobante manual en Admin), y el comprobador los acepta pero sigue bloqueando `simulado`.

## AC-05 · PostgreSQL con TLS interno (FR-05)
PostgreSQL del compose usa TLS (`ssl=on`, sin puertos externos) y la app se conecta con `sslmode=require`.

## AC-06 · Despliegue sin cortes y rollback (FR-05)
`scripts/desplegar.mjs` reemplaza las dos instancias secuencialmente con 50 compras en curso sin perder ni duplicar pedidos, y revierte a la imagen anterior si la nueva no queda sana en 60 s.

## AC-07 · APK de release firmado (FR-06)
`scripts/firmar-apk.ps1` produce un APK de release firmado con un keystore de ensayo en `.ayp-local/` (borrado al terminar), sin claves en el repositorio ni en el informe.

## AC-08 · Plantilla con valores de ensayo (FR-04, FR-06)
Con `.env.produccion.plantilla` llenada con valores ficticios marcados "ENSAYO", `comprobar-publicacion.mjs` solo bloquea `QATU_URL_PUBLICA` y los propios datos de ensayo.

## AC-09 · Decisiones pendientes separadas (FR-06)
`sdd/operacion/decisiones-pendientes.md` queda separado en "Para abrir el piloto" y "Después del piloto" con opción recomendada, costo con fuente/fecha y qué activa.

## AC-10 · Verificación completa (FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-07)
`pnpm run typecheck` y `pnpm test` completos en verde (una corrida final después del último cambio) y `node scripts/ensayo-docker.mjs` en verde con `docker compose down -v`.

## AC-11 · Ensayo público cerrado y limpieza (FR-07)
`QATU_ENSAYO_PUBLICO=1` muestra la franja fija en todas las rutas, exige código de invitación para comprar y marca pedidos (`es_prueba`). El comprobador bloquea `es_prueba` cuando el modo está apagado y `cerrar-ensayo-publico.mjs` borra los datos personales del ensayo.

## AC-12 · Siembra de ensayo público (FR-07)
`sembrar-ensayo-publico.mjs` crea 8 comercios y 3 repartidores inventados por la vía real, con nombres que no coinciden con negocios reales.

## AC-13 · ARM64 y límites de 12 GB (FR-07)
La imagen arranca en `linux/arm64` (emulado) y pasa la prueba de humo de lectura. El uso de memoria medido con `docker stats` cabe holgado en 12 GB.

## AC-14 · Guías de despliegue gratuito (FR-07)
`sdd/operacion/despliegue-oracle.md` y `sdd/operacion/despliegue-tunel.md` quedan completas.
