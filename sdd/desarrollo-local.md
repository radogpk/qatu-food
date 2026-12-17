# Entorno de desarrollo y demostración local

La demostración reúne la vitrina, las webs de los comercios, la gestión y un ensayo separado de reparto. La ruta `/api/v1/salud` ejecuta una consulta en PostgreSQL. Una respuesta HTTP 200 con `{"estado":"disponible"}` confirma la conexión. Un HTTP 503 indica que la conexión requiere atención. [Tareas de desarrollo](../specs/001-pedido-con-recojo/tasks.md) · [Estado del proyecto](../ESTADO_DEL_PROYECTO.md)

## Arranque habitual en Windows

Desde la raíz del proyecto, ejecutar una de las siguientes órdenes según la acción que se necesite. El primer arranque requiere dependencias instaladas, el clúster dedicado y `.env.local`; para prepararlos en otra copia ver «Primera instalación».

| Acción | Orden de PowerShell |
| --- | --- |
| Iniciar o comprobar la demostración | `pwsh -NoProfile -File ./scripts/servicio-local.ps1` |
| Reconstruir después de cambiar código y reiniciar | `pwsh -NoProfile -File ./scripts/servicio-local.ps1 -Recompilar` |
| Detener web y clúster local conservando los datos | `pwsh -NoProfile -File ./scripts/servicio-local.ps1 -Detener` |

Al iniciar una nueva instancia de la demostración, el script aplica las migraciones, importa los comercios ficticios y verifica la salud del proceso en loopback. Los registros están en `.ayp-local/demo.err.log`, `.ayp-local/demo.out.log` y `.ayp-local/postgres.log`. El puerto 3000 se reserva para un solo proceso. [Script de servicio](../scripts/servicio-local.ps1)

## Qué abrir y con qué cuenta

