# Fase 040 · Correcciones de la 039 · Apagado y despliegue sin cortes · Piloto mínimo · Preparación del ensayo público gratis (todo en local)

Plan escrito por Claude el 16 dic 2026. Lo implementa Antigravity y deja el resultado en `planes/040-resultado.md` (formato del §6).

## 0. Reglas fijas y autorizaciones de esta fase

- Trabajo solo local en `F:\PROYECTOS\AYP`. Sin commits, push, publicación ni servicios externos.
- Sin descargas nuevas. Si `docker compose build` reinstala las dependencias del `pnpm-lock.yaml` dentro de la imagen, está permitido y se anota en el §8.
- Método SDD: expediente `specs/040-modo-piloto-y-despliegue-sin-cortes/`, acta en `sdd/evaluacion/`, `ESTADO_DEL_PROYECTO.md`, `sdd/actualizar-estado.ps1 -GuardarCorte` y `sdd/verificar.ps1`.
- Nunca debilitar, saltar ni borrar pruebas.
- **La fase solo se cierra con `pnpm test` completo en verde, corrido una vez después del último cambio de código**, y con `node scripts/ensayo-docker.mjs` en verde. Si no, el resumen empieza con "Fase NO cerrada".

## 1. Contexto

La 039 se revisó y **está cerrada**: 229/229, la prueba 029 completa los requisitos por la vía real sin tocar sus aserciones, la carga por Caddy con IP por comprador da 50/50 con p95 de 588 ms, la resistencia da 50/50 sin duplicados, y el script de ensayo ya no desactiva TLS. El ensayo encontró un problema real de concurrencia en la compra: `evaluarSaturacionSede` actualizaba `branches` dentro de la transacción del pedido y serializaba todas las compras de una sede. Sacarlo de la transacción es correcto. La saturación es un control suave, así que un pequeño exceso en una ráfaga no es grave.

Quedan 4 puntos, y uno es importante para operar:

| # | Problema | Dónde |
| --- | --- | --- |
| 1 | **Un despliegue normal cortaría pedidos.** La resistencia solo pasó después de cambiar a `docker compose stop -t 1 app1` (casi un corte en seco). Con la parada normal (SIGTERM), `app1` tardaba más de 10 s, retenía bloqueos de `carts` y las compras reintentadas en `app2` daban `statement_timeout`. La causa está en el apagado: al recibir SIGTERM, `src/lib/db.ts` espera el ciclo de fondo hasta 20 s, cierra el pool y hace `process.exit(0)`, pero **no deja de recibir peticiones ni espera las que están en curso**, y `/api/v1/salud` sigue respondiendo 200, así que Caddy le sigue enviando tráfico. Cada actualización del VPS cortaría compras | `src/lib/db.ts`, `src/avisos/ciclo.ts` |
| 2 | `evaluarSaturacionSede` corre después del `COMMIT` sin `try/catch`: si falla (por ejemplo, un `statement_timeout`), el comprador recibe un error **de un pedido que sí se creó**. Además, dos evaluaciones simultáneas pueden insertar dos veces el mismo evento `pausa_saturacion` o `saturacion_extra`, porque el `INSERT` no mira si el `UPDATE` cambió algo. No hay prueba de concurrencia de este arreglo | `src/compra-servidor/compras.ts:661`, `src/tiempos/saturacion.ts` |
| 3 | El pool subió a 30 conexiones por instancia sin una regla. Con 2 instancias, el respaldo y las conexiones de administración, se acerca al `max_connections` de 100 de PostgreSQL | `docker-compose.ensayo.yml`, `src/lib/db.ts` |
| 4 | `comprobar-publicacion.mjs` exige un proveedor real de pagos, comprobantes y push, y TLS en `DATABASE_URL` aunque PostgreSQL esté en la red interna del compose. Así no se puede abrir un piloto mínimo, que no necesita ninguno de esos tres (ver §3) | `scripts/comprobar-publicacion.mjs` |

## 2. Parte A · Correcciones

### A1 · Apagado ordenado de verdad

