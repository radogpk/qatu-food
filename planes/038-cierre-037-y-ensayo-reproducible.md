# Fase 038 · Cierre de la 037 · Suite completa en verde · Ensayo de despliegue reproducible (todo en local)

Plan escrito por Claude el 16 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/038-resultado.md` (formato del §6).

## 0. Reglas fijas y autorizaciones de esta fase

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos.
- **Sin descargas nuevas.** Docker Desktop y las imágenes `node:24-slim`, `postgres:17` y `caddy:2-alpine` ya están en el equipo desde la 037. Si `docker compose build` necesita volver a bajar las dependencias del `pnpm-lock.yaml` dentro de la imagen, está permitido (mismas versiones, nada nuevo) y se anota en el §8.
- Método SDD: expediente `specs/038-cierre-037-y-ensayo-reproducible/`, acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas. Las únicas pruebas antiguas que cambian son las dos del §2 A1, y solo como se indica allí.
- **Una fase solo se da por cerrada con `pnpm test` completo en verde, corrido una vez después del último cambio de código.** Si no se llega, el resumen debe empezar diciendo "Fase NO cerrada" y la lista de lo que falla.

## 1. Contexto

La 037 se revisó en código. Lo de seguridad quedó bien: el 2FA es obligatorio, se confirma en dos pasos y no se puede reiniciar sin contraseña y código; el código no se repite (`last_step`); los códigos de recuperación se consumen en una sola sentencia; los repartidores nacen pendientes; la aprobación exige el juego completo; el barrido borra a los 30 días; la clave de documentos es obligatoria; la aceptación legal está ligada a la sesión; el límite cuenta solo fallos por usuario; y el compose ya no publica los puertos de la app. Los ajustes a `010 T003` y a las configuraciones de las pruebas 029 y 030 son correctos. Los 3 arreglos que salieron del ensayo en Docker (`Dockerfile`, `lb_retries`, conexión a `postgres`) son hallazgos valiosos.

Pero la fase **no se puede dar por cerrada**:

| # | Problema | Dónde |
| --- | --- | --- |
| 1 | **`pnpm test` no está en verde.** La última corrida completa dio 165/169, antes de los últimos cambios, y nunca se volvió a correr entera. Siguen fallando `036 AC-06/07` (aprueba un repartidor sin documentos, lo que A2 prohíbe) y `034 A1` (fecha fija `2026-12-15`, que ya pasó). Las E2E completas tampoco se corrieron | `tests/integration/piloto.test.mjs:141`, `tests/integration/tiempos.test.mjs:209` |
| 2 | **La prueba de humo no prueba lo que pedía el plan.** Son 4 comprobaciones de salud, portada y un 401. Faltan el flujo de compra completo, las cabeceras, las cookies `Secure`, el `X-Forwarded-For` falsificado, `/prueba-error` en 404 y `/api/v1/metricas` en 401 | `tests/despliegue/humo.test.mjs` |
| 3 | **La resistencia y la carga a través de Caddy no son repetibles.** Se corrieron con comandos sueltos que no quedaron en el repositorio. "100/100 a p50 1 234 ms" no dice qué peticiones fueron; es 4 veces más lento que en local y no se puede comparar. `pnpm run test:carga` (50 compradores y 2 instancias) no se corrió contra Caddy, como pedía el punto 6 | — |
| 4 | **`crear-admin.mjs --confirmar-auto` crea un Admin con el 2FA dado por confirmado sin que nadie haya escaneado el código.** Así se creó `admin.piloto` en el ensayo. Además acepta `--password` en la línea de comandos (queda en el historial y en la lista de procesos) y repite su propia copia del cifrado y del TOTP en lugar de usar `src/gestion/totp.ts` | `scripts/crear-admin.mjs` |
| 5 | `confirmarConfiguracionTotp` funciona aunque el 2FA ya esté activo: con la cookie robada y un código actual se regeneran los códigos de recuperación sin contraseña. Tampoco comprueba `last_step` | `src/gestion/totp.ts` |
| 6 | `preparar-produccion.mjs` y `crear-admin.mjs` aceptan la base remota solo si el host se llama `postgres`. Es un parche que en el VPS depende de un nombre | `scripts/{preparar-produccion,crear-admin}.mjs` |
| 7 | `pnpm audit --prod` deja 1 aviso moderado sin decir cuál ni por qué | — |
| 8 | `movil/lib/compra.dart` maneja `ACEPTAR_TERMINOS`, pero Flutter sigue con 29 pruebas: ninguna nueva para eso | `movil/test/` |

La publicación real pasa a la 039, cuando Luis haya resuelto `sdd/operacion/decisiones-pendientes.md`. Esta fase deja el ensayo en un solo comando que la 039 repetirá tal cual en el VPS.

## 2. Parte A · Correcciones (obligatorias, primero)

### A1 · Suite completa en verde (problema 1)

- **`036 AC-06/07` (`piloto.test.mjs`):** antes de aprobar, el repartidor de la prueba sube el juego completo que exige A2 de la 037 (`dni`, `foto` y, como es motorizado, `licencia`, `soat` y `tarjeta_propiedad`), con imágenes generadas en la prueba. Se agrega una aserción: aprobar con documentos incompletos da `409 DOCUMENTOS_INCOMPLETOS`. Las demás aserciones no cambian. Es una adaptación al cambio de especificación de la 037 A2, no un debilitamiento.
- **`034 A1` (`tiempos.test.mjs`):** reemplazar `2026-12-15` por una fecha calculada desde el reloj de prueba (`QATU_RELOJ_PRUEBA`) o desde la fecha del día en Lima, igual que se hizo en `mapa-rutas` en la 036. Mismas aserciones (23:30 disponible, 23:45 no). Revisar con `grep` que no queden otras fechas fijas que caduquen y corregirlas igual.
- Correr `pnpm run typecheck` y `pnpm test` **completos** (integración + build + e2e) después del último cambio, y reportar los números exactos.

### A2 · `crear-admin.mjs` seguro (problema 4)

- Quitar `--password`: la contraseña se pide siempre por consola sin eco, o se lee de `QATU_ADMIN_PASSWORD_FILE` (un archivo que el script borra al terminar).
- `--confirmar-auto` solo se permite con `NODE_ENV` distinto de `production` y nunca con `QATU_URL_PUBLICA` en HTTPS. En producción, el primer código se pide siempre por consola. Si no coincide, se revierte todo.
- Mostrar el QR en la consola (texto ASCII generado con `node:` y código propio, sin dependencias nuevas) además de la URI `otpauth://`, para escanearlo desde el teléfono.
- Usar las funciones de `src/gestion/totp.ts` y `src/piloto/repartidores-docs.ts` (cifrado, HMAC de recuperación, `key_version`) en lugar de las copias. Una sola implementación.
- Pruebas: `--confirmar-auto` con `NODE_ENV=production` se niega; un código incorrecto revierte el alta; el Admin creado puede entrar con un código generado por la prueba a partir del secreto.

