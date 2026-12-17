# App de compradores de Qatu Food

Identificador `pe.qatu.food` en Android e iOS y paquete Dart `qatu_food` (027). Firma: solo depuración; la firma de tienda espera la clave del fundador. Las variables `--dart-define` se llaman `QATU_API` y `QATU_RUTA_INICIAL` (aceptan `AYP_*` como alias temporal).

Cliente de ensayo en Flutter y Dart para Android e iOS. La vitrina, la carta y el carrito permiten elegir recojo o cotizar delivery con la zona, la franja y la dirección de la revisión aceptada. El seguimiento privado muestra la modalidad, el total y el estado del reparto. El servidor determina el origen a partir de la entrada de la web propia o la vitrina. [Decisión de arquitectura](../sdd/arquitectura/app-movil.md) · [Especificación móvil](../specs/004-compradores-movil/spec.md)

## Qué se puede comprobar en este equipo

Con PostgreSQL local iniciado y la aplicación web compilada, desde la raíz del proyecto:

```powershell
node --env-file=.env.local tests/e2e/ejecutar.mjs tests/e2e/contrato-movil.test.mjs
```

El ensayo usa un servidor loopback y una base temporal independiente. Comprueba tanto el recojo como la contraentrega con origen directo y marketplace, revisión, recuperación y seguimiento. La [prueba HTTP](../tests/e2e/contrato-movil.test.mjs) usa los campos que consume Dart. Las pruebas nativas requieren el SDK.

