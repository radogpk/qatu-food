# Acta de evaluación local · 020 Cupones de descuento

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17 y Next.js (compilación `nFG1FlCpcr6JWtuIHyIJV`) que el dueño crea, pausa y reactiva cupones de su comercio, que la revisión del carrito descuenta solo productos y que la confirmación canjea una vez por contacto, con el descuento en el seguimiento y en la comisión. [Especificación](../../specs/020-cupones-de-descuento/spec.md) · [Tareas](../../specs/020-cupones-de-descuento/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** Corrida conjunta 018–020: **117 de 117 pruebas** (82 de integración y 35 de navegador o contrato HTTP). El respaldo con `023-cupones.sql` se restauró y verificó en 996 ms (`2026-12-06T22-33-57-846Z-FSV0Ae`). [Salida completa](../../.ayp-local/evidencia-020/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Alta y gestión | Pasa en local | `CUPON_DUPLICADO`, `VALOR_INVALIDO`, `VIGENCIA_INVALIDA`; `encargado` recibe 403; pausar invalida y reactivar devuelve. [Integración 020](../../tests/integration/cupones.test.mjs) |
| AC-02 · Revisión | Pasa en local | 10 % sobre productos sin tocar el envío; `MINIMO_NO_ALCANZADO`, `CUPON_VENCIDO`, `CUPON_INVALIDO`; un monto mayor deja los productos en S/ 0. [Integración 020](../../tests/integration/cupones.test.mjs) |
| AC-03 · Confirmación | Pasa en local | Descuento y canje guardados; `CUPON_YA_USADO` para el mismo contacto; el reintento no gasta otro uso; `CUPON_AGOTADO`; comisión sobre el importe descontado. [Integración 020](../../tests/integration/cupones.test.mjs) |
| AC-04 · Navegador | Pasa en local | El dueño crea `PRUEBA20`; a 390 px el comprador ve −S/ 8.00 y confirma; el seguimiento lo muestra y el panel cuenta 1 uso. [E2E 020](../../tests/e2e/cupones.test.mjs) · [Gestión](../../.ayp-local/evidencia-020/020-gestion-cupones.png) · [Compra](../../.ayp-local/evidencia-020/020-compra-con-cupon.png) |

## Revisión de código

- Cupón bloqueado con `FOR UPDATE` al confirmar, canje en la misma transacción del pedido y un uso por huella del contacto: sin carreras ni doble uso.
- **Corregido:** la revisión del carrito no limitaba los intentos con cupón, de modo que un código podía adivinarse en serie. Ahora admite 20 intentos con cupón por minuto y dirección (`DEMASIADOS_INTENTOS`, 429) en `src/app/api/v1/carritos/revisar/route.ts`.
- **Corregido:** el campo del cupón desbordaba con texto al 200 % a 360 px (AC-13 de 001).

## Límites

- La huella del contacto es un SHA-256 sin sal de los últimos 9 dígitos: evita guardar el celular en claro en el canje, pero no lo oculta de quien tenga la base (el pedido ya guarda el contacto).
- El límite de intentos vive en la memoria del proceso: con varias instancias se necesitará un almacén compartido.