Al recibir SIGTERM, cada instancia debe hacer, en este orden:
1. Marcar "apagando". Desde ese momento, `/api/v1/salud` y `/api/v1/salud/lista` responden **503**, para que Caddy (que comprueba cada 2 s) deje de enviarle tráfico.
2. Seguir atendiendo durante un periodo de drenaje (`QATU_DRENAJE_MS`, 5 000 por defecto) las peticiones que todavía lleguen.
3. Detener el ciclo de fondo **sin esperar 20 s**: el trabajo en curso termina o suelta su lote (la cola de la 035 lo reintenta) en un máximo de 5 s.
4. Esperar a que terminen las peticiones en curso (contador de peticiones activas), con un máximo de 10 s.
5. Cerrar el servidor HTTP y el pool, y salir. Ninguna transacción queda abierta esperando.
- Revisar cómo maneja SIGTERM el servidor `standalone` de Next 16.5 y no pelear con su manejador (usar `NEXT_MANUAL_SIG_HANDLE` o el mecanismo que documente Next). Que haya un solo manejador y que quede explicado en el código.
- `stop_grace_period` de 30 s en el compose. El apagado completo debe tardar menos de 20 s.
- **Prueba en `ensayo-docker.mjs`:** volver a la parada **normal** (`docker compose stop app1`, sin `-t 1`) en medio de 50 compras con IP por comprador. Se espera 50 de 50 pedidos, 0 duplicados, `deltaOrders = 50`, a lo sumo un reintento con el mismo `intento` por compra, y el tiempo de apagado de `app1` en el informe. Se conserva también la prueba con `-t 1`, como caída abrupta.
- Prueba de integración: con "apagando" activo, la salud responde 503 y una petición en curso termina bien.

### A2 · Saturación fuera de la transacción, robusta

- La llamada después del `COMMIT` va en `try/catch`. Si falla, se registra (nivel `warn`, con la sede y el `X-Request-Id`), se suma a una métrica y se encola un trabajo `evaluar_saturacion` para reintentarlo. **El comprador recibe su pedido igual.**
- En `evaluarSaturacionSede`, los `INSERT` de eventos solo se hacen si el `UPDATE` correspondiente cambió una fila (`rowCount > 0`).
- Revisar la otra llamada, en `src/gestion/turno.ts:107` (dentro de la transacción del cambio de estado), y aplicar el mismo criterio si toca `branches` dentro de una transacción con otros bloqueos.
- **Pruebas:** 30 compras simultáneas en una sede con `capacity_active = 4`: todas terminan sin `statement_timeout` ni interbloqueo, la sede queda pausada por saturación y hay **un solo** evento `pausa_saturacion`. Si se fuerza un error en la evaluación, el pedido se crea y el comprador recibe 200.

### A3 · Tamaño del pool con regla

- Regla: `instancias × QATU_DB_POOL_MAX + 10 (respaldo y administración) ≤ max_connections − 10`. Con 2 instancias y el `max_connections` de 100 por defecto, el pool máximo es 40 por instancia. Usar **20 por instancia** como valor de producción. Reservar 30 solo para el ensayo de carga, y solo si sigue haciendo falta después de A1 y A2.
- `comprobar-publicacion.mjs` lee `QATU_INSTANCIAS` (2 por defecto) y `QATU_PG_MAX_CONNECTIONS` (100 por defecto) y bloquea si no se cumple la regla.
- Repetir la carga por Caddy con 20 por instancia y reportar el p95 (objetivo: ≤ 1 000 ms, igual que en la 039).

## 3. Parte B · Configuración del piloto mínimo

### 3.1 Decisión (tomada por Claude según cómo arrancan los locales)

En ciudades como Huamanga, el delivery local se paga sobre todo **en efectivo y con Yape o Plin directo al comercio**, y una pasarela, un PSE o la Play Store no hacen falta para validar el piloto con 15 a 25 comercios. Qatu Food abre así y suma cada proveedor cuando Luis lo contrate:

| Tema | Piloto | Cuándo cambia |
| --- | --- | --- |
| Pagos del comprador | Efectivo, Yape y Plin al comercio (ya existen). Sin pago con tarjeta en línea | Cuando Luis contrate una pasarela |
| Mensualidades de comercios | Efectivo, Yape, Plin o transferencia, registrados por Admin (ya existe). Sin pasarela | Igual |
| Comprobantes | Cada comercio emite los suyos, como hoy. La plataforma emite sus facturas de comisión y mensualidad desde el portal gratuito de SUNAT (SEE-SOL) fuera del sistema. Modo `manual`: el sistema guarda el número de comprobante que Admin escribe | Cuando Luis contrate un PSE |
| Push | Sin FCM: los repartidores trabajan con la app abierta durante el turno (como en el ensayo de la 029) y la web avisa con sonido y vibración. Modo `ninguno` | Cuando Luis cree el proyecto de Firebase (gratis) |
| Ingreso del comprador | Compra como invitado con su celular (ya existe). El ingreso con código (saldo, referidos, historial) queda **apagado** en el piloto, porque sin SMS o WhatsApp reales no hay cómo enviar el código | Cuando Luis tenga el proveedor de códigos |
| App | Web instalable para compradores. APK firmado instalado a mano (sin Play Store) para repartidores y comercios | Cuando Luis abra la cuenta de Play |

