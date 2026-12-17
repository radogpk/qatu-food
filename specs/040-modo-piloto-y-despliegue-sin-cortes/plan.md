# Plan de implementación 040

## Parte A · Correcciones (A1–A3)

1. **A1:** Crear módulo de estado de ciclo de vida del servidor (`src/lib/apagado.ts`) con contador de peticiones activas, bandera `apagando`, manejador único `SIGTERM`/`SIGINT` (`NEXT_MANUAL_SIG_HANDLE=1` en `Dockerfile`/`docker-compose.ensayo.yml`), drenaje `QATU_DRENAJE_MS` (5 000 ms), `detenerCiclo(5_000)` y espera de peticiones activas (10 s) antes de `cerrarPoolOrdenadamente()`. Hacer que `/api/v1/salud` y `/api/v1/salud/lista` devuelvan `503` cuando `apagando` es `true`. Añadir prueba de integración y ensayo de parada normal `docker compose stop app1` en `scripts/ensayo-docker.mjs`.
2. **A2:** Envolver `evaluarSaturacionSede` post-`COMMIT` en `try/catch` en `src/compra-servidor/compras.ts` (log `warn`, métrica y `encolarTareaSistema("evaluar_saturacion", ...)`), añadir `evaluar_saturacion` en `manejadoresCola` (`src/avisos/ciclo.ts`), condicionar `INSERT` en `src/tiempos/saturacion.ts` a `rowCount > 0`, revisar `src/gestion/turno.ts` (mover `evaluarSaturacionSede` post-`COMMIT` si aplica), y añadir pruebas de concurrencia (30 compras en `capacity_active=4`) y fallo forzado.
3. **A3:** Ajustar `QATU_DB_POOL_MAX: "20"` en `docker-compose.ensayo.yml` (y `comprobar-publicacion.mjs` con regla `QATU_INSTANCIAS * QATU_DB_POOL_MAX + 10 <= QATU_PG_MAX_CONNECTIONS - 10`). Verificar carga por Caddy con 20 por instancia.

## Parte B · Piloto mínimo y despliegue sin cortes

4. **B1:** Implementar modos `ninguno` (`QATU_PROVEEDOR_PAGOS`, `QATU_PROVEEDOR_PUSH`), `manual` (`QATU_PROVEEDOR_COMPROBANTES`) y `apagado` (`QATU_INGRESO_COMPRADOR`) en backend, configuración pública/UI (portada sin "Ingresar", pago sin tarjeta, sin saldo/referidos si ingreso apagado, comprobante manual en Admin), `comprobar-publicacion.mjs` y pruebas.
5. **B2–B3:** Configurar PostgreSQL TLS en `docker-compose.ensayo.yml` (`ssl=on`, certificado autogenerado en volumen, sin `ports` externos, `sslmode=require` en `DATABASE_URL` de apps). Crear `scripts/desplegar.mjs` con reemplazo secuencial y rollback, e integrarlo en `scripts/ensayo-docker.mjs`.
6. **B4–B6:** Crear `scripts/firmar-apk.ps1`, `.env.produccion.plantilla`, actualizar `sdd/operacion/despliegue-vps.md` y reescribir `sdd/operacion/decisiones-pendientes.md`. Probar firma de APK con keystore temporal en `.ayp-local/` y borrarlo al cerrar.