### A3 · Confirmación del 2FA (problema 5)

- `confirmarConfiguracionTotp` responde `409 2FA_YA_ACTIVO` si el 2FA ya está activo (para cambiarlo está el reinicio con contraseña y código).
- La confirmación respeta `last_step`, igual que el ingreso.
- Prueba de ambos casos.

### A4 · Conexión a la base en scripts de administración (problema 6)

- Quitar la excepción por el nombre `postgres`. Los scripts aceptan una base no local solo con `--base-remota` explícito **y** `NODE_ENV=production`, y muestran a qué host y base se conectan antes de escribir (en modo interactivo piden confirmar escribiendo el nombre de la base).
- Pruebas: sin la bandera, una URL no local se niega; con la bandera, funciona.

### A5 · Auditoría de dependencias y Flutter (problemas 7 y 8)

- Listar en el resultado el aviso moderado de `pnpm audit --prod` (paquete, versión, ruta, si llega al código en ejecución). Si se corrige actualizando un paquete que ya está en el lockfile a un parche de la misma línea, **no hacerlo**: anotarlo como propuesta para que Luis lo autorice en la 039.
- Flutter: pruebas de `ACEPTAR_TERMINOS` en compra (muestra la casilla, reintenta con `aceptaTerminos: true`) y en el portal del repartidor.

## 3. Parte B · Ensayo de despliegue reproducible

### 3.1 Decisión

Lo que se ensaya en local debe ser exactamente lo que se ejecutará en el VPS. Por eso todo el ensayo queda en un solo script repetible, con salida en JSON, en lugar de comandos sueltos.

### 3.2 Alcance

1. `scripts/ensayo-docker.mjs` (Node, sin dependencias nuevas), que hace en orden y con un informe JSON en `.ayp-local/ensayo-docker/<fecha>.json`:
   1. `docker compose -f docker-compose.ensayo.yml --env-file .env.ensayo-produccion up -d --build` y espera a `/api/v1/salud/lista` a través de Caddy.
   2. `preparar-produccion.mjs --base-remota` y `crear-admin.mjs` dentro de `app1` (con `QATU_ADMIN_PASSWORD_FILE` y el primer código calculado por el script, permitido solo porque `.env.ensayo-produccion` usa `https://qatu.localhost`; si A2 lo impide, añadir una variable `QATU_ENSAYO_LOCAL=1` que el comprobador bloquea).
   3. La prueba de humo completa (punto 2).
   4. `pnpm run test:carga` apuntando a `https://qatu.localhost` (50 compradores simultáneos y 2 instancias), con p50, p95, errores y duplicados.
   5. Resistencia: detener `app1` durante 50 **compras completas** simultáneas (no solo peticiones de salud), con 0 duplicados, 0 perdidas y el número exacto de errores; `docker compose restart postgres` y tiempo hasta volver a 200; `docker stop app2` con pedidos en curso y tiempo de salida.
   6. Respaldo con `respaldo-programado.mjs` dentro del compose, restauración en una base nueva y comparación de conteos de **todas** las tablas principales (pedidos, comercios, productos, repartidores, administradores, auditoría).
   7. `docker compose down -v`, siempre, también si algo falla.