La [vitrina web](http://127.0.0.1:3000/) también tiene manifiesto, iconos y apertura como aplicación web desde un navegador compatible. Al desconectarse muestra cómo volver al catálogo. Todos los envíos de pedidos y consultas privadas requieren conexión con el servidor local. [Prueba de instalación web y desconexión](../tests/e2e/vitrina-instalable.test.mjs)

En el equipo de preparación están el SDK de Android y Flutter 3.50.2 con Dart 3.14.2 en `F:\herramientas\flutter`. El 7 de diciembre de 2026 `flutter analyze` no encontró problemas y `flutter test` pasó 17 de 17. La compilación de iOS requiere macOS y Xcode. [Pruebas del cliente](test/compra_test.dart)

## Preparar las plataformas con SDK disponible

Usar una copia local de Flutter estable que incluya Dart 3.4 o superior y menos de 4, las plantillas y los artefactos precargados para el sistema elegido. También hacen falta los paquetes de prueba del SDK, Gradle/Android SDK para Android o Xcode para iOS. Trabajar sin conexión y con datos ficticios.

1. Desde la raíz, ejecutar `pwsh -NoProfile -File ./movil/preparar.ps1`. Puede indicarse la carpeta ya instalada con `-FlutterSdk 'RUTA_LOCAL'`. El script comprueba Dart y la herramienta almacenados en el SDK, genera una plantilla sin resolver paquetes y añade `android/` e `ios/` cuando falten. Conserva los archivos de `lib/` y `test/`. La plantilla intermedia se guarda en `movil/.dart_tool/`.
2. Desde `movil/`, ejecutar `flutter pub get --offline`, `flutter analyze --no-pub` y `flutter test --no-pub`. Registrar versión del SDK, dispositivo y resultados en el [estado del proyecto](../ESTADO_DEL_PROYECTO.md).
3. Con la web y PostgreSQL iniciados, comprobar en el equipo `http://127.0.0.1:3000/api/v1/salud`. En Android, con un emulador o un teléfono local conectado por USB y con depuración autorizada, ejecutar `adb reverse tcp:3000 tcp:3000`. Elegir el dispositivo con `flutter devices` y ejecutar `flutter run --debug --no-pub -d ID_DEL_DISPOSITIVO` con las herramientas y dependencias locales ya preparadas. Al cerrar la sesión USB, usar `adb reverse --remove tcp:3000`.
4. En un Mac con el simulador de iOS y el backend ejecutándose en el mismo equipo, usar la misma URL de loopback. Con un iPhone físico, `127.0.0.1` identifica el propio teléfono; la prueba de este repositorio se plantea en simulador iOS. Registrar la validación en hardware por separado cuando exista acceso local autorizado.

El cliente dirige HTTP a loopback, evita proxies y rechaza redirecciones automáticas. La plantilla instala una excepción de red local y un esquema de apertura `ayp-local` en las configuraciones **Debug**. Los dominios de distribución, la firma y las tiendas requieren su propia etapa.

## Ver la app rápido en VS Code (sin emulador)

Desde el 7 dic 2026 (026) la app también corre en el navegador y en Windows. Su nombre visible («Qatu Food») sale de [`marca.json`](../marca.json) vía `node scripts/aplicar-marca.mjs`. Es la forma más rápida de revisar pantallas con recarga en caliente; el emulador Android queda para probar el teléfono de verdad.

1. Abrir la carpeta del proyecto `F:\PROYECTOS\AYP` en VS Code con las extensiones **Flutter** y **Dart**. `.vscode/settings.json` ya apunta al SDK `F:\herramientas\flutter`.
2. Abrir la plataforma local: tarea **AYP · plataforma local (puerto 3000)** (nombre interno de la tarea) (Terminal → Ejecutar tarea) o `scripts/servicio-local.ps1`. `.env.local` debe tener `QATU_CORS_LOCAL=1`: permite que la app servida en `http://localhost:5050` llame a la API. Solo acepta orígenes `localhost`/`127.0.0.1` con puerto, sin cookies, y `scripts/comprobar-publicacion.mjs` lo bloquea para un servidor publicado.
3. En **Ejecutar y depurar** elegir **Qatu Food · app móvil (web)** y pulsar ▶. Se abre Edge con la app. Para verla con tamaño de teléfono: `F12` → icono de dispositivo (`Ctrl+Shift+M`) → *Dimensiones* 360 × 800 o 412 × 915 (o un modelo de la lista).
4. Las configuraciones web usan `--no-web-resources-cdn`: CanvasKit sale del SDK local y la app no pide nada a internet. Al guardar un archivo de `movil/lib/` la vista se actualiza sola (recarga en caliente). `Ctrl+F5` reinicia la app. El botón **Open DevTools** de la barra de depuración abre Flutter DevTools: inspector de widgets, rendimiento y red.

Otras configuraciones: **Chrome (teléfono)** si se instala Chrome; **Windows** necesita Visual Studio con «Desarrollo para el escritorio con C++»; **Emulador o teléfono Android** ejecuta antes `adb reverse tcp:3000 tcp:3000`. Para un teléfono por USB: activar *Opciones de desarrollador* y *Depuración USB*, conectarlo, aceptar la huella en el teléfono y elegirlo abajo a la derecha en VS Code. En el navegador el estado de la compra se guarda en `localStorage` y las fotos se piden con `fetch`; en Android y Windows se usa `dart:io` ([cliente web](lib/api_web.dart) · [cliente nativo](lib/api_io.dart)).

## Recorridos del teléfono

| Entrada de prueba | Acción y resultado esperado |
| --- | --- |
| Apertura normal | Seleccionar la pollería en la vitrina, agregar una unidad de Combo familiar y revisar S/ 40.00. Al confirmar se emite una referencia. Un pedido completado de este canal usa la tasa del plan de la sede. |
| QR de la web propia | Para el arranque local usar `flutter run --debug --no-pub -d ID_DEL_DISPOSITIVO --dart-define=QATU_RUTA_INICIAL=/r/polleria`. La API devuelve la entrada de comercio; el pedido conserva origen directo. |
| Continuación de una compra | La web genera un enlace después de revisar el carrito. Abrir en la aplicación el equivalente de ensayo `ayp-local://app/vitrina/polleria#carrito=TOKEN_PRIVADO`. La app recupera sede, cantidades y origen desde el servidor. Proteger la credencial como un enlace privado. |
| Cambio de tienda | Agregar un producto y elegir «Ver otros comercios». Al cambiar de sede se ofrece conservar el carrito o comenzar otro. |
| Respuesta perdida | El cliente conserva la clave de intento y los datos aceptados antes del envío. «Recuperar mi pedido» vuelve a usar exactamente el mismo cuerpo. El servidor devuelve el mismo pedido. |
| Precio nuevo o agotado | Tras la respuesta del servidor se requiere revisar de nuevo. El comprador puede quitar el producto agotado y confirmar otro carrito. |

Si el comercio retira un plato mientras se compra, la app vuelve a consultar la carta y conserva la selección del comprador. La línea retirada aparece con el nombre guardado y una acción para quitarla. Al volver a abrir el carrito, la app descarta la revisión anterior si cambió el nombre, el precio o la disponibilidad de un plato. Una confirmación pendiente por pérdida de conexión conserva sus datos para reintentar.

La [prueba de contrato del carrito](tool/contrato-local.test.mjs) se ejecuta contra una base de ensayo independiente. Incluye el caso de retirar el combo desde gestión, volver a cotizar únicamente las papas y confirmar los S/ 8 con el carrito original. La [prueba de widgets](test/compra_test.dart) recorre la eliminación del plato retirado después de cerrar y abrir la app.

En el corte del 19 de noviembre de 2026 pasaron los dos casos HTTP con los controladores de la aplicación y una base PostgreSQL temporal. La confirmación de un carrito abierto con el combo retirado devolvió `AGOTADO`; una confirmación ya aceptada por S/ 40 devolvió la misma referencia al repetirla después del retiro del plato. Quedaron ocho casos de modelo y widget pendientes del SDK Flutter.

```powershell
node --env-file=.env.local tests/e2e/ejecutar.mjs movil/tool/contrato-local.test.mjs
```

En un simulador o equipo Android local, el esquema de prueba se puede abrir con `adb shell am start -a android.intent.action.VIEW -d "ayp-local://app/r/polleria"`. En simulador iOS se usa `xcrun simctl openurl booted "ayp-local://app/r/polleria"`. Los QR HTTPS del proyecto siguen abriendo la web. La asociación de dominios a una aplicación de tienda queda para distribución.

El carrito, el intento pendiente y el acceso a la última compra se guardan en la caché privada de la aplicación. La recuperación funciona mientras el sistema conserve esa caché. El contacto usado para la confirmación se retira del archivo al completarse el envío. Elegir «Iniciar otra compra» elimina la referencia anterior del estado local. [Código de compra](lib/compra.dart) · [Cliente de red](lib/api_local.dart)
