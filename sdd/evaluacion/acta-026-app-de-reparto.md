# Acta de evaluación local · 026 Experiencia de app de reparto

**Corte del 7 de diciembre de 2026, hora de Lima.** El fundador rechazó la versión anterior por no parecer una app de reparto («no tiene módulos para buscar, mercado, licorería, restaurantes, tipos de restaurantes») y pidió inspirarse en DiDi Food, Uber Eats, PedidosYa y LlamaFood. La app y la vitrina web pasaron a la estructura de esas apps (verticales, cocinas, búsqueda, carruseles, orden y filtros, ficha del local, Pedidos y Cuenta) con la identidad v2 de Ayacucho. El mismo día pidió ver la app sin el emulador (VS Code y navegador) y adoptó «Qatu Food» como nombre de trabajo. Todo se hizo y se probó en el equipo; nada se publicó ni se envió a terceros. [Especificación](../../specs/026-app-de-reparto/spec.md) · [Aceptación](../../specs/026-app-de-reparto/aceptacion.md) · [Tareas](../../specs/026-app-de-reparto/tasks.md) · [Comparación antes y ahora](../../.ayp-local/rediseno/comparacion-026.html) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** La compilación `dhmn5h6dbjsmazBiOSrvZ` pasó el typecheck y la suite completa: **141 de 141** (101 de integración con PostgreSQL y 40 de navegador o HTTP), con axe sin incidencias a 360 y 412 px. El ensayo de carga mantuvo 2 pedidos aprobados, 8 `SIN_CUPO` y una sola referencia (p95 297,29 ms en frío y 61,89 ms en caliente). El respaldo `2026-12-07T15-19-26-637Z-doVpNG` se recuperó y verificó en 962 ms. App: `flutter analyze` sin problemas y `flutter test` 17 de 17. [Salida completa](../../.ayp-local/evidencia-026/verificacion-completa.txt) · [Resumen](../../.ayp-local/evidencia-026/resumen.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Portada | Pasa en local | Ocho verticales con su cantidad y Envíos «próximamente», aviso de la Ley 28681 en Licorería, solo cocinas con locales, promociones con código y locales con valoración, reseñas, logo y envío. [Integración 026](../../tests/integration/portada.test.mjs) |
| AC-02 · Búsqueda | Pasa en local | «POLLO» y «cervéza» sin distinguir tildes, grupos Locales / Platos / Productos, `%` y `%%` tratados como texto, consulta recortada a 60 caracteres y límite por minuto. [Integración 026](../../tests/integration/portada.test.mjs) |
| AC-03 · Demostración fuera de producción | Pasa en local | En producción sin `AYP_DEMO` no aparecen los 27 comercios ficticios ni en la lista, ni en la búsqueda, ni en la ficha; la comprobación previa bloquea `AYP_DEMO=1`. [Integración 025](../../tests/integration/publicacion.test.mjs) |
| AC-04 · App | Pasa en local | `flutter analyze` sin problemas, `flutter test` 17 de 17 (incluye portada, búsqueda y «Volver a pedir»). La compilación web de la app a 412 px mostró Inicio, carruseles, un local, Buscar, Pedidos y Cuenta sin errores de consola y con **0 peticiones fuera del equipo** (el script de captura bloquea y registra cualquier host que no sea local). |
| AC-05 · Web | Pasa en local | Recorrido de navegador a 412 px: vertical con aviso y estado vacío, cocina, orden, filtros, modalidad y barrio recordados, búsqueda agrupada y ficha del local. axe sin incidencias a 360 y 412 px. [E2E 026](../../tests/e2e/portada.test.mjs) |
| AC-06 · CORS solo local | Pasa en local | Sin `AYP_CORS_LOCAL` no hay cabecera. Con `AYP_CORS_LOCAL=1` solo `http://localhost:PUERTO` o `http://127.0.0.1:PUERTO`, sin credenciales, consulta previa 204 con `GET, POST`; `https://localhost:5050`, `http://localhost`, un dominio ajeno, `localhost:5050.evil.invalid` y `null` quedan fuera. La comprobación previa bloquea `AYP_CORS_LOCAL=1`. [Integración 026](../../tests/integration/portada.test.mjs) |
| AC-07 · Nombre visible | Pasa en local | `marca.json` → web (`src/marca.ts`), app (`movil/lib/marca.dart`), etiqueta de Android, nombre de iOS, título, pantalla de arranque web y dos manifiestos. `aplicar-marca.mjs --comprobar` sin diferencias; ningún texto visible de `src/` conserva «AYP»; la cabecera se llama «Qatu Food, inicio». [Integración 026](../../tests/integration/portada.test.mjs) · [E2E 026](../../tests/e2e/portada.test.mjs) |

## Ver la app sin emulador

El emulador QEMU iba lento porque dibujaba la pantalla por software (`swiftshader_indirect`, elegido porque la GPU del equipo daba pantalla negra) con 2 núcleos y 2,3 GB; `emulator -accel-check` confirmó que WHPX está instalado y funciona, y no se cambió nada. Se cerró el emulador y se añadieron:

- **Plataformas web y Windows** en `movil/` sin tocar `lib/` ni `test/`. El cliente de red tiene dos versiones con la misma interfaz: `dart:io` (Android y Windows) y `fetch` + `localStorage` (navegador), elegidas por exportación condicional. Ambas solo aceptan HTTP en loopback, rutas internas y sin redirecciones.
- **VS Code**: `.vscode/settings.json` apunta a `F:\herramientas\flutter`; `launch.json` trae «AYP app · Edge (teléfono)», «Chrome (teléfono)», «Windows (requiere Visual Studio C++)» y «Emulador o teléfono Android» (con `adb reverse`); `tasks.json` arranca la plataforma local. Las configuraciones web usan `--no-web-resources-cdn`: la compilación por defecto pedía CanvasKit a `gstatic.com`, lo que rompía la regla de trabajo local. Guía paso a paso en el [README de la app](../../movil/README.md).
- **Chrome no está instalado** en el equipo; se usa Edge. **Windows** no compila sin Visual Studio con C++ (no se instaló nada).

## Nombre de trabajo «Qatu Food»

- Una sola fuente, [`marca.json`](../../marca.json). La web la importa; [`scripts/aplicar-marca.mjs`](../../scripts/aplicar-marca.mjs) la escribe en la app y en los archivos estáticos y, con `--comprobar`, falla si alguno quedó desfasado (lo usa la suite).
- Cambiaron 26 archivos de la web (títulos, cabecera, pie, paneles, textos legales en borrador, mensajes de error y el SMS simulado del código) y 3 de la app.
- **Sin cambiar, pendiente del nombre definitivo:** `applicationId` `pe.ayp.ayp_compras` y paquete `ayp_compras`, `CFBundleName`, base de datos y migraciones, variables `AYP_*`, clases CSS `ayp-`, prefijos `AYP-` de referencias de pedido y de hojas de reclamación, el esquema `ayp-local://`, claves de `localStorage`, los iconos `ayp-192/512.png`, la carpeta del proyecto y los nombres de las configuraciones de VS Code.

## Revisión de código y seguridad

- **Corregido (trabajo local):** la compilación web de Flutter pedía CanvasKit a `gstatic.com`. Ahora la compilación y las configuraciones de VS Code usan `--no-web-resources-cdn` (`useLocalCanvasKit: true`), y el script de captura bloquea y cuenta cualquier petición que no sea local: 0.
- **CORS:** solo con `AYP_CORS_LOCAL=1`, que la comprobación previa bloquea para publicar. Expresión anclada (`http`, `localhost` o `127.0.0.1` y puerto), sin `Allow-Credentials`, `Vary: Origin`, consulta previa limitada a `GET, POST` y dos cabeceras. La portada `/` mantiene su reescritura por dominio.
- **Cliente web:** misma validación que el nativo (HTTP en loopback, rutas internas, `redirect: 'error'`, `credentials: 'omit'`, 12 s de espera). Guarda el estado de la compra en `localStorage` de la vista de desarrollo; el contacto se retira al confirmar, como en el teléfono.
- **Marca:** `aplicar-marca.mjs` valida el nombre (letras, cifras y `.'&-`, de 2 a 30 caracteres) y lo escapa para XML/HTML, JSON y Dart, así que `marca.json` no puede inyectar marcado. La búsqueda recorta la consulta a 60 caracteres.
- **Interfaz:** a 0 unidades la ficha del local muestra solo el botón «Agregar» (antes «— 0 +» apretado). La cuadrícula de verticales usa altura fija y ya no corta «Pastelería y café».
- **Pruebas:** las tres que leían «AYP» en la interfaz (código SMS, razón social del Libro y título de la bandeja) ahora leen `marca.json` con la misma exigencia; se añadieron AC-06 y AC-07.

## Límites

- Las fotos son **ilustraciones propias** de demostración (121, 1,3 MB, registradas en `public/imagenes/PROCEDENCIA.md`). No se descargó ninguna foto: hace falta que el fundador lo pida por escrito en el hilo.
- El **envío gratis** solo aparece si un local tiene costo de envío 0; no se inventó quién paga al aliado. Envíos (paquetería) es «próximamente». Las existencias son de referencia.
- El ícono del lanzador sigue siendo la flor; el nombre «Qatu Food» es de trabajo.
- Las capturas de la app se tomaron de su compilación web; la versión Android se probó antes en el emulador (misma interfaz) y ahora debe verse en un teléfono por USB.
