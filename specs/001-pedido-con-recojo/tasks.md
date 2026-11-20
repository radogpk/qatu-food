# Tareas de la entrega 001

Las casillas representan trabajo de desarrollo pendiente. Las rutas de código son destinos propuestos. Los requisitos describen el comportamiento y los escenarios aportan el resultado esperado y los datos ficticios. [Especificación](spec.md) · [Plan técnico](plan.md) · [Aceptación](aceptacion.md)

## Preparar un entorno que otra persona pueda reproducir

- [ ] T001 [US1] Preparar el proyecto en `package.json`, la configuración local de PostgreSQL y `README.md`. Fijar versiones y elegir el mecanismo de sesión para personal. Documentar arranque, migración, datos ficticios y acceso desde navegador móvil. Demostrar un arranque en limpio. FR-01, FR-10. AC-01, AC-10.
- [ ] T002 [US1] En `db/migrations/` y `db/seed/` crear comercios, sedes, permisos, diseños, planes y productos con las claves de prueba. Repetir una importación y cotejar cantidades e identidades en `tests/integration/alta.test.ts`. Depende de T001. FR-01, FR-02, FR-10. AC-01, AC-02, AC-10.

## US1 · Alta de un comercio y publicación de su carta

- [ ] T003 [US1] Implementar publicación y consulta de carta en `src/catalogo/` y `src/app/api/v1/`. Probar aislamiento por sede, actualización del precio en ambas lecturas y agotado con un carrito abierto en `tests/integration/catalogo.test.ts`. Depende de T002. FR-02, FR-03, FR-06. AC-02, AC-07, AC-08.
- [ ] T004 [US1] Conectar los dominios de prueba y el QR al diseño versionado de cada comercio en `src/webs/`. Crear dos composiciones móviles distintas. Implementar en `src/vitrina/` el tema de la app común con la paleta, la iconografía y la fotografía de la guía ayacuchana. Verificar que los tres clientes consumen la misma carta v1. Depende de T003. FR-01, FR-02, FR-03, FR-05, FR-11. AC-01, AC-02, AC-12, AC-13.

**Demostración.** Un encargado publica las papas a S/ 9 y muestra el resultado en su web y en la app. El precio y la presentación de la otra marca conservan sus valores.

## US2 · Compra para recojo desde ambos canales

- [ ] T005 [US2] Implementar el carrito de una sede y la continuación de una compra directa en `src/carritos/`. Probar QR → app, descubrimiento nuevo en la vitrina y cambio de sede, con origen determinado por el servidor. Depende de T003. FR-04, FR-05. AC-03, AC-04, AC-05, AC-11.
- [ ] T006 [US2] Implementar en `src/pedidos/confirmar.ts` la revisión de importes, el histórico por pedido y la confirmación idempotente con unicidad transaccional. En `tests/integration/confirmacion.test.ts` ensayar precio publicado nuevo, agotado, mezcla de sedes, reintento concurrente, respuesta perdida y clave repetida con datos distintos. Depende de T002 y T005. FR-04, FR-05, FR-06, FR-07. AC-07, AC-08, AC-09, AC-11.
- [ ] T007 [US2] Conectar carrito, revisión final, confirmación y seguimiento privado al frontend de cada marca y a la vitrina en `src/compra/`. En `tests/e2e/compra.spec.ts` comprobar desde móvil importes, modo de pago, sede, consentimiento al nuevo precio y recuperación de la referencia. Ensayar como invitado con ubicación denegada y revisar en dispositivo los controles táctiles, los textos ampliados y los nombres que anuncia el lector de pantalla. Depende de T004 y T006. FR-03, FR-04, FR-05, FR-06, FR-07, FR-08, FR-10, FR-11. AC-03, AC-04, AC-05, AC-07, AC-08, AC-09, AC-10, AC-11, AC-13.

**Demostración.** El comprador abre un QR, continúa en la app y obtiene una referencia. Reenviar el mismo intento devuelve ese pedido. Una nueva compra iniciada por descubrimiento queda identificada como marketplace.

## US3 · Preparación, cobro en el local y resumen del dueño

- [ ] T008 [US3] Implementar en `src/gestion/` la bandeja, edición de carta con sesión, permisos por comercio y sede, y transiciones con responsable, hora y motivo. Acompañar con texto los iconos de estado y medir contraste en el panel. Registrar en `tests/integration/roles.test.ts` la matriz de roles con los dos comercios, incluido seguimiento privado de comprador. Depende de T002, T003 y T006. FR-02, FR-08, FR-10, FR-11. AC-02, AC-03, AC-06, AC-10, AC-13.
- [ ] T009 [US3] Implementar en `src/comisiones/` el cálculo en céntimos, el cierre atómico al cobrar en el local y el resumen por sede. En `tests/integration/cierre.test.ts` cubrir directo, marketplace, cambio posterior de tasa, frontera de redondeo, cierre concurrente, rechazo y cancelación. Depende de T006 y T008. FR-05, FR-06, FR-08, FR-09, FR-10. AC-03, AC-04, AC-05, AC-06, AC-07, AC-10.
- [ ] T010 [US3] Recorrer los dos canales con comprador, encargado, cocina y dueño en `tests/e2e/turno.spec.ts`. Confirmar que el local recibe S/ 40 en cada venta y que los dos devengos esperados son S/ 0 y S/ 1.60. Registrar cada resultado con su versión. Depende de T007, T008 y T009. FR-04, FR-05, FR-08, FR-09, FR-10. AC-03, AC-04, AC-05, AC-06, AC-10.

**Demostración.** El encargado confirma el pago solo al recoger. El dueño explica la diferencia entre lo cobrado en el local y la comisión devengada. Un intento de cerrar de nuevo conserva los mismos importes.

## Evaluar la entrega y la segunda instalación

- [ ] T011 [US1] Ensayar en `tests/e2e/cambio-diseno.spec.ts` la sustitución y reversión del frontend A por dominio manteniendo QR, histórico y pedidos nuevos, y comprobar que B sigue atendiendo. Medir tiempo de la segunda alta con la ficha del comercio. Depende de T004, T007 y T009. FR-01, FR-03, FR-05, FR-06. AC-01, AC-02, AC-12.
- [ ] T012 [US3] Restaurar un entorno limpio, ejecutar los trece escenarios de `aceptacion.md` y registrar por caso versión, resultado y evidencia en una copia del acta. Incluir las mediciones de contraste y la evidencia de compra en móvil. Comparar permisos, saldos y reintentos con el registro interno. Documentar costo estimado de operar, horas de soporte y pendientes antes de decidir el piloto. Depende de T010 y T011. FR-01, FR-02, FR-03, FR-04, FR-05, FR-06, FR-07, FR-08, FR-09, FR-10, FR-11. AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-07, AC-08, AC-09, AC-10, AC-11, AC-12, AC-13.

Se puede avanzar en T004 y T005 en paralelo tras T003. Al empezar cada tarea, escribir el caso que demuestra su comportamiento. Marcarla terminada al obtener el resultado en el entorno indicado y registrar la referencia de la prueba. [Criterios y acta](../../sdd/evaluacion/criterios-y-acta.md)
