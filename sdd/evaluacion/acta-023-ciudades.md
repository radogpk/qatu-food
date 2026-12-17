# Acta de evaluación local · 023 Varias ciudades

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17, Next.js (compilación `BRC3dNjcsZ7c-0jVmKvPU`) y Flutter lo siguiente:

- cada sede pertenece a una ciudad;
- el administrador crea, activa y desactiva ciudades;
- el comprador elige su ciudad en la vitrina web y en la app.

Mientras Huamanga sea la única ciudad activa, el comprador no ve ningún cambio. [Especificación](../../specs/023-multiciudad/spec.md) · [Tareas](../../specs/023-multiciudad/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** **127 de 127 pruebas** (90 de integración y 37 de navegador o contrato HTTP). Carga: p95 en frío de 304 ms y en caliente de 40 ms, con 2 aprobados y 8 `SIN_CUPO`. El respaldo con `025-ciudades.sql` se restauró y verificó en 1105 ms (`2026-12-07T00-07-59-906Z-pu395y`). `flutter analyze` no encontró problemas y `flutter test` pasó **12 de 12**, con 2 pruebas nuevas del selector. [Salida completa](../../.ayp-local/evidencia-023/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Catálogo y alta | Pasa en local | Tras migrar, Huamanga está activa con A1 y B1. Se probó lo siguiente: Huanta se crea en preparación; un identificador repetido da `CIUDAD_DUPLICADA`; `Huanta!` da `400`; una ciudad inexistente da `CIUDAD_INVALIDA`; la sede creada en Huanta queda en Huanta y la creada sin ciudad, en Huamanga. Los tres cambios quedan en la auditoría. [Integración 023](../../tests/integration/ciudades.test.mjs) |
| AC-02 · Vitrina por ciudad | Pasa en local | Una ciudad inactiva no se ofrece, aunque tenga un comercio publicado. Con Huanta activa: `GET /api/v1/ciudades` lista dos ciudades; `?ciudad=huanta` muestra solo su comercio; `?ciudad=lima` vuelve a Huamanga. Al desactivar Huanta, su comercio sale de la vitrina, pero su web propia sigue respondiendo. La última ciudad activa no se puede desactivar (`ULTIMA_CIUDAD`). |
| AC-03 · Navegador y app | Pasa en local | A 390 px, el administrador crea y activa Huanta desde «Ciudades». El comprador elige Huanta, ve solo la pizzería, agrega un plato y confirma; el seguimiento muestra «Recibido». No hubo errores de consola. En la app, con una ciudad no hay selector; con dos, se elige Huanta y quedan solo sus comercios. [E2E 023](../../tests/e2e/ciudades.test.mjs) · [Prueba de la app](../../movil/test/compra_test.dart) · [Administración](../../.ayp-local/evidencia-023/023-admin-ciudades.png) · [Vitrina](../../.ayp-local/evidencia-023/023-vitrina-huanta-390.png) · [Seguimiento](../../.ayp-local/evidencia-023/023-seguimiento-huanta-390.png) |

## Revisión de código

- **Permisos:** las rutas `ciudades` de administración pasan por la sesión del administrador y el control de origen. Las rutas públicas solo leen ciudades activas.
- **Validación e inyección:** el identificador se valida con la misma expresión en el servidor y en la base (`CHECK`), y todo el SQL va parametrizado. La ciudad pedida en `?ciudad=` solo se acepta si figura en la lista de ciudades activas; si no, se usa Huamanga. React escapa los nombres al mostrarlos.
- **Compatibilidad:** `GET /api/v1/comercios` ya respondía `{ comercios }`. Ahora añade `ciudad`, así que los clientes anteriores siguen funcionando. Las webs propias, el carrito, el seguimiento y el reparto no cambian.
- **Prueba de navegador:** no hay traslado de sedes entre ciudades en la interfaz. La prueba mueve la sede B1 a Huanta en la base de ensayo y la devuelve al terminar.
- **Sin hallazgos que corregir** en esta entrega.

## Límites

- La marca de la cabecera sigue diciendo «AYP Huamanga» en todas las ciudades. El fundador decide el nombre de la marca cuando abra otra ciudad.
- No hay zonas horarias, tarifas ni planes por ciudad, ni traslado de sedes entre ciudades desde `/admin`.
- La app recuerda la ciudad elegida y, si el servidor deja de ofrecerla, vuelve a la inicial. Esa vuelta se comprobó en el servidor; en la app no tiene prueba propia.
- No se capturó el selector en el emulador. La app queda cubierta por `flutter test`, y la captura se hará en la revisión general.