### 3.2 Alcance

1. **Modos del piloto en configuración:** `QATU_PROVEEDOR_PAGOS=ninguno`, `QATU_PROVEEDOR_COMPROBANTES=manual`, `QATU_PROVEEDOR_PUSH=ninguno` y `QATU_INGRESO_COMPRADOR=apagado`. Son distintos de `simulado`: no fingen nada, apagan la función y la interfaz no la muestra. `comprobar-publicacion.mjs` los acepta y deja de bloquear por esos tres proveedores. Sigue bloqueando `simulado` y cualquier proveedor no implementado. Pruebas de cada modo: la pantalla de pago no ofrece tarjeta, Admin registra un comprobante manual, la portada no ofrece "Ingresar", y saldo y referidos no aparecen.
2. **PostgreSQL con TLS dentro del compose:** el contenedor genera al iniciar un certificado propio si no existe (volumen aparte), arranca con `ssl=on`, y la app se conecta con `sslmode=require`. Así el comprobador queda satisfecho sin excepciones. PostgreSQL no publica puertos fuera del compose (comprobarlo en el ensayo).
3. **Despliegue sin cortes:** `scripts/desplegar.mjs` construye la imagen nueva, migra la base (las migraciones deben ser compatibles con la versión anterior durante el cambio), reemplaza `app1`, espera a que esté sana en Caddy, reemplaza `app2` y espera. Si una instancia no queda sana en 60 s, vuelve a la imagen anterior. Se ensaya en `ensayo-docker.mjs`: un despliegue con 50 compras en curso da 50 de 50 pedidos.
4. **APK firmado sin Play Store:** `scripts/firmar-apk.ps1` compila `flutter build apk --release` con `--dart-define=QATU_API=<url>` y firma con un keystore cuya ruta y claves se piden al ejecutar (nunca en el repositorio ni en el informe). En esta fase se prueba con un keystore de ensayo generado en `.ayp-local/` con `keytool` (ya instalado con el SDK de Java de Android) y se borra al terminar. Luis generará el definitivo y lo guardará fuera del equipo.
5. `.env.produccion.plantilla` con todas las variables del piloto mínimo, comentadas, sin valores secretos, y `sdd/operacion/despliegue-vps.md` actualizada con TLS de PostgreSQL, `desplegar.mjs` y la firma del APK.
6. **Reescribir `sdd/operacion/decisiones-pendientes.md`** en dos partes: "Para abrir el piloto" (datos legales, VPS y dominio, correo de atención, fecha, zona y comercios amigos, keystore) y "Después del piloto" (pasarela, PSE, Firebase, proveedor de códigos, Play Store, presupuesto de marketing), cada una con su opción recomendada, costo con fuente y fecha, y qué se activa al resolverla.

## 4. Criterios de aceptación

1. Con `docker compose stop app1` normal en medio de 50 compras: 50 de 50 pedidos, 0 duplicados, apagado en menos de 20 s, y la salud responde 503 mientras drena.
2. Un fallo en la evaluación de saturación no hace fallar un pedido creado; 30 compras simultáneas en una sede pequeña terminan sin interbloqueo y con un solo evento de pausa.
3. El comprobador aplica la regla del pool, y la carga por Caddy con 20 por instancia queda en p95 ≤ 1 000 ms o con la causa medida.
4. Los modos `ninguno`, `manual` y `apagado` funcionan, la interfaz no muestra lo apagado, y el comprobador los acepta, pero sigue bloqueando `simulado`.
5. PostgreSQL del compose usa TLS y la app se conecta con `sslmode=require`.
6. `desplegar.mjs` reemplaza las dos instancias con 50 compras en curso sin perder ni duplicar pedidos, y vuelve atrás si la nueva no queda sana.
7. `firmar-apk.ps1` produce un APK de release firmado con un keystore de ensayo, sin dejar claves en el repositorio.
8. Con un `.env` de ensayo que llena los datos legales con valores ficticios marcados "ENSAYO", el comprobador solo bloquea `QATU_URL_PUBLICA` (dirección del equipo) y los propios datos de ensayo.
9. `decisiones-pendientes.md` queda separado en "Para abrir el piloto" y "Después del piloto".
10. `pnpm run typecheck` y `pnpm test` completos en verde (una corrida final) y `ensayo-docker.mjs` en verde.

