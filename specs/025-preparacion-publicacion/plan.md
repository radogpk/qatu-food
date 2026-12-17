# Plan técnico de la preparación de la publicación

- `next.config.ts`: `poweredByHeader: false` y `headers()` con las cabeceras de FR-01 para todas las rutas.
- `scripts/comprobar-publicacion.mjs`: lee un archivo de entorno sin cargarlo en el proceso, aplica las reglas de FR-02 y muestra solo nombres de variables y motivos.
- `tests/integration/publicacion.test.mjs`: corre el script con archivos temporales (ejemplo, producción ficticia, pasarela habilitada) y comprueba que no filtra secretos.
- `tests/e2e/cabeceras.test.mjs`: pide portada, comercio, gestión y API al servidor aislado y comprueba cabeceras.
- `movil/android/app/build.gradle.kts`: firma `release` desde `key.properties` o error; `AndroidManifest.xml`: `android:label="AYP"`.
- `sdd/operacion/lista-de-publicacion.md`: lista por responsable.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