| Pantalla | Acceso y comprobación inicial |
| --- | --- |
| [Vitrina](http://127.0.0.1:3000/) | Un comprador invitado elige la sede y envía una compra para recojo. Consumir la vitrina da origen marketplace. |
| [Pollería](http://127.0.0.1:3000/tienda/polleria) y [pizzería](http://127.0.0.1:3000/tienda/pizzeria) | Comparar las dos webs exclusivas. El [enlace propio de la pollería](http://127.0.0.1:3000/r/polleria) inicia una compra directa. |
| [Panel](http://127.0.0.1:3000/gestion) | Dueño de A: `dueno.a`. Encargado de A: `encargado.a`. Cocina de A: `cocina.a`. Dueño de B: `dueno.b`. La clave de esas cuatro cuentas ficticias es `SoloLocal-001!`. |
| [Laboratorio de reparto](http://127.0.0.1:3000/ensayo/delivery) | Cotizar desde un canal y una sede. Para operar el turno, iniciar sesión en el panel y regresar al laboratorio. Dueño y encargado operan los viajes de su sede y el dueño registra cierres y ajustes. [Escenarios](investigacion/ensayo-tecnico-reparto.md) |

En el panel, cocina prepara y marca listo. El encargado recibe pedidos, gestiona su carta y confirma el cobro al recoger. El dueño puede revisar los saldos y la configuración de su comercio. Al pasar de A a B, cerrar sesión e ingresar con la otra cuenta. El cliente invitado usa el enlace de seguimiento privado que recibió al pedir.

## Herramientas de referencia

Entorno local de Windows con PowerShell, Node 24.16.0, pnpm 12.5.1 y los binarios de PostgreSQL 17.11 disponibles en el PATH. La aplicación usa Next.js 16.3.8, React 19.3.0, TypeScript 6.0.3 y el controlador pg 8.23.1. Las versiones están fijadas en el [manifiesto](../package.json) y el [archivo de dependencias](../pnpm-lock.yaml). La instalación en modo offline necesita que el almacén local de pnpm contenga las dependencias para esta plataforma.

## Primera instalación

Abrir PowerShell en la raíz del proyecto. Instalar las dependencias desde la caché. Si el clúster ya está creado, conservarlo incluso cuando falte `.env.local`. En una copia limpia, `initdb` pedirá elegir una contraseña de desarrollo. Si ya existía una configuración local, utilizar la clave prevista para este clúster.

```powershell
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:COREPACK_ENABLE_NETWORK = '0'
pnpm install --offline --frozen-lockfile
New-Item -ItemType Directory -Force -Path .ayp-local | Out-Null
if (-not (Test-Path -LiteralPath .ayp-local/pgdata/PG_VERSION)) {
    initdb -D .ayp-local/pgdata -U ayp_dev --encoding=UTF8 --locale=C --auth=scram-sha-256 -W
    if ($LASTEXITCODE -ne 0) { throw 'Revisar la inicialización del clúster.' }
}
pg_ctl -D .ayp-local/pgdata status
if ($LASTEXITCODE -eq 3) {
    pg_ctl -D .ayp-local/pgdata -l .ayp-local/postgres.log -o '-h 127.0.0.1 -p 55432' -w start
    if ($LASTEXITCODE -ne 0) { throw 'Revisar el registro de PostgreSQL.' }
}
$existeBase = psql -h 127.0.0.1 -p 55432 -U ayp_dev -W -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = 'ayp_dev'"
if ($LASTEXITCODE -ne 0) { throw 'Revisar el puerto y la contraseña del clúster.' }
if ($existeBase -ne '1') {
    createdb -h 127.0.0.1 -p 55432 -U ayp_dev -W ayp_dev
    if ($LASTEXITCODE -ne 0) { throw 'Revisar la creación de la base.' }
}
if (-not (Test-Path -LiteralPath .env.local)) {
    Copy-Item -LiteralPath .env.example -Destination .env.local
}
```

Si la plantilla acaba de copiarse, editar `.env.local` y reemplazar el marcador con la contraseña del clúster. Para una clave con caracteres reservados, codificar el segmento de contraseña para su uso en la URL. El usuario `ayp_dev` es el administrador de este clúster de ensayo. Los archivos `.ayp-local/` y `.env.local` contienen datos locales y están excluidos del control de versiones. Si el puerto está ocupado, elegir otro puerto libre y actualizarlo en `pg_ctl`, `psql`, `createdb` y `.env.local`.

## Desarrollo interactivo

Para trabajar con recarga de cambios, detener primero el servicio de demostración, iniciar la base con la orden `pg_ctl … start` del apartado anterior y mantener libre el puerto 3000. En una terminal de la raíz, preparar esquema y datos y ejecutar Next.js.

```powershell
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:COREPACK_ENABLE_NETWORK = '0'
pnpm run db:migrate
pnpm run db:seed
pnpm run dev
```

Abrir `http://127.0.0.1:3000/api/v1/salud` o consultar en otra terminal con `Invoke-RestMethod http://127.0.0.1:3000/api/v1/salud`. Los comandos `dev` y `start` escuchan en loopback. Para comprobar una compilación, detener el proceso de desarrollo con Ctrl+C y, desde la misma terminal, ejecutar lo siguiente.

```powershell
pnpm run typecheck
pnpm run build
pnpm run start
```

Al terminar, pulsar Ctrl+C en la terminal de Next.js. Para detener exclusivamente este clúster conservando su base, ejecutar `pg_ctl -D .ayp-local/pgdata -m fast -w stop`.

## Acceso móvil, migraciones y datos de prueba

La compra web tiene pruebas en Chromium con vista móvil de 360 píxeles y texto ampliado al 200%. Para comprobarla en Android físico por USB, con ADB y depuración autorizada, ejecutar `adb reverse tcp:3000 tcp:3000` y abrir la vitrina en el navegador del teléfono usando la misma URL de loopback. Para retirar el enlace, usar `adb reverse --remove tcp:3000`. Quedan pendientes la comprobación en teléfono físico y la escucha con su lector de pantalla. El cliente Flutter usa la misma API. Su compilación y sus pruebas de widgets requieren un SDK móvil local. [Guía de la app](../movil/README.md)

El importador utiliza las claves estables de comercio, sede, producto y usuario. `draft` crea o actualiza borradores. `seed` publica el archivo de prueba elegido y respeta los comercios ya publicados. Para preparar un tercer negocio con otra categoría, dominio, fotos y cuentas individuales, usar la [ficha de alta](../plantillas/Ficha_de_alta_de_comercio.md), el [JSON de muestra](../db/seed/comercios-demo.json) y los [casos de aceptación](../specs/001-pedido-con-recojo/aceptacion.md).

## Decisión de sesión para personal

El panel usa sesiones de servidor respaldadas por PostgreSQL. El navegador conserva un identificador aleatorio en una cookie `HttpOnly` con `SameSite=Lax` y `Secure` al servir por HTTPS. El servidor conserva la huella de ese identificador, su vigencia y el vínculo con el usuario. Cada operación comprueba los permisos de comercio y sede. Cerrar sesión revoca el acceso. El comprador invitado conserva un acceso de seguimiento independiente.

## Evidencia del 19 de noviembre de 2026, hora de Lima

| Comprobación técnica | Resultado observado |
| --- | --- |
| Instalación limpia con el archivo de dependencias en otra carpeta vacía | `pnpm install --offline --frozen-lockfile` reutilizó 42 paquetes, descargó 0 y terminó correctamente. |
| Clúster dedicado y consulta SQL | PostgreSQL 17.11 respondió desde `127.0.0.1:55432`, base `ayp_dev`. |
| TypeScript y compilación | `pnpm run typecheck` y `pnpm run build` devolvieron código 0. Next.js registró `/api/v1/salud` como ruta dinámica. |
| Aplicación compilada | `pnpm run start` atendió en `127.0.0.1:3000`. La misma petición devolvió 200 con la base activa, 503 al detener el clúster y 200 al volver a arrancarlo. |
| Al cerrar el ensayo | Aplicación y PostgreSQL detenidos. El clúster local y la configuración quedaron listos para retomar. |

Este fue el corte de infraestructura de T001. Para repetir las pruebas actuales, con el clúster levantado, ejecutar `pnpm run test`; usa bases temporales y un navegador local. El [estado del proyecto](../ESTADO_DEL_PROYECTO.md) conserva el último corte técnico y las comprobaciones pendientes.

## Despacho, liquidación y caja

Tras aplicar las migraciones, la [guía de turno](../README.md) permite probar un pedido desde el carrito, la preparación y el despacho hasta la constancia del dueño. El [procedimiento de cobertura](../specs/002-despacho-local/plan.md) permite activar una sede y un segundo aliado con tarifas propias. El fundador consulta la [caja por periodo](operacion/caja-de-la-plataforma.md) y la [evaluación del corredor](operacion/evaluar-corredor.md) desde PowerShell con la base local.

## Renombrar carpeta y base (opcional)

Desde la entrega 027 el nombre definitivo es **Qatu Food**. La carpeta `F:\PROYECTOS\AYP`, el clúster `ayp_dev`, el rol `ayp_dev`, los nombres de tablas y las tareas de VS Code conservan el nombre anterior: no afectan a lo que ve el comprador y cambiarlos no es necesario para operar. Si el fundador decide renombrarlos, hacerlo en una sesión aparte y en este orden:

1. Cerrar VS Code, el servidor (`scripts/servicio-local.ps1`), Flutter y cualquier terminal abierta en la carpeta.
2. Copia de seguridad: `pg_dump` de `ayp_dev` a `.ayp-local/respaldo-antes-de-renombrar.sql` y copia de la carpeta completa a otra unidad.
3. Base de datos (opcional): con el superusuario local, `ALTER DATABASE ayp_dev RENAME TO qatu_dev;` y, si se quiere, `ALTER ROLE ayp_dev RENAME TO qatu_dev;` con una nueva clave (`ALTER ROLE qatu_dev PASSWORD '…'`). Actualizar `DATABASE_URL` en `.env.local` y la cadena de `scripts/db.mjs` (`localConnection`).
4. Carpeta: renombrar `F:\PROYECTOS\AYP` a `F:\PROYECTOS\QatuFood` con el explorador. Volver a abrirla en VS Code; Claude guarda su memoria por ruta, así que la memoria del proyecto empezará vacía en la nueva ruta (copiar `C:\Users\<usuario>\.claude\projects\F--PROYECTOS-AYP\memory\` a la carpeta equivalente nueva).
5. Comprobar: `pnpm run db:migrate`, `powershell -NoProfile -ExecutionPolicy Bypass -File ./sdd/verificar.ps1` y la suite completa (`scripts/verificacion-completa.sh`).
6. Las rutas `.ayp-local/` y los nombres de tareas «AYP · …» pueden quedar como están; renombrarlos exige cambiar los scripts que los usan.

Variables de entorno: usar `QATU_*`. Los nombres `AYP_*` se leen como alias temporal (`src/lib/entorno.ts`); retirar el alias cuando ningún `.env` los use.