## 5. Verificación

- `pnpm run typecheck` sin errores.
- `pnpm test` completo, una corrida final con hora.
- `node scripts/ensayo-docker.mjs` completo (parada normal, parada abrupta, despliegue sin cortes, carga, respaldo) con su informe JSON y `docker compose down -v` al final.
- `pnpm run test:carga` local y por Caddy, comparados con la 039.
- Respaldos locales aprobados.
- `node scripts/comprobar-publicacion.mjs` con `.env.example`, `.env.ensayo-produccion` y `.env.produccion.plantilla` llenada con valores de ensayo.
- axe-core 0 infracciones a 360 y 412 px en las pantallas que cambian (pago sin tarjeta, portada sin "Ingresar", comprobante manual en Admin).
- 0 peticiones externas y 0 errores de consola.
- `flutter analyze --no-pub`, `flutter test --no-pub` y el APK de release firmado con el keystore de ensayo.
- Revisión de código y de seguridad (apagado, despliegue, TLS de PostgreSQL, manejo del keystore).

## 6. Formato del resultado (`planes/040-resultado.md`)

1. Resumen (empieza por "Fase cerrada" o "Fase NO cerrada") · 2. Tareas (tabla con evidencia) · 3. Pruebas (números exactos y hora de la corrida final de `pnpm test`) · 4. Archivos principales · 5. Desviaciones del plan · 6. Problemas abiertos · 7. Decisiones tomadas · 8. Datos descargados.

Si algo bloquea más de 15 minutos, anotarlo en "Problemas abiertos" y seguir con el resto.

---

## Adenda del 16 dic 2026 · Parte C · Ensayo público gratis en Ayacucho

Luis decidió no pagar un VPS todavía y abrir primero un **ensayo público** con comercios inventados en Huamanga, usando su dominio. Claude evaluó las opciones gratuitas (§C.1). Esta parte se hace **después** de las Partes A y B, en la misma fase, y entra en sus criterios de cierre.

### C.1 Decisión de alojamiento (verificada por Claude el 16 dic 2026)

| Opción | Límite gratis actual | ¿Sirve para Qatu Food? |
| --- | --- | --- |
| AWS Amplify (plan Basic) | 5 vCPU-hora de cómputo al mes, 1 GB de base, se pausa a los 7 días sin uso; código de servidor en funciones (sin procesos en segundo plano) | **No.** El ciclo de fondo (ofertas, cola, barridos, respaldos) no corre en funciones, y 5 vCPU-hora se acaban en días |
| Vercel Hobby | Solo uso personal no comercial | **No** (es un negocio) |
| Render gratis | 512 MB, se duerme a los 15 min, PostgreSQL gratis caduca a los 30 días | **No** |
| **Oracle Cloud Always Free** | VM Ampere A1 (ARM) con **2 OCPU y 12 GB** (bajó de 4 y 24 el 15 jun 2026), 200 GB de disco, en la región de origen. Puede reclamar instancias "ociosas" (p95 de CPU, red y memoria bajo 20 % durante 7 días) | **Sí.** Corre el mismo compose (Caddy, 2 instancias, PostgreSQL, respaldo). Pide tarjeta para verificar la cuenta, sin cobrar dentro de los límites |
| Túnel de Cloudflare desde la PC de Luis | Gratis, sin abrir puertos | **Respaldo** si Oracle no da capacidad: el sitio solo funciona con la PC encendida |

**Decisión:** Oracle Cloud Always Free, región de origen **Santiago** (si no hay capacidad A1, São Paulo), con el compose actual adaptado a ARM64. Como alternativa documentada, el túnel de Cloudflare desde la PC.

### C.2 Modo "ensayo público"

