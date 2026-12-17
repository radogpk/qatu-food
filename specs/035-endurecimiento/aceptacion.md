# Aceptación de 035

## AC-01 · Correcciones A1-A5 de la fase 034
FR-01. El lote vencido no consume saldo promo nuevo; cancelar devuelve cada parte a su tipo y lote (mínimo 7 días si venció); cancelar/devolver libera presupuesto una sola vez; `QATU_PROXIES_CONFIABLES=0` ignora `X-Forwarded-For` llegando a 429; `qf_dev` es cookie HttpOnly firmada con HMAC.

## AC-02 · Límites compartidos entre 2 instancias
FR-02. Con 2 instancias contra la misma base, el 6.º intento de código en la segunda instancia recibe 429.

## AC-03 · Líder único y concurrencia entre 2 instancias
FR-02. Con 2 instancias, 50 pedidos programados vencidos se liberan una sola vez y una oferta se asigna a un solo repartidor.

## AC-04 · Cola de trabajos con reintentos y fallidos en Admin
FR-02. Una tarea que falla se reintenta con espera creciente hasta 5 intentos, pasa a `fallido` y se puede reintentar desde `/admin` Sistema.

## AC-05 · Registros JSON enmascarados sin datos personales
FR-03. Ningún registro contiene teléfonos, nombres, direcciones o tokens completos.

## AC-06 · Salud de disponibilidad y métricas protegidas
FR-03. `/api/v1/salud/lista` responde 503 si la base no responde y `/api/v1/metricas` responde 401 sin `QATU_METRICAS_TOKEN`.

## AC-07 · Cabeceras de seguridad en páginas y API
FR-04. Todas las respuestas incluyen `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y CSP sin `unsafe-eval` en producción.

## AC-08 · Apagado ordenado ante SIGTERM
FR-04. Ante `SIGTERM`, el servidor deja de tomar trabajos nuevos, termina los que corren y cierra el pool sin dejar pedidos a medias.

## AC-09 · Respaldo programado con retención y restauración semanal
FR-04. `scripts/respaldo-programado.mjs` aplica retención 7/4/3 y registra la restauración semanal en `backup_runs` visible en `/api/v1/salud/lista`.

## AC-10 · Ensayo de carga de 50 compradores
FR-05. 50 compradores simultáneos durante la corrida de carga cumplen p95 < 400 ms, 0 errores 5xx y 0 duplicados.

## AC-11 · Contenedores Docker reproducibles
FR-05. `Dockerfile`, `.dockerignore` y `docker-compose.ensayo.yml` están listos (construidos si hay Docker o validados estáticamente y documentados si no está instalado).

## AC-12 · Manual de operación completo
FR-05. `sdd/operacion/manual-de-operacion.md` documenta arranque, variables, respaldo/restauración, cola atascada y rotación de secretos.
