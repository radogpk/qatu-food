# Acta de evaluación local · 025 Preparación de la publicación

**Corte del 7 de diciembre de 2026, hora de Lima.** Se preparó la publicación sin publicar nada. No se contrató alojamiento, no se creó ninguna cuenta de tienda, no se generó ninguna llave de firma de producción y nada salió del equipo. [Especificación](../../specs/025-preparacion-publicacion/spec.md) · [Tareas](../../specs/025-preparacion-publicacion/tasks.md) · [Lista de publicación](../operacion/lista-de-publicacion.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** La compilación `PjtuSc-1NIpx-MxdTElV0` pasó el typecheck y la suite completa: **135 de 135** (96 de integración y 39 de navegador o HTTP), con 2 pruebas nuevas de integración y 1 de navegador. El ensayo de carga mantuvo 2 pedidos aprobados, 8 rechazados por falta de cupo y una sola referencia ante pedidos repetidos en paralelo. Su p95 fue de 1.272,56 ms en frío y 216,20 ms en caliente, más alto que en 024 (334,92 y 37,70 ms). Para ver si las cabeceras tenían la culpa, se compiló con y sin `next.config.ts` y se repitió la medición tres veces seguidas en cada caso. En frío, el p95 osciló entre 435 y 1.997 ms en ambos casos: el equipo variaba más que cualquier efecto. En caliente fue de 89 a 309 ms con cabeceras y de 57 a 159 ms sin ellas; queda la duda de un costo pequeño, que se medirá en el servidor autorizado. El respaldo `2026-12-07T04-10-43-170Z-VMWZ88` se recuperó y verificó en 3,222 s. La compilación que quedó en el equipo es `S9QdTz39SN66XWepUEGtU`, el mismo código vuelto a compilar después de las mediciones. `flutter analyze` sin problemas y `flutter test` 14 de 14. La prueba de accesibilidad (axe) siguió pasando con las cabeceras nuevas. [Salida completa](../../.ayp-local/evidencia-025/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Cabeceras | Pasa en local | La portada, la tienda, la vitrina, `/gestion`, `/admin` y `/api/v1/ciudades` llevan `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y `Permissions-Policy`, y no llevan `X-Powered-By`. La pasarela simulada sigue aprobando con su formulario (E2E 024). [E2E 025](../../tests/e2e/cabeceras.test.mjs) |
| AC-02 · Comprobación previa | Pasa en local | Con `.env.example` responde «No lista» con 11 bloqueos y código 1. Una configuración de producción ficticia queda bloqueada solo por los tres proveedores sin implementar; si existieran, estaría «Lista». La pasarela simulada, un secreto corto, HTTP, los límites desactivados o una base sin TLS vuelven a bloquear. La salida no contiene la clave ni el secreto. [Integración 025](../../tests/integration/publicacion.test.mjs) |
| AC-03 · APK de prueba | Pasa en local | `flutter build apk --debug` terminó en 1 min 19 s. `aapt` confirma `pe.ayp.ayp_compras`, versión `0.1.0` (1), nombre «AYP», SDK mínimo 24 y el permiso `INTERNET`, además del permiso interno que Android añade solo. La APK está firmada con la llave de depuración del equipo. Su SHA-256 es `c65a4341…f2f02ac5`. `flutter build apk --release` sin `key.properties` se detuvo con «AYP: falta android/key.properties…» y no produjo APK. [Registro de la APK](../../.ayp-local/apk/LEEME.md) |
| AC-04 · Lista de publicación | Pasa en local | La lista separa decisiones del fundador, tareas técnicas con autorización y pruebas en el entorno autorizado, y remite a las actas de origen. `verificar.ps1` no encontró enlaces rotos. |

## Revisión de código

- **Corregido (seguridad):** la versión de tienda de la app se firmaba con la llave de depuración, la que Flutter crea en cada equipo. Una APK así se podía distribuir por error. Ahora la compilación `release` solo firma con `android/key.properties`, que el `.gitignore` de Android ya excluye; sin ese archivo se detiene.
- **Comprobación previa:** lee el archivo de entorno como texto, no lo carga en el proceso, no se conecta a nada y solo imprime nombres de variables y motivos.
- **Cabeceras:** `Referrer-Policy: no-referrer` coincide con lo que ya declaraba el sitio. La pasarela simulada declara `same-origin` en su propia página, y la prueba 024 confirma que su formulario sigue funcionando.
- **Hallazgo anotado, sin cambio:** las cookies de sesión se marcan `Secure` según el protocolo que ve Next. Detrás de un proxy que termine TLS podrían salir sin `Secure`. Queda en la lista de publicación porque depende del alojamiento elegido.
- **Hallazgo anotado, sin cambio:** la app solo admite la API en `http://127.0.0.1`. Es correcto para el ensayo. La versión de tienda necesita una dirección HTTPS y el permiso `INTERNET` en el manifiesto principal.

## Límites

- No hay CSP ni `Strict-Transport-Security`: se ensayarán con HTTPS en el entorno autorizado.
- La APK es de depuración: se instala en un emulador o en un teléfono con depuración USB y necesita `adb reverse tcp:3000 tcp:3000` para llegar al servidor del equipo.
- El nombre «AYP» y el ícono son provisionales hasta que el fundador apruebe la marca.
