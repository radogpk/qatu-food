# Fase 037 · Correcciones de la 036 · Ensayo completo de despliegue con Docker y Caddy (todo en local)

Plan escrito por Claude el 16 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/037-resultado.md` (formato del §6).

## 0. Reglas fijas y autorizaciones de esta fase

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos (SMS, WhatsApp, correo, push real, pasarelas, analítica, OSE/PSE, servidores en la nube, dominios).
- **Descarga autorizada por Luis al pegar el prompt de esta fase (solo para la Parte B):**
  - Docker Desktop para Windows (última versión estable) y, si lo pide, el componente WSL 2 de Microsoft.
  - Las imágenes que ya usan `Dockerfile` y `docker-compose.ensayo.yml`: `node:24-slim`, `postgres:17` y `caddy:2-alpine`, desde Docker Hub.
  - Las dependencias que `pnpm install --frozen-lockfile` resuelva dentro de la imagen (mismas versiones del `pnpm-lock.yaml`, nada nuevo).
  - Ninguna otra descarga. Si la instalación de Docker exige reiniciar Windows o activar la virtualización en la BIOS, se anota en "Problemas abiertos", se avisa a Luis y se sigue con la Parte A.
- Cada descarga se anota con nombre, versión y tamaño en el §8 del resultado.
- Método SDD: expediente `specs/037-correcciones-y-ensayo-docker/`, acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas. La única prueba antigua que cambia es `010 T003`, y solo como se indica en A5 (cambio de especificación, no de exigencia). Datos de ensayo ficticios. La demo no llega a producción.

## 1. Contexto

La 036 se revisó en código. Está bien: la clave de límite ya no se comparte (`qf_dev` o balde global 50×), los límites por celular y por pedido, la actualización a `next@16.5.1` con `pnpm audit --prod` limpio, la zona del piloto validada en el servidor (`FUERA_DE_ZONA_PILOTO` en `compras.ts`), el importador CSV/XLSX sin dependencias nuevas, el filtro de ofertas por documentos y capacitación en `asignacion.ts`, el TOTP RFC 6238, el cifrado AES-256-GCM y las guías. Los ajustes a las pruebas (`x-qf-device` y fecha dinámica en `mapa-rutas`, filtro del error #441 solo en `/prueba-error`) son legítimos.

Quedan defectos que hay que cerrar antes de publicar. Tres son de seguridad y afectan criterios que se dieron por cumplidos (10, 6 y el borrado a 30 días del B3):

| # | Defecto | Dónde |
| --- | --- | --- |
| 1 | **El 2FA de Admin no es obligatorio.** Si un Admin no lo configuró, entra solo con contraseña (`verificarTotpORecuperacion` devuelve `true` si no hay `admin_totp`). Además, cualquiera con la cookie de sesión puede volver a configurar el 2FA (`POST /seguridad/2fa`) y llevarse un secreto y códigos nuevos sin dar la contraseña ni el código actual. El secreto queda activo sin confirmar, un código TOTP se puede reusar dentro de su ventana y no hay límite por usuario en el ingreso de Admin | `src/gestion/totp.ts`, `src/app/api/v1/admin/[...ruta]/route.ts` |
| 2 | **Un código de recuperación puede servir dos veces** si llegan dos peticiones a la vez: el `UPDATE ... WHERE id=(SELECT ... used_at IS NULL)` no vuelve a comprobar `used_at` tras el bloqueo de fila. Además tienen solo 32 bits | `src/gestion/totp.ts` |
| 3 | **Los repartidores nuevos nacen aprobados.** `039-piloto.sql` pone `DEFAULT 'aprobado'` en `docs_status` y `DEFAULT true` en `training_completed`, así que un repartidor creado desde Admin (`repartidores.ts`) recibe ofertas sin documentos ni capacitación | `db/migrations/039-piloto.sql`, `src/despacho/repartidores.ts` |
| 4 | **Admin puede aprobar un repartidor sin documentos completos** (aprueba aunque solo haya subido la foto) | `revisarDocumentosRepartidor` |
| 5 | **El borrado a 30 días nunca corre**: `depurarDocumentosRechazadosVencidos` no se llama desde ningún lado | `src/piloto/repartidores-docs.ts`, `src/avisos/ciclo.ts` |
| 6 | **La clave de documentos tiene respaldo fijo en el código** (`qatu-clave-documentos-local-036` o `QATU_PASARELA_SECRETO`) y `comprobar-publicacion.mjs` no exige `QATU_CLAVE_DOCUMENTOS`. También cifra los secretos TOTP. No se registra quién abre un documento personal | `repartidores-docs.ts`, `crear-admin.mjs`, `comprobar-publicacion.mjs` |
| 7 | **La aceptación legal no se exige ni está ligada a nadie.** `POST /api/v1/legales` acepta cualquier `actorRef` y cualquier `version` sin sesión; `GET` muestra el estado de terceros; ninguna compra, ingreso de repartidor ni panel de comercio pide aceptar de nuevo cuando cambia `VERSION_LEGAL` | `src/app/api/v1/legales/route.ts`, `src/piloto/legales.ts` |
| 8 | **El límite por usuario en el ingreso (35 cada 10 min) no protege**: el límite por IP (30 por minuto) salta antes, y con IP rotada permite unos 5 000 intentos al día por cuenta. Se subió para no tocar `010 T003` | `gestion/[...ruta]`, `operador/[...ruta]` |
| 9 | `preparar-produccion.mjs` solo busca comercios y pedidos de demo; no detecta repartidores, personal ni cuentas de la semilla con claves conocidas | `scripts/preparar-produccion.mjs` |
| 10 | `docker-compose.ensayo.yml` publica `app1` y `app2` en los puertos 3001 y 3002. En un servidor, eso deja entrar sin pasar por Caddy y falsificar `X-Forwarded-For` | `docker-compose.ensayo.yml` |
| 11 | `decisiones-pendientes.md` recomienda Hetzner o DigitalOcean en São Paulo o Santiago, pero ninguno tiene centros de datos en Sudamérica. Los costos no citan fuente | `sdd/operacion/decisiones-pendientes.md` |

Docker no estaba instalado, así que nada del despliegue se probó de verdad. Esta fase lo ensaya completo en el equipo de Luis. La publicación real pasa a la 038, cuando Luis haya resuelto `decisiones-pendientes.md`.

## 2. Parte A · Correcciones de la 036 (obligatorias, primero)

### A1 · 2FA obligatorio y seguro para Admin (defectos 1 y 2)

- **Obligatorio:** un Admin sin 2FA confirmado solo puede usar las rutas de configurar y confirmar el 2FA y cerrar sesión. Todo lo demás responde `403` con `code: "CONFIGURA_2FA"`, y el panel muestra directamente la pantalla de configuración. Se aplica siempre (no solo en producción), salvo en la entrada de demo con `QATU_DEMO=1`, que ya bloquea el comprobador.
- **Alta en dos pasos:** `POST /seguridad/2fa` genera un secreto **pendiente** (`enabled=false`) y devuelve el QR (`otpauth://`) y el secreto. `POST /seguridad/2fa/confirmar` con un código válido lo activa y solo entonces entrega los códigos de recuperación.
- **Cambio o reinicio del 2FA:** exige contraseña actual **y** un código TOTP válido o uno de recuperación. Se registra en la auditoría.
- **Sin repetición:** guardar en `admin_totp` el último paso usado (`last_step`) y rechazar un código de ese paso o de uno anterior.
- **Códigos de recuperación:** 10, de 10 caracteres base32 en dos grupos (`XXXXX-XXXXX`, unos 50 bits), guardados con HMAC-SHA256 usando la clave de documentos (no SHA-256 sin clave). Se consumen con una sola sentencia atómica: `UPDATE admin_recovery_codes SET used_at=now() WHERE login=$1 AND code_hash=$2 AND used_at IS NULL RETURNING id`.
- **Límite por usuario en el ingreso de Admin:** 5 fallos cada 15 minutos (contraseña o código), con el mismo criterio de A5.
- `crear-admin.mjs` crea el Admin con el 2FA ya confirmado (pide el primer código en la consola) y muestra los códigos de recuperación una sola vez.
- **Pruebas:** un Admin sin 2FA no puede listar comercios (403 `CONFIGURA_2FA`); el secreto no confirmado no sirve para entrar; reiniciar el 2FA solo con la cookie da 403; el mismo código TOTP no sirve dos veces; **dos peticiones simultáneas con el mismo código de recuperación: exactamente una entra** (repetir 20 veces); el 6.º fallo seguido del mismo Admin da 429 desde otra IP.