2. `tests/despliegue/humo.test.mjs` (solo con `QATU_ENSAYO_DOCKER=1`) contra Caddy:
   - Alta de comercio por los 5 pasos con aceptación de términos, carta importada desde CSV.
   - Alta de repartidor con el juego completo de documentos, aprobación y capacitación desde Admin con 2FA, aceptación de términos del repartidor.
   - Compra en efectivo de principio a fin (aceptación de términos del comprador, oferta al repartidor, entrega), un reporte de soporte y una cancelación.
   - Cabeceras HSTS, CSP y `X-Content-Type-Options`; cookies de sesión con `Secure` y `HttpOnly`.
   - Un `X-Forwarded-For` falsificado no cambia la IP que usa el límite (el 11.º intento desde el mismo cliente da 429 aunque cambie la cabecera).
   - `app1:3000` y `app2:3000` no responden desde el equipo.
   - `/prueba-error` da 404 y `/api/v1/metricas` sin token da 401.
3. Explicar la diferencia de tiempos entre local y Caddy (TLS, Docker en WSL 2, recursos asignados). Si el p95 por paso de compra pasa de 800 ms, perfilar y anotar la causa. No se exige una cifra, pero sí una explicación medida.
4. `sdd/operacion/despliegue-vps.md`: que el paso de ensayo en el VPS sea correr el mismo `scripts/ensayo-docker.mjs` con `.env.produccion` antes de abrir (sin `down -v` en producción: añadir `--conservar`).

## 4. Criterios de aceptación

1. `pnpm run typecheck` y `pnpm test` completos en verde, corridos después del último cambio, con los números exactos.
2. `036 AC-06/07` sube el juego completo y además comprueba el 409; `034 A1` ya no depende de una fecha fija; no quedan otras fechas fijas que caduquen.
3. `crear-admin.mjs` no acepta la contraseña por argumentos, no confirma solo en producción y usa una sola implementación de TOTP y cifrado.
4. Confirmar el 2FA con el 2FA ya activo da 409 y la confirmación respeta `last_step`.
5. Los scripts de administración solo tocan una base no local con `--base-remota` y en producción.
6. El aviso moderado del audit queda identificado y explicado.
7. Flutter tiene pruebas de `ACEPTAR_TERMINOS`.
8. `scripts/ensayo-docker.mjs` corre de principio a fin con un solo comando y deja su informe JSON.
9. La prueba de humo cubre comercio, repartidor, compra, soporte, cancelación, cabeceras, cookies, `X-Forwarded-For`, puertos cerrados, `/prueba-error` y métricas.
10. La caída de `app1` durante 50 compras completas no duplica ni pierde pedidos, y el respaldo se restaura con los mismos conteos en todas las tablas principales.
11. `test:carga` corrido contra Caddy y la diferencia con local explicada.
12. `despliegue-vps.md` usa el mismo script.

## 5. Verificación

- `pnpm run typecheck` sin errores.
- `pnpm test` completo sin fallos (una sola corrida final, después del último cambio).
- `pnpm run test:carga` local y contra Caddy, comparados con la 037.
- `node scripts/ensayo-docker.mjs` con su informe JSON.
- Respaldos locales (`ensayar-respaldo.mjs` y `respaldo-programado.mjs`) aprobados.
- `node scripts/comprobar-publicacion.mjs --env .env.example` y `--env .env.ensayo-produccion` con la lista de bloqueos.
- `pnpm audit --prod` completo en el informe.
- axe-core 0 infracciones a 360 y 412 px en las pantallas que cambien.
- 0 peticiones externas y 0 errores de consola en las E2E.
- `flutter analyze --no-pub` limpio y `flutter test --no-pub` en verde con las pruebas nuevas.
- Revisión de código y de seguridad (`crear-admin.mjs`, 2FA, scripts con base remota).

## 6. Formato del resultado (`planes/038-resultado.md`)

1. Resumen (empieza por "Fase cerrada" o "Fase NO cerrada") · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos, con la hora de la corrida final de `pnpm test`) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados.

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
