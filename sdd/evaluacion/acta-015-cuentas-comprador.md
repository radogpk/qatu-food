# Acta de evaluación local · 015 Cuentas de comprador

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17.11 y Next.js 16.3.8 (`AIM_uSYguP3bT5dvEB939`) la cuenta de comprador. El ingreso se hace con el celular y un código de un solo uso, que en la versión local no sale como SMS y queda en una bandeja simulada. La cuenta guarda direcciones, muestra el historial y permite volver a pedir. Comprar como invitado sigue igual. [Especificación](../../specs/015-cuentas-de-comprador/spec.md) · [Tareas](../../specs/015-cuentas-de-comprador/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó. La corrida completa pasó **95 de 95 pruebas**: 65 de integración con PostgreSQL y 30 de navegador o contrato HTTP. Entre ellas están las 6 de integración y la de navegador de `015`. Una primera corrida falló en la prueba AC-13 de compra: a 360 px y con el texto al 200 %, el enlace nuevo «Mi cuenta» hacía que la cabecera desbordara a 451 px. La navegación de la cabecera ahora pasa a una segunda línea en pantallas angostas, y la segunda corrida pasó completa.

Ensayo de carga: 2 aprobados y 8 `SIN_CUPO`, una sola referencia idempotente, p95 en caliente de 85 ms y en frío de 566 ms. El respaldo, con la migración `019-cuentas-comprador.sql`, se restauró en `1,316 s` (`2026-12-06T19-49-26-539Z-1T88f1`).

[Salida completa](../../.ayp-local/evidencia-015/verificacion-completa.txt) · [Primera corrida con el fallo](../../.ayp-local/evidencia-015/verificacion-completa-1-fallo-cabecera.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T19-49-26-539Z-1T88f1/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Ingreso con código | Pasa en local | Celular inválido `400`. La respuesta no revela si la cuenta existe y la base guarda solo la huella del código. `CODIGO_INCORRECTO` informa los intentos restantes. La cookie es `HttpOnly` y `SameSite=Lax`. El código es de un solo uso (`CODIGO_VENCIDO`), un segundo ingreso entra a la misma cuenta y cerrar sesión invalida solo esa cookie. [Integración 015](../../tests/integration/cuentas-comprador.test.mjs) |
| AC-02 · Límites | Pasa en local | Con 5 fallos el código queda bloqueado (`429 CODIGO_BLOQUEADO`). El cuarto código en 10 minutos responde `429 DEMASIADOS_CODIGOS`. Solo queda vigente el último código y uno vencido no sirve. [Integración 015](../../tests/integration/cuentas-comprador.test.mjs) |
| AC-03 · Nombre y direcciones | Pasa en local | El nombre se normaliza. Borrar una dirección ajena responde `404` y la undécima dirección `LIMITE_DIRECCIONES`. [Integración 015](../../tests/integration/cuentas-comprador.test.mjs) |
| AC-04 · Historial e invitado | Pasa en local | El pedido hecho con sesión queda asociado a la cuenta y el del invitado no. El historial muestra comercio, total y productos, y cada cuenta ve solo el suyo. [Integración 015](../../tests/integration/cuentas-comprador.test.mjs) |
| AC-05 · Volver a pedir | Pasa en local | Abre un carrito nuevo con las mismas cantidades y el canal original. Omite y avisa los productos agotados, y responde `SIN_DISPONIBLES` si no queda ninguno. Otra cuenta recibe `404`. [Integración 015](../../tests/integration/cuentas-comprador.test.mjs) |
| AC-06 · Bandeja y recorrido | Pasa en local | `/admin` muestra los SMS simulados y sin sesión responde `401`. En el navegador, a 390 px, se recorrió todo el flujo: código equivocado y correcto, nombre, dirección, «Usar «Casa»», nombre y contacto propuestos, historial, «Volver a pedir» y cierre de sesión, sin errores de consola. [E2E 015](../../tests/e2e/cuentas-comprador.test.mjs) · [Cuenta](../../.ayp-local/evidencia-015/015-cuenta.png) · [Historial](../../.ayp-local/evidencia-015/015-historial.png) |

## Límites

- No se envía ningún SMS real. Elegir un proveedor de SMS o WhatsApp y su costo queda como decisión del fundador.
- La cookie de cuenta vive en el anfitrión común. En una web con dominio propio del comercio se compra como invitado, o se entra por la vitrina.