### A2 · Repartidores: estado inicial, aprobación completa y borrado a 30 días (defectos 3, 4 y 5)

- Migración `040-correcciones-piloto.sql`: `docs_status` pasa a `DEFAULT 'pendiente'` y `training_completed` a `DEFAULT false` (con `training_checklist` en falso). Los repartidores ya existentes conservan su estado actual; la migración no los toca.
- `REPARTIDORES_DEMO` (semilla) y `ensayar-carga.mjs` ponen de forma explícita `docs_status='aprobado'` y `training_completed=true`, para que sus pruebas sigan probando lo mismo.
- **Juego completo de documentos para aprobar:** `dni`, `foto` y, si el vehículo es motorizado, `licencia`, `soat` y `tarjeta_propiedad`. Si falta alguno, `409 DOCUMENTOS_INCOMPLETOS` con la lista. Se registra en la auditoría quién aprobó o rechazó.
- **Borrado programado:** `depurar_documentos` como trabajo del barrido periódico (con el líder de la 035), una vez por hora. Además, los documentos de un repartidor dado de baja se marcan para borrar a los 30 días.
- **Pruebas:** un repartidor creado desde Admin no recibe ofertas; aprobar con solo la foto da 409; un documento rechazado con `delete_after` vencido desaparece tras correr el barrido.