Un sitio público con comercios inventados no puede dejar que una persona real pida comida que nadie le va a llevar, ni guardar sus datos sin motivo.
- `QATU_ENSAYO_PUBLICO=1`:
  - Franja fija en todas las páginas, la app y los correos: "Sitio en ensayo: los comercios son ficticios y los pedidos no se entregan".
  - La compra exige un **código de invitación** (`QATU_CODIGO_INVITACION`, que Admin cambia desde el panel). Sin código, la pantalla de pago explica que es un ensayo cerrado. Límite de intentos del código por IP.
  - Comercios y repartidores con la marca `es_prueba` y la etiqueta "Comercio de prueba" visible.
  - Los pedidos del ensayo quedan marcados. `scripts/cerrar-ensayo-publico.mjs` borra pedidos, datos de contacto, soporte y lista de espera del ensayo (con confirmación y respaldo antes).
- `comprobar-publicacion.mjs`: acepta `QATU_ENSAYO_PUBLICO=1` (no es `QATU_DEMO`). Si `QATU_ENSAYO_PUBLICO` está apagado, **bloquea** mientras exista un comercio o repartidor `es_prueba`, para que el lanzamiento real no salga con datos inventados.
- `scripts/sembrar-ensayo-publico.mjs` crea, **por la vía real** (alta guiada e importador de carta), unos 8 comercios inventados dentro del polígono del piloto: pollería, caldos, pizzería, juguería, panadería, chicharronería, minimarket y menú del día. Los nombres deben ser **claramente inventados y no coincidir con negocios reales de Huamanga** (añadir "(prueba)"), con cartas de 10 a 20 platos a precios realistas de Ayacucho, sin fotos de terceros (usar ilustraciones planas generadas o iniciales). También crea 3 repartidores de prueba con documentos de ejemplo generados (imágenes con la palabra "MUESTRA"; nunca documentos reales).
- Los textos legales con los datos de Luis (RUC 10, su nombre como razón social, domicilio fiscal y correo) se llenan solo en el `.env` del servidor, nunca en el repositorio ni en el informe.
- **Pruebas:** sin código no hay compra; con código sí, y el pedido queda marcado; la franja aparece en todas las rutas públicas (E2E); el comprobador bloquea comercios `es_prueba` con el modo apagado; `cerrar-ensayo-publico.mjs` deja 0 datos personales del ensayo.

### C.3 ARM64 y recursos de 2 OCPU / 12 GB

- Construir la imagen también para `linux/arm64` con `docker buildx` (la emulación de Docker Desktop ya viene instalada; si hace falta bajar la imagen de `binfmt`, se permite y se anota en el §8). Levantar el compose en `arm64` emulado y correr al menos la prueba de humo de lectura. Confirmar que `sharp`, `pg` y los datos del mapa funcionan en ARM.
- Límites de memoria en el compose para la VM: cada app ≤ 1,5 GB, PostgreSQL ≤ 3 GB (`shared_buffers` 512 MB), Caddy y respaldo pequeños. En `ensayo-docker.mjs`, medir con `docker stats` el uso real en carga y dejarlo en el informe. El total debe caber holgado en 12 GB.
- Pool: con 2 instancias × 20 entra en la regla de A3.

### C.4 Guías (se escriben, no se ejecutan)

- `sdd/operacion/despliegue-oracle.md`, paso a paso para Luis: crear la cuenta (región de origen Santiago), VM `VM.Standard.A1.Flex` de 2 OCPU y 12 GB con Ubuntu 24.04 ARM, llave SSH, lista de seguridad solo con 22 (desde su IP), 80 y 443, **abrir también 80 y 443 en el `iptables` de la imagen de Ubuntu de Oracle** (viene cerrado por defecto), Docker, registro DNS `A` del dominio de Luis hacia la IP pública, Caddy con HTTPS automático, `.env.produccion` con `QATU_ENSAYO_PUBLICO=1`, `preparar-produccion.mjs`, `crear-admin.mjs`, `sembrar-ensayo-publico.mjs`, `ensayo-docker.mjs --conservar`, respaldo diario fuera de la VM, y qué hacer contra la reclamación por inactividad (pasar la cuenta a "Pay As You Go", que no cobra los recursos Always Free, o mantener uso real).
- `sdd/operacion/despliegue-tunel.md`: la alternativa con `cloudflared` como servicio en la PC de Luis, apuntando a Caddy, con la IP real del cliente desde `CF-Connecting-IP` y el cambio necesario en `QATU_PROXIES_CONFIABLES`.
- Correo de atención: recomendar reenvío gratis desde una dirección del dominio (por ejemplo, el reenvío de correo de Cloudflare) al correo personal de Luis.

### C.5 Criterios adicionales de aceptación

