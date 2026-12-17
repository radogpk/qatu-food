# Manual de operación · Qatu Food

## 1. Arranque local y producción
- **Desarrollo local:** `pnpm run db:migrate`, `pnpm run dev`.
- **Producción (Node / standalone):** `pnpm run build` y `node .next/standalone/server.js` (o `pnpm start`).
- **Docker Compose de ensayo (2 instancias + PostgreSQL 17):** `docker compose -f docker-compose.ensayo.yml up --build`.
- **Apagado ordenado:** ante `SIGTERM` o `SIGINT`, el ciclo de fondo deja de tomar trabajos nuevos, espera hasta 20 s a los trabajos en curso y cierra el pool de PostgreSQL.

## 2. Variables de entorno críticas
- `DATABASE_URL`: cadena de conexión a PostgreSQL 17 (pool máx. configurable con `QATU_DB_POOL_MAX`, `statement_timeout=10s`, `idle_in_transaction_session_timeout=30s`).
- `QATU_PROXIES_CONFIABLES`: `0` por defecto (ignora `X-Forwarded-For`); fijar `1` (o N) si hay Nginx/Caddy/ALB delante.
- `QATU_METRICAS_TOKEN`: token Bearer obligatorio para `GET /api/v1/metricas` (formato Prometheus).
- `QATU_PASARELA_SECRETO`: secreto HMAC (mín. 32 caracteres) para pasarela y cookie `qf_dev`.
- `QATU_URL_PUBLICA`, `QATU_RUC`, `QATU_RAZON_SOCIAL`, `QATU_DOMICILIO`.

## 3. Sondeos y métricas
- **Vida:** `GET /api/v1/salud` -> `200 { estado: "vivo" }` (sin base de datos).
- **Disponibilidad:** `GET /api/v1/salud/lista` -> verifica PostgreSQL, migraciones al día, cola sin atascos (>5 min), espacio libre y última restauración semanal; responde `503` si algo falla.
- **Métricas:** `GET /api/v1/metricas` con `Authorization: Bearer <QATU_METRICAS_TOKEN>`.

## 4. Respaldos programados y restauración
- **Ejecución manual / programada:**
  - Diario: `node --env-file=.env.local scripts/respaldo-programado.mjs`
  - Semanal con ensayo de restauración: `node --env-file=.env.local scripts/respaldo-programado.mjs --semanal --restaurar-semanal`
- **Retención:** 7 copias diarias, 4 semanales y 3 mensuales con archivo `.sha256`.
- **Programación Windows (Task Scheduler):** crear tarea diaria a las 03:00 con `node --env-file=F:\PROYECTOS\AYP\.env.local F:\PROYECTOS\AYP\scripts\respaldo-programado.mjs` y tarea semanal los domingos con `--semanal --restaurar-semanal`.
- **Programación Linux (`cron`):**
  - `0 3 * * * cd /app && node --env-file=.env.local scripts/respaldo-programado.mjs`
  - `0 4 * * 0 cd /app && node --env-file=.env.local scripts/respaldo-programado.mjs --semanal --restaurar-semanal`

## 5. Qué hacer si la cola se atasca
1. Revisar `/admin` → pestaña **Sistema** (muestra trabajos pendientes, en proceso y fallidos).
2. Inspeccionar el `last_error` en la tabla de fallidos (los mensajes no contienen PII).
3. Usar **Reintentar** para devolver un trabajo a `pendiente` o **Descartar** si es irrecuperable.
4. Si una instancia murió dejando un trabajo en `en_proceso`, verificar que el líder activo siga corriendo y reiniciar el proceso si es necesario.

## 6. Rotación de secretos
1. **Token de métricas (`QATU_METRICAS_TOKEN`):** generar nuevo valor de 32+ caracteres, actualizar el monitor Prometheus y reiniciar las instancias.
2. **Secreto HMAC (`QATU_PASARELA_SECRETO`):** rotar fuera de horas pico; las cookies `qf_dev` antiguas se regeneran automáticamente al siguiente carrito sin pérdida de pedidos.
3. **Clave de base de datos:** crear nuevo rol o actualizar contraseña en PostgreSQL, actualizar `DATABASE_URL` y reiniciar de forma escalonada (`app1`, luego `app2`).