### A3 · Clave de documentos y auditoría de acceso (defecto 6)

- Sin respaldo fijo: si falta `QATU_CLAVE_DOCUMENTOS` y `NODE_ENV=production`, subir o leer un documento o un secreto TOTP lanza un error claro. En desarrollo y pruebas se mantiene una clave local, con una advertencia en el registro.
- `comprobar-publicacion.mjs` bloquea si `QATU_CLAVE_DOCUMENTOS` falta, tiene menos de 32 caracteres o es igual a `QATU_PASARELA_SECRETO`.
- Columna `key_version` en `driver_documents` y `admin_totp` (empieza en 1) y `scripts/rotar-clave-documentos.mjs` que vuelve a cifrar con `QATU_CLAVE_DOCUMENTOS_NUEVA`, en una transacción, con prueba.
- Cada lectura de un documento personal se registra en la auditoría (Admin, repartidor, tipo, hora), sin guardar el contenido.

### A4 · Aceptación legal ligada a la sesión y exigida (defecto 7)

- La versión la fija siempre el servidor (`VERSION_LEGAL`); se ignora cualquier `version` enviada.
- **Comprador:** la compra exige `aceptaTerminos: true` la primera vez y cada vez que cambie la versión. Se guarda la aceptación con el celular verificado del comprador y el número de pedido. Si no aceptó la versión vigente, la compra responde `409 ACEPTAR_TERMINOS` y la pantalla de pago muestra la casilla con enlaces a Términos y Privacidad.
- **Repartidor:** al ingresar con una versión nueva, la app y la web muestran los términos para repartidores; sin aceptarlos no recibe ofertas (mismo filtro que documentos y capacitación).
- **Comercio:** el panel muestra un aviso que bloquea publicar cambios de carta hasta aceptar los términos para comercios vigentes. La aceptación queda con la sesión del dueño.
- `POST /api/v1/legales` solo registra la aceptación del titular de la sesión activa (comprador, personal o repartidor). `GET` sin sesión devuelve solo los textos y la versión, nunca el estado de otra persona.
- **Pruebas:** subir `VERSION_LEGAL` en la prueba hace que la compra pida aceptar de nuevo; un `POST` sin sesión o con `actorRef` ajeno da 401/403; un repartidor sin aceptar no recibe ofertas.

### A5 · Límite por usuario en el ingreso (defecto 8)

- Gestión, repartidor y Admin cuentan solo los **fallos** por usuario: 10 cada 15 minutos para comercio y repartidor, 5 para Admin. Un ingreso correcto reinicia el contador. Al pasar el tope, el usuario espera aunque cambie de IP y aunque la contraseña sea correcta.
- **Cambio de especificación en `010 T003`:** la prueba sigue haciendo 30 fallos desde una IP y exigiendo 429 en el 31.º, pero la parte "sin afectar a otros" se comprueba con **otro usuario** desde otra IP (debe dar 200). Se agrega una prueba nueva: tras 10 fallos, el mismo usuario recibe 429 desde una IP distinta incluso con la clave correcta. Anotarlo en "Desviaciones" con el motivo.

