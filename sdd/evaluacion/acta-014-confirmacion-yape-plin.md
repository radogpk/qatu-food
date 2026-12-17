# Acta de evaluación local · 014 Confirmación de pagos con Yape y Plin

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17.11 y Next.js 16.3.8 (`-k2QcPiZjSlCo5GkpLaKE`) el ciclo del pago digital. El comprador ve la billetera del comercio y envía su código de operación o su captura. El comercio confirma o rechaza con motivo, y el resultado llega al cierre, al portal del aliado y a la liquidación. AYP no toca el dinero. [Especificación](../../specs/014-confirmacion-yape-plin/spec.md) · [Tareas](../../specs/014-confirmacion-yape-plin/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** `pnpm run typecheck` aprobó. En la corrida completa pasaron **75 de 76 pruebas** (59 de integración con PostgreSQL y 17 de navegador o contrato HTTP), incluidas 6 de integración y 1 de navegador de `014`. Falló una: la prueba de navegador de `010` buscaba cualquier texto «Yape» y ahora la página del pedido muestra también el bloque de pago. Se acotó el localizador al medio de pago y la prueba **pasó con la misma compilación**, con lo que quedan 76 de 76. La próxima corrida completa (`015`) la vuelve a cubrir. Ensayo de carga: 2 aprobados y 8 `SIN_CUPO`, una referencia idempotente, p95 en caliente 89 ms y en frío 691 ms. El respaldo con la migración `018-confirmacion-pagos.sql` se restauró en `1,385 s` (`2026-12-06T19-29-20-633Z-8vUebO`). [Salida completa](../../.ayp-local/evidencia-014/verificacion-completa.txt) · [Reprueba 010](../../.ayp-local/evidencia-014/reprueba-010-e2e.txt) · [Respaldo](../../.ayp-local/respaldos-de-ensayo/2026-12-06T19-29-20-633Z-8vUebO/resultado.json)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Billetera de la sede | Pasa en local | Encargado `403`; celular `123` y titular de una letra `400`. El dueño guardó `987654321` y el titular sin alterar los medios de pago. [Integración 014](../../tests/integration/pagos-digitales.test.mjs) |
| AC-02 · Constancia del comprador | Pasa en local | Efectivo sin pago digital (`SIN_PAGO_DIGITAL`). Yape `por_pagar` con billetera. Validaciones `400`/`404`. Código normalizado, reintento idempotente, `INTENTO_REUTILIZADO`, `COMPROBANTE_PENDIENTE` y `CODIGO_REPETIDO`. Un archivo que no es imagen da `415`. La captura se recodifica en WebP y solo la ve la gestión de la sede (cocina `403`, otro comercio `404`, sin sesión `401`). [Integración 014](../../tests/integration/pagos-digitales.test.mjs) · [Captura](../../.ayp-local/evidencia-014/014-comprador-en-revision.png) |
| AC-03 · Rechazo, reenvío y confirmación | Pasa en local | Permisos y motivo obligatorio. El comprador vio el motivo, reenvió y el dueño confirmó; `YA_CONFIRMADO` en los reintentos. Las dos constancias quedan con su decisión y su autor. En el navegador: rechazo, reenvío con captura, apertura de la captura (`image/webp`) y confirmación. [E2E 014](../../tests/e2e/pagos-digitales.test.mjs) · [Captura](../../.ayp-local/evidencia-014/014-gestion-constancia.png) |
| AC-04 · Cierre y cobro en el local | Pasa en local | El recojo con «Recibí el pago» confirmó el Yape a nombre de `encargado.a`. «Cierre» sumó 1 confirmado (S/ 8,00) y 1 sin constancia. [Integración 014](../../tests/integration/pagos-digitales.test.mjs) |
| AC-05 · Liquidación del reparto | Pasa en local | El Yape confirmado antes de entregar quedó `prepagado`, con esperado y saldo en 0 y sin cambio en el reparto entre comercio y plataforma. El Plin cobrado en la puerta quedó a nombre de `aliado-demo`, con esperado completo. [Integración 014](../../tests/integration/pagos-digitales.test.mjs) |
| AC-06 · Coherencia en la base | Pasa en local | Estado inicial `por_pagar` fijado por disparador; la base rechazó las tres incoherencias. [Integración 014](../../tests/integration/pagos-digitales.test.mjs) |

## Hallazgos durante la verificación

- Al llevar la validación de imágenes a `src/lib/imagenes.ts`, la ruta de gestión pasó a cargar `sharp` al importarse. El resolutor de las pruebas renombraba un `require` interno de esa librería, y 11 archivos de integración fallaron al cargar. `sharp` ahora se carga solo al procesar una imagen.
- La tarjeta del pedido tenía dos botones «Rechazar» (el del pedido y el de la constancia). El de la constancia pasó a llamarse «Confirmar rechazo».

## Límites

- No hay verificación automática contra Yape o Plin: el comercio confirma mirando su aplicación. La protección contra códigos repetidos se limita a la sede.
- Las devoluciones de un pago confirmado en un pedido luego cancelado se resuelven fuera de la plataforma.
