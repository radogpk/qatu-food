# Fase 035 · Correcciones de la 034 · Endurecimiento para producción

Plan escrito por Claude el 15 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/035-resultado.md` (formato del §6).

## 0. Reglas fijas (no cambian)

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos (SMS, correo, push real, pasarelas, analítica, OSE/PSE). Las únicas descargas permitidas están en el §3.3.
- Método SDD: expediente `specs/035-endurecimiento/` (spec, plan, tasks, aceptacion), acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas. Datos de ensayo ficticios. La demo no llega a producción.
- No se agregan dependencias nuevas de npm, salvo que se justifiquen en "Decisiones tomadas" y no exista una alternativa razonable con lo ya instalado.

## 1. Contexto

La 034 se revisó en código. Está bien: el presupuesto usa un bloqueo por mes y es idempotente por intento; el referido exige sesión, bloquea al mismo celular, a los invitados con pedidos previos y la misma dirección o dispositivo; los precios se calculan en el servidor. Hay **tres fallos de dinero** y **uno de seguridad** que van primero.

## 2. Parte A · Correcciones de la 034 (obligatorias, primero)

### A1 · DINERO: el saldo promocional vencido "se come" el saldo nuevo

En `consultarSaldo` (`src/soporte/saldo.ts`), el saldo promocional es la suma de los abonos no vencidos más **todos** los usos de siempre. Ejemplo: abono A de S/ 5, usado el día 10. El día 61 vence A. El día 70 llega el abono B de S/ 5. Saldo = 5 − 5 = 0, y el comprador pierde B.
- Pasar a **lotes**: cada uso promocional se imputa al lote no vencido que vence primero (FIFO por vencimiento). El saldo es la suma de lo que queda en cada lote vigente.
- Puede ser una tabla de imputaciones (`wallet_allocations`: uso → lote, monto) o el campo `lot_id` en los usos (un uso puede partirse en varias filas). Todo bajo el bloqueo asesor `wallet:` que ya existe.
- Migración que recalcule los datos existentes.
- Pruebas: el caso del ejemplo deja S/ 5; un uso que toma de dos lotes; un lote vence con remanente y lo demás sigue intacto.

### A2 · DINERO: cancelar un pedido convierte saldo promocional en saldo que no vence

El reverso de `src/soporte/cancelaciones.ts` y de `src/gestion/turno.ts` llama a `abonarSaldo` sin `walletType`, así que todo vuelve como saldo de soporte, que no vence. Basta pagar con saldo promocional y cancelar para que deje de vencer.
- Revertir por tipo y por lote: lo que salió de cada lote promocional vuelve con su **vencimiento original**. Si ya venció o le quedan menos de 7 días, se le dan 7 días desde la cancelación (criterio de Rappi y PedidosYa para no castigar una cancelación ajena). Lo que salió de soporte vuelve a soporte.
- El reverso del premio de referido (`referidos.ts`) también se imputa por lotes y nunca deja un lote en negativo. Si el premio ya se gastó, la diferencia queda como deuda promocional que se descuenta de los próximos abonos promocionales, nunca del saldo de soporte.
- Pruebas: pagar con promo y cancelar devuelve promo con el mismo vencimiento; cancelar después del vencimiento da 7 días; un pedido mixto (promo + soporte) devuelve cada parte a su tipo.

### A3 · DINERO: el presupuesto no se libera al cancelar o devolver

`registrarGastoPresupuesto` suma, pero nada resta cuando el pedido se cancela, se rechaza, vence o se devuelve. Los pedidos caídos agotan el presupuesto mensual.
- Asiento negativo idempotente (`intento = 'liberar:' + fuente + ':' + orderId`) en el mes del gasto original, para promo de plataforma, cofinanciada, envío gratis y referido. Una devolución parcial libera la parte proporcional.
- La alerta del 80 % y el corte del 100 % se recalculan; si el gasto baja del 100 %, las promociones de la plataforma vuelven a mostrarse.
- Pruebas: gasto al tope → cancelar un pedido → la promo vuelve a ofrecerse; liberar dos veces el mismo pedido resta una sola vez.

### A4 · SEGURIDAD: los límites por IP se saltan cambiando una cabecera

`clienteIp` (`src/lib/limite.ts`) toma el primer valor de `X-Forwarded-For`, que cualquier cliente puede escribir. Con una IP inventada en cada petición se esquivan todos los límites (códigos de acceso, chat, mapa, soporte).
- Variable `QATU_PROXIES_CONFIABLES` (número de proxies delante, 0 por defecto). Con 0 se ignoran `X-Forwarded-For` y `X-Real-IP`. Con N se toma la IP N-ésima desde la derecha.
- Documentarla en `.env.example` y en la lista de publicación. `comprobar-publicacion.mjs` avisa si en producción está vacía.
- Prueba: 100 peticiones con `X-Forwarded-For` distinto cada vez llegan igual al 429.

### A5 · Identificador de dispositivo del referido

Hoy `body.dispositivo` lo escribe el cliente. Pasar a una cookie `qf_dev` emitida por el servidor (aleatoria, firmada con HMAC, `HttpOnly`, `SameSite=Lax`, 1 año), que usan el antifraude de referidos y la medición. En Flutter, un identificador de instalación guardado localmente y enviado en una cabecera. Sigue siendo una señal, no una prueba: el antifraude se mantiene por celular y dirección.

## 3. Parte B · Endurecimiento para producción

### 3.1 Decisiones (con base en cómo operan las plataformas grandes)

| Tema | Práctica habitual | Decisión Qatu Food |
| --- | --- | --- |
| Límites compartidos | Los límites viven en un almacén común, no en la memoria de cada proceso | Almacén en PostgreSQL (tabla `UNLOGGED` con ventana fija y `INSERT … ON CONFLICT … RETURNING`) para no sumar Redis en el piloto. La interfaz `excedeLimite` se vuelve asíncrona y se mantiene igual en todas las rutas. Si la base falla, se usa la memoria y se registra una advertencia. Limpieza periódica |
| Tareas de fondo | Una cola con reintentos, sin trabajos duplicados entre instancias | Tabla `jobs` propia con `FOR UPDATE SKIP LOCKED`, reintentos con espera creciente (máximo 5), cola de fallidos visible en Admin e idempotencia por clave. El barrido de 3 s pasa a una sola instancia "líder" con `pg_try_advisory_lock`. Se mueven a la cola: avisos, liberación de programados, vencimientos de ofertas y pedidos, premios de referidos, anonimización del chat y vencimiento de saldo |
| Varias instancias | La app no guarda estado en memoria | Prueba con 2 instancias de `next start` contra la misma base: sin dobles asignaciones, liberaciones ni premios, y con límites compartidos |
| Registros | Registros estructurados con id de petición y sin datos personales | Registro JSON (nivel, hora, `requestId`, ruta, estado, ms). Teléfonos, nombres, direcciones, tokens y códigos enmascarados por una función central probada. `requestId` en la respuesta (`X-Request-Id`) |
| Salud | Sondeos de vida y de disponibilidad separados | `/api/v1/salud` (vida, sin base) y `/api/v1/salud/lista` (base, migraciones al día, cola sin atascos, espacio para respaldos). Sin datos internos sensibles en la respuesta |
| Métricas | Métricas en formato Prometheus para un monitor externo | `/api/v1/metricas` en formato de texto Prometheus, protegido con `QATU_METRICAS_TOKEN`: peticiones por ruta y estado, latencias p50 y p95, pedidos por estado, cola (pendientes, fallidos), ofertas vencidas y conexiones a la base. Sin enviar nada fuera |
| Errores | Captura central de errores | Manejador común: respuesta genérica con `requestId` y detalle solo en el registro. Página de error amable en la web. Errores de cliente (web y Flutter) a `/api/v1/errores` con límite y sin datos personales |
| Cabeceras | Política de contenido estricta | Revisar `next.config` y dejar CSP sin `unsafe-eval` en producción, `frame-ancestors 'none'`, HSTS solo con HTTPS, `Referrer-Policy`, `Permissions-Policy` (geolocalización solo propia) y cookies `Secure` en producción. Prueba que verifique las cabeceras |
| Apagado ordenado | Terminar lo que está en curso | Ante `SIGTERM`: dejar de tomar trabajos, terminar los que corren (máx. 20 s) y cerrar el pool |
| Base de datos | Límites de conexiones y tiempos | Pool con tamaño configurable, `statement_timeout` de 10 s y `idle_in_transaction_session_timeout` de 30 s. Índices revisados con `EXPLAIN` en las 10 consultas más usadas (incluida la búsqueda de pedidos previos del referido, que hoy usa `regexp_replace … LIKE` y debe pasar a una columna normalizada con índice) |
| Respaldos | Copias diarias con retención y restauración probada | `scripts/respaldo-programado.mjs`: copia diaria con retención 7 diarias, 4 semanales y 3 mensuales, suma de verificación, y ensayo de restauración semanal que reporta en la salud. Programación documentada para el Programador de tareas de Windows y para cron |
| Contenedores | Imagen reproducible | `Dockerfile` en varias etapas (usuario sin privilegios, sin herramientas de compilación en la imagen final) y `docker-compose.ensayo.yml` (app ×2, PostgreSQL 17, volúmenes y la tarea de respaldo) |
| Ensayo de carga | Objetivo medible antes del piloto | 50 compradores simultáneos durante 3 minutos (portada, carta, carrito, pedido, seguimiento) más locales aceptando y repartidores moviéndose: p95 del pedido < 400 ms, 0 errores 5xx, 0 duplicados |

### 3.2 Alcance

1. Parte A completa con pruebas.
2. `src/lib/limite.ts` con almacén compartido; `src/cola/` (encolar, tomar, reintentar, fallidos); el líder del barrido; la migración de tareas a la cola.
3. `src/lib/registro.ts` (registro y enmascarado), `requestId` y manejador de errores en las rutas de `/api/v1`.
4. Rutas de salud, métricas y errores de cliente.
5. Cabeceras y cookies; apagado ordenado; pool y tiempos de la base; índices.
6. Respaldo programado y su documentación en `sdd/operacion/`.
7. `Dockerfile`, `.dockerignore` y `docker-compose.ensayo.yml`.
8. Admin: pestaña "Sistema" con la salud, la cola (reintentar o descartar fallidos), los últimos errores (sin datos personales) y el estado de los respaldos.
9. `sdd/operacion/manual-de-operacion.md`: arranque, variables, respaldo y restauración, qué hacer si la cola se atasca, rotación de secretos.
10. **Fuera de alcance**: publicar en un servidor, monitoreo externo, Redis y servicios en la nube. Eso va en la 036 con autorización de Luis.

### 3.3 Descargas permitidas

- Solo si Docker ya está instalado en el equipo: descargar las imágenes oficiales `node:24-slim` y `postgres:17` para construir y probar el compose. No instalar Docker Desktop. Si Docker no está instalado, dejar los archivos listos, validarlos con un analizador estático si ya existe en el equipo y anotarlo en "Problemas abiertos".
- `pnpm audit --prod` (consulta de solo lectura al registro de npm) para reportar vulnerabilidades conocidas. Las correcciones que exijan actualizar paquetes se listan; no se actualizan en esta fase.
- Cada descarga se anota en el §8 del resultado.

## 4. Criterios de aceptación

1. A1–A5 con sus pruebas pasando (incluidos los ejemplos de A1 y A2 tal cual).
2. Con 2 instancias contra la misma base, el límite de intentos de código se comparte (el 6.º intento en la otra instancia recibe 429).
3. Con 2 instancias, 50 programados vencidos se liberan una sola vez y una oferta se asigna a un solo repartidor.
4. Una tarea que falla se reintenta con espera creciente, pasa a fallidos al 5.º intento y se puede reintentar desde Admin.
5. Ningún registro contiene un teléfono, nombre, dirección o token completos (prueba que busca patrones en los registros de toda la suite e2e).
6. `/api/v1/salud/lista` responde 503 si la base no responde, y `/api/v1/metricas` responde 401 sin token.
7. Las cabeceras de seguridad están en todas las páginas y en la API (prueba).
8. `SIGTERM` durante un pedido no deja el pedido a medias.
9. El respaldo programado aplica la retención y la restauración semanal queda registrada.
10. El ensayo de 50 compradores cumple p95 < 400 ms, 0 errores 5xx y 0 duplicados.
11. Imagen Docker construida y compose funcionando con 2 instancias, o archivos listos y el motivo anotado si no hay Docker.
12. Manual de operación completo.

## 5. Verificación (igual que las fases anteriores)

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + e2e) sin fallos; incluir `tests/integration/{saldo-lotes,cola,limites}.test.mjs` y `tests/e2e/sistema.test.mjs`.
- `pnpm run test:carga` con el ensayo de 50 compradores, el de 2 instancias y los anteriores (saldo, franjas, presupuesto, referidos). Reportar p50, p95, errores y duplicados.
- `node --env-file=.env.local scripts/ensayar-respaldo.mjs` y `scripts/respaldo-programado.mjs` aprobados.
- `node scripts/comprobar-publicacion.mjs --env .env.example` con las variables nuevas.
- `pnpm audit --prod`: resultado en el informe.
- axe-core 0 infracciones a 360 y 412 px en Admin Sistema y en la página de error.
- 0 peticiones externas y 0 errores de consola en la suite.
- Capturas 412×915 en `.ayp-local/modos/`: `035-admin-sistema.png`, `035-admin-cola.png`, `035-error.png`; actualizar `galeria.html`.
- `flutter analyze --no-pub` limpio y `flutter test --no-pub` en verde.
- Revisión de código y de seguridad.

## 6. Formato del resultado (`planes/035-resultado.md`)

1. Resumen · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (solo los del §3.3, con tamaño).

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