### A6 · `preparar-produccion.mjs` más estricto (defecto 9)

- Se niega a correr si encuentra repartidores de `REPARTIDORES_DEMO`, personal o administradores con logins de la semilla, cualquier Admin ya creado, códigos de ingreso pendientes, o si `QATU_PRUEBAS_URL` o `QATU_RELOJ_PRUEBA` están definidos.
- Prueba con cada caso.

### A7 · Compose sin puertos directos y documento de decisiones corregido (defectos 10 y 11)

- `app1` y `app2` dejan de publicar puertos. Solo Caddy expone 80 y 443. Si hace falta entrar directo para depurar, un `docker-compose.depurar.yml` aparte, documentado como solo local.
- `decisiones-pendientes.md`: cambiar la recomendación de hosting a proveedores con región en Sudamérica (Vultr Santiago o São Paulo, AWS Lightsail São Paulo, Oracle Cloud Santiago o São Paulo). Recomendación de Claude: **Vultr Santiago**, por cercanía a Lima y precio por hora sin contrato. Cada costo con enlace a la página oficial y fecha de consulta, o marcado "a confirmar al contratar". Para Culqi, citar su tarifario público vigente.

## 3. Parte B · Ensayo completo de despliegue con Docker (en el equipo de Luis)

### 3.1 Decisiones

| Tema | Práctica habitual | Decisión Qatu Food |
| --- | --- | --- |
| Dónde ensayar | Un entorno igual al de producción antes de abrir | Docker Desktop en el equipo de Luis con el mismo `Dockerfile` y compose que irán al VPS. Nada sale a internet salvo las descargas autorizadas |
| HTTPS en el ensayo | Certificados reales solo con dominio | Caddy con `tls internal` en `https://qatu.localhost` (archivo `Caddyfile.ensayo-https`). Las pruebas confían en la CA local de Caddy solo dentro del ensayo. El `Caddyfile` de producción queda escrito con el dominio como variable, sin ejecutarse |
| Entorno | Un archivo de entorno por ambiente | `.env.ensayo-produccion` con `NODE_ENV=production`, `QATU_PROXIES_CONFIABLES=1`, secretos nuevos generados en el momento y datos legales ficticios marcados "ENSAYO". No se copia a ninguna parte ni se guarda en el informe |
| Base limpia | Nunca datos de demo | `preparar-produccion.mjs` y `crear-admin.mjs` corren **dentro** del contenedor contra el PostgreSQL del compose. Para las pruebas de humo se crean un comercio, una carta y un repartidor por la vía real (alta guiada, alta de repartidor y aprobación en Admin con 2FA) |

### 3.2 Alcance

1. Instalar Docker Desktop y comprobar `docker version` y `docker compose version`.
2. `docker compose -f docker-compose.ensayo.yml build` y `up -d` con 2 instancias, PostgreSQL 17 y Caddy. Anotar el tamaño de la imagen y el tiempo de construcción.
3. `node scripts/comprobar-publicacion.mjs --env .env.ensayo-produccion`: los únicos bloqueos permitidos son los de proveedores reales (SMS o WhatsApp, correo, push, pasarela, comprobantes), porque dependen de la 038. Listar los que queden.
4. Prueba de humo `tests/despliegue/humo.test.mjs` (solo corre con `QATU_ENSAYO_DOCKER=1`, fuera de `pnpm test`) contra `https://qatu.localhost`:
   - Alta de comercio por los 5 pasos, aprobación de repartidor con 2FA, compra en efectivo de inicio a fin con la oferta al repartidor, soporte y cancelación.
   - Cabeceras: HSTS, CSP, `X-Content-Type-Options`; cookies de sesión con `Secure` y `HttpOnly`.
   - `X-Forwarded-For` falsificado por el cliente no cambia la IP que ve el límite (Caddy la reemplaza). No hay acceso a `app1` ni `app2` desde el equipo sin pasar por Caddy.
   - `/prueba-error` responde 404. `/api/v1/metricas` sin token responde 401.
