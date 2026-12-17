# Tareas de despacho

- [x] T001 Configurar el convenio ficticio, cotizar por sede y vincular domicilio e importes a la revisión en ambos canales. FR-01, FR-02. AC-01, AC-02. [Cotización](../../src/despacho/cotizacion.ts)
- [x] T002 Confirmar orden y viaje en una transacción y cubrir competencia por el último cupo, cambios de precio y reintentos. FR-01, FR-02. AC-01, AC-02. [Pruebas de integración](../../tests/integration/despacho.test.mjs)
- [x] T003 Probar cuentas independientes, preparación, entrega, cancelación, incidencia, seguimiento y atribución. FR-03, FR-04. AC-03, AC-04. [Pruebas de operación](../../tests/integration/despacho.test.mjs)
- [x] T004 Conciliar los importes esperados de la entrega con la comisión histórica y preservar el saldo de caja de recojo. FR-04. AC-04. [Vista de entregas](../../db/migrations/005-despacho.sql)
- [ ] T005 Validar en un corredor la tarifa, el cupo efectivo, los tiempos de retiro y el protocolo de rendición con el aliado elegido. FR-05. AC-05. Responsable compartido entre fundador, operador y encargado del local. [Ficha de preparación](../../sdd/investigacion/preparacion-del-delivery.md)
- [x] T006 Conservar la hora reservada, validar el retiro al iniciar la franja y registrar en el día efectivo una entrega que cruzó la medianoche. FR-03, FR-04, FR-06. AC-03, AC-04, AC-06. [Prueba transaccional](../../tests/integration/despacho.test.mjs)
- [x] T007 Probar el alta repetible y la pausa por corredor con dos operadores y tarifas históricas. FR-07. AC-07. [Herramienta de cobertura](../../scripts/cobertura.mjs) · [Prueba de aislamiento](../../tests/integration/cobertura.test.mjs)

La demostración local usa fechas calculadas a partir del día de la prueba. Ejecutar los casos en una base temporal con `node --env-file=.env.local --test tests/integration/despacho.test.mjs`.
