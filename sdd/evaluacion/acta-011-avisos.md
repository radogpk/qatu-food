# Acta de evaluación local · 011 Avisos de pedidos nuevos

**Corte del 5 de diciembre de 2026, hora de Lima.** Se verificaron en PostgreSQL 17.11 y Next.js 16.3.8 (`vyvCABVbTXSEAmKP5PeK7`; tras un ajuste solo de CSS, `5xRRuLlfYm2_wHW8QPILY` repitió las pruebas de navegador de 011 y 006) los avisos de trabajo nuevo sin recargar la página: en el panel `/gestion` (por sede y rol, sin importes), en el portal `/aliado` (viajes por aceptar, sin dirección ni contacto) y en `/seguimiento/[token]` (cambios de estado para el comprador), con aviso visible, sonido local, contador en el título de la pestaña y notificación del navegador cuando la persona la permite. WhatsApp queda como enlace `wa.me` prellenado que el personal abre a mano: no se integró ningún servicio externo ni se envía nada de forma automática. [Especificación](../../specs/011-avisos-de-pedidos/spec.md) · [Plan](../../specs/011-avisos-de-pedidos/plan.md) · [Tareas](../../specs/011-avisos-de-pedidos/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada tras la edición final.** `pnpm run typecheck` + `pnpm test` aprobaron **72 de 72 pruebas** sin omisiones (46 de integración con PostgreSQL y 26 de navegador o contrato HTTP), incluidas 2 de integración y 1 de navegador de `011`. El ensayo de carga mantuvo 2 aprobaciones y 8 `409 SIN_CUPO` sin sobreventa y una sola referencia en 10 confirmaciones idempotentes. El respaldo y restauración (`2026-12-06T04-49-24-071Z-lUfeOx`, `0,701 s`) se verificó con el código de esta entrega. Latencias de esta corrida: lectura 111 pet/s con p95 450,5 ms, contención p95 218,8 ms e idempotencia p95 76,2 ms. Son más altas que las de la verificación de `010` (p95 de lectura 297 ms). La `011` no cambia las rutas medidas, y la diferencia queda anotada sin atribuirle una causa comprobada. [Salida completa](../../.ayp-local/evidencia-011/verificacion-completa.txt) · [Carga](../../.ayp-local/evidencia-011/carga-local.json) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T04-49-24-071Z-lUfeOx/resultado.json)

## Decisión técnica

Sondeo ligero cada 8 s (también en segundo plano) en lugar de SSE. La detección compara el conjunto de referencias pendientes con el de la consulta anterior, sin depender de marcas de tiempo, de modo que un pedido confirmado por una transacción lenta no se pierde. La primera consulta tras ingresar solo fija el contador y no suena.

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Avisos por sede y rol, sin montos | Pasa en local | `GET avisos` sin sesión devolvió `401` y `dueno.b` con `?sede=A1` devolvió `403`. Un pedido `recibido` apareció para `encargado.a` y `dueno.a` con solo `referencia`, `estado`, `modo`, `fecha` y `cantidadProductos`, sin nombre, contacto ni importes. Para `cocina.a` apareció solo tras la aceptación y salió al pasar a `en preparación`. `dueno.b` no lo vio. [Integración 011](../../tests/integration/avisos.test.mjs) |
| AC-02 · Panel avisa sin recargar | Pasa en local | Con `encargado.a` en `/gestion` (390 px, sin desbordes), una compra delivery hecha por otra ventana produjo, sin recargar, «Nuevo pedido AYP-…» en `role="alert"`, el título `(1) …`, «1 por aceptar», dos tonos de Web Audio y una notificación «Nuevo pedido» sin `S/`, nombre, contacto ni dirección. Al aceptar, el contador y el aviso desaparecieron. `cocina.a` recibió «Pedido por preparar» con título `(1) …` y sin importes. [E2E 011](../../tests/e2e/avisos.test.mjs) · [Captura](../../.ayp-local/evidencia-011/011-aviso-gestion.png) |
| AC-03 · Aliado avisa de viajes nuevos | Pasa en local | `operador.local` en `/aliado` vio «Nuevo viaje por aceptar AYP-…», el título `(1) …` y una notificación sin dirección ni contacto. Al aceptar el viaje, volvió «Nada por aceptar» sin contador en el título. [E2E 011](../../tests/e2e/avisos.test.mjs) · [Captura](../../.ayp-local/evidencia-011/011-aviso-aliado.png) |
| AC-04 · Seguimiento se actualiza solo | Pasa en local | Con «Avisarme en este dispositivo» permitido, la aceptación del comercio cambió el estado a «Confirmado» sin recargar. El cambio se anunció en `role="status"` («Tu pedido AYP-… ahora está: Confirmado.») y se registró la notificación. [E2E 011](../../tests/e2e/avisos.test.mjs) · [Captura](../../.ayp-local/evidencia-011/011-seguimiento.png) |
| AC-05 · Enlace manual de WhatsApp | Pasa en local | La tarjeta de `encargado.a` ofrece «Avisar por WhatsApp» con `https://wa.me/51966555111?text=Hola Rosa, … Pollería Prueba … AYP-…` y `target="_blank"`. `cocina.a` no ve el enlace. Un teléfono fijo o un correo no generan enlace. La prueba no abrió el enlace ni se conectó a WhatsApp. [Integración 011](../../tests/integration/avisos.test.mjs) · [Captura](../../.ayp-local/evidencia-011/011-enlace-whatsapp.png) |

**Cómo se probaron sonido y notificaciones.** La prueba de navegador sustituye `Notification` y cuenta los osciladores de `AudioContext` dentro de la página. Así comprueba lo que la aplicación pidió, pero no muestra notificaciones del sistema ni reproduce sonido. Falta observarlos en un equipo y un teléfono reales con el permiso concedido por una persona.

## Límites conocidos

- Las notificaciones del sistema y el trabajador `public/avisos-sw.js` requieren contexto seguro (`127.0.0.1`/`localhost` o HTTPS). En el modo LAN por IP (`-RedLocal`) funcionan el aviso visible, el sonido y el contador del título, pero no la notificación del sistema.
- En segundo plano, el navegador puede espaciar el sondeo hasta 1 consulta por minuto. Con el navegador cerrado no hay avisos, porque esta versión local no usa notificaciones push con servidor.
- El navegador solo permite sonido después de una interacción en la página, y el panel lo prepara al primer toque o tecla.

## Cambio colateral en pruebas

`tests/e2e/carta-gestion.test.mjs` falló una vez en 6 corridas por `strict mode violation`: `getByRole("alert")` encontraba también el anunciador de rutas de Next.js (`#__next-route-announcer__`), que existía antes de la `011`. Se acotaron los dos localizadores a `main` y se excluyeron los avisos 011, como ya hacía `compra.test.mjs`.

## Siguientes pasos

- Observar en un teléfono y un equipo reales el permiso, la notificación del sistema y el sonido durante un turno de prueba.
- Si el piloto lo requiere, evaluar notificaciones push con servidor (Web Push) y su costo. Necesitan HTTPS y una instrucción expresa del fundador.