5. **Resistencia:**
   - Detener `app1` en medio de 50 compradores simultáneos a través de Caddy: 0 pedidos duplicados, 0 perdidos y, como mucho, errores aislados durante el cambio, con el número exacto reportado.
   - `docker compose restart postgres`: la app se recupera sola y `/api/v1/salud/lista` vuelve a 200.
   - `docker stop` (SIGTERM) en una instancia con pedidos en curso: termina lo pendiente y sale en menos de 30 s.
6. `pnpm run test:carga` contra Caddy (50 compradores y 2 instancias reales), comparado con la 036.
7. Respaldo desde el contenedor con `respaldo-programado.mjs` y restauración en un PostgreSQL nuevo del compose, con conteo de filas igual.
8. Actualizar `sdd/operacion/despliegue-vps.md` con los comandos exactos que funcionaron, los tiempos y los problemas encontrados, para que la 038 sea copiar y ejecutar en el VPS.
9. `docker compose down -v` al final, sin dejar contenedores ni volúmenes de ensayo.
10. **Fuera de alcance:** contratar VPS o dominio, conectar proveedores, firmar el APK para la tienda y publicar. Eso es la 038.

## 4. Criterios de aceptación

1. Un Admin sin 2FA confirmado no puede usar el panel; el 2FA no se puede reiniciar solo con la cookie; un código TOTP no sirve dos veces.
2. Un código de recuperación usado a la vez por dos peticiones solo deja entrar a una (20 de 20 repeticiones).
3. Un repartidor nuevo nace pendiente y sin capacitación, y no recibe ofertas; aprobar con documentos incompletos da 409.
4. Los documentos rechazados se borran solos a los 30 días por el barrido.
5. Sin `QATU_CLAVE_DOCUMENTOS` en producción no se cifra ni se descifra nada, el comprobador lo bloquea y cada lectura de un documento queda en la auditoría.
6. La compra, el repartidor y el comercio deben aceptar la versión legal vigente; la aceptación solo se registra para el titular de la sesión.
7. Tras 10 fallos (5 en Admin) el usuario queda limitado aunque cambie de IP; `010 T003` se ajusta solo como dice A5.
8. `preparar-produccion.mjs` se niega con cualquier dato o cuenta de demo.
9. El compose no publica puertos de la app y `decisiones-pendientes.md` queda corregido con fuentes.
10. El ensayo con Docker levanta 2 instancias, PostgreSQL y Caddy con HTTPS local, y pasa la prueba de humo (o queda anotado el motivo si Docker no se pudo instalar).
11. La caída de una instancia en plena carga no duplica ni pierde pedidos, y el respaldo se restaura en una base nueva.
12. `despliegue-vps.md` queda con los comandos comprobados en el ensayo.

## 5. Verificación (igual que las fases anteriores)

- `pnpm run typecheck` sin errores.
- `pnpm test` completo (integración + build + e2e) sin fallos, con pruebas nuevas para A1 a A6.
- `pnpm run test:carga` local y a través de Caddy, con p50, p95, errores y duplicados, comparados con la 036.
- Respaldos (`ensayar-respaldo.mjs` y `respaldo-programado.mjs`) aprobados, en local y en el contenedor.
- `node scripts/comprobar-publicacion.mjs --env .env.example` y `--env .env.ensayo-produccion` con la lista de bloqueos.
- `pnpm audit --prod` en el informe.
- axe-core 0 infracciones a 360 y 412 px en la configuración y confirmación del 2FA, la aceptación de términos en el pago y el aviso legal del panel de comercio.
- 0 peticiones externas y 0 errores de consola en las pruebas e2e.
- Capturas 412×915: `037-admin-configura-2fa.png`, `037-admin-codigos-recuperacion.png`, `037-aceptar-terminos.png`, `037-documentos-incompletos.png`, `037-ensayo-docker.png` (navegador en `https://qatu.localhost`); actualizar `galeria.html`.
- `flutter analyze --no-pub` limpio y `flutter test --no-pub` en verde (la app debe manejar `ACEPTAR_TERMINOS` del repartidor).
- Revisión de código y de seguridad (2FA, códigos de recuperación, cifrado, aceptación legal, compose).

## 6. Formato del resultado (`planes/037-resultado.md`)

1. Resumen · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados (Docker Desktop, WSL e imágenes, con versión y tamaño).

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.