11. El modo ensayo público muestra la franja en todas las rutas, exige el código para comprar y marca los pedidos. El comprobador bloquea los comercios `es_prueba` cuando el modo está apagado, y `cerrar-ensayo-publico.mjs` borra los datos personales del ensayo.
12. `sembrar-ensayo-publico.mjs` crea los comercios y repartidores inventados por la vía real, con nombres que no coinciden con negocios reales.
13. La imagen arranca en `linux/arm64` (emulado) y pasa la prueba de humo de lectura. El uso de memoria medido cabe en 12 GB.
14. `despliegue-oracle.md` y `despliegue-tunel.md` quedan completas.

---

## Adenda 2 del 16 dic 2026 · Correcciones de la revisión y cierre de la 040

La revisión del código de la 040 encontró que las Partes A y B están bien (apagado con `NEXT_MANUAL_SIG_HANDLE`, saturación en `try/catch` con cola y métrica, regla del pool, modos del piloto, PostgreSQL con TLS). En la Parte C hay 3 defectos que se corrigen **antes** de terminar las verificaciones pendientes:

| # | Defecto | Corrección |
| --- | --- | --- |
| D1 | **El bloqueo de comercios de prueba nunca actúa desde la consola.** `comprobar()` solo bloquea `es_prueba` si recibe `opciones.comerciosPrueba`, pero la ejecución por consola llama `comprobar(leerEntorno(texto))` sin opciones. Solo funciona en la prueba | Con `--base` (o si `DATABASE_URL` del archivo es accesible y se pasa `--consultar-base`), el comprobador cuenta en la base los `merchants`, `delivery_riders` y `orders` con `es_prueba=true` y los pasa. `desplegar.mjs` y `ensayo-docker.mjs --conservar` lo corren siempre con la base. Si no puede consultar la base, **bloquea** con "no se pudo verificar datos de prueba" (no pasa en silencio). Prueba por consola, no solo de la función |
| D2 | **`cerrar-ensayo-publico.mjs` no cumple "0 datos personales".** Traga en silencio los errores de borrado (`borrarOpcional`), no hace respaldo antes, y deja cuentas y sesiones de compradores, códigos de ingreso, aceptaciones legales con celular, saldo, referidos, sellos, comprobantes, auditoría de lecturas y `rate_limits` | Respaldo con `respaldo-programado.mjs --solo-una-vez` antes de borrar (si falla, no borra). Sin `SAVEPOINT` que oculte errores: una tabla que no existe se comprueba antes con `to_regclass` y se reporta. Borrar también todo lo personal ligado a los pedidos de prueba o a los celulares que solo aparecen en ellos (cuentas, sesiones, códigos, `legal_acceptances` de compradores, saldo y lotes, referidos, sellos, comprobantes, lista de espera, `rate_limits`). La prueba busca después **todos** los celulares y nombres usados en el ensayo en todas las tablas con columnas de texto y exige 0 coincidencias |
| D3 | El límite del código de invitación cuenta **todos** los pedidos, no los fallos: un grupo de testers detrás del mismo NAT del operador móvil queda bloqueado tras 10 pedidos en 10 minutos. La comparación del código no es de tiempo constante | Contar solo los códigos fallidos (`registrarFalloUsuario`, como en el ingreso), 10 cada 10 minutos por IP y por dispositivo `qf_dev`. Comparar con `timingSafeEqual` sobre el hash. Prueba: 15 pedidos válidos seguidos desde la misma IP pasan; 11 códigos malos dan 429 |

### Verificaciones pendientes (bloqueadas por el disco `C:` lleno)

Antes de seguir, Luis libera espacio en `C:` o mueve el disco de Docker a `D:` (Docker Desktop, Configuración, Resources, Advanced, "Disk image location"). Después:
1. `pnpm run typecheck` y `pnpm test` completos tras las correcciones D1 a D3 (una corrida final).
2. `node scripts/ensayo-docker.mjs` completo, con la parada normal de `app1` (criterio 1), la parada abrupta, `desplegar.mjs` con 50 compras en curso (criterio 6) y la carga por Caddy con pool de 20 (criterio 3).
3. Compilación `linux/arm64` y prueba de humo de lectura emulada, con `docker stats` (criterio 13).
4. `scripts/firmar-apk.ps1` con keystore de ensayo, borrado al terminar (criterio 7).
5. Actualizar `planes/040-resultado.md` (resumen "Fase cerrada" o "Fase NO cerrada") y el cierre SDD.
