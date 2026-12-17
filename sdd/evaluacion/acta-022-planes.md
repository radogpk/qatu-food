# Acta de evaluación local · 022 Planes y mensualidad

**Corte del 6 de diciembre de 2026, hora de Lima.** Se verificó en PostgreSQL 17 y Next.js (compilación `6CPnT1TvMct6QmDve-MaZ`) lo siguiente:

- la plataforma ofrece los cuatro planes del modelo de negocio con su mensualidad y su comisión;
- el administrador emite el estado de cuenta de un mes cerrado y registra o anula pagos a mano;
- el dueño consulta su plan y su saldo.

No se cobra nada en línea. [Especificación](../../specs/022-planes-y-mensualidad/spec.md) · [Tareas](../../specs/022-planes-y-mensualidad/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** **124 de 124 pruebas** (88 de integración y 36 de navegador o contrato HTTP). Carga: p95 en frío de 300 ms y en caliente de 36 ms, con 2 aprobados y 8 `SIN_CUPO`. El respaldo con `024-planes.sql` se restauró y verificó en 1059 ms (`2026-12-06T23-54-16-666Z-FcF5SF`). [Salida completa](../../.ayp-local/evidencia-022/verificacion-completa.txt)

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Tarifario y cargos | Pasa en local | Libre S/ 0 y 10 %, Básico S/ 49 y 6 %, Negocio S/ 99 y 4 %, Profesional S/ 149 y 2 %. El acompañamiento y la activación quedan auditados, y una segunda activación da `ACTIVACION_YA_REGISTRADA`. [Integración 022](../../tests/integration/mensualidad.test.mjs) |
| AC-02 · Estado de cuenta | Pasa en local | Un comercio Negocio con acompañamiento, una venta de vitrina de S/ 40, una venta propia y la activación da S/ 349.60. Emitir otra vez devuelve el mismo estado. El mes en curso da `MES_ABIERTO`. La activación no se repite. Un cambio de Profesional a Libre dentro del mes cobra la cuota de Profesional. |
| AC-03 · Pagos | Pasa en local | Un pago parcial, `PAGO_EXCEDE_SALDO`, `FECHA_INVALIDA`, `IMPORTE_INVALIDO`, el pago del saldo, la anulación con motivo y `PAGO_ANULADO`. Tres eventos en la auditoría. |
| AC-04 · Dueño y permisos | Pasa en local | `encargado` y `cocina` reciben 403. El dueño ve solo sus estados, sin los pagos anulados ni quién los registró. A 390 px, el administrador emite y registra S/ 100 por Yape, y el dueño ve un saldo de S/ 99.00. [E2E 022](../../tests/e2e/mensualidad.test.mjs) · [Administración](../../.ayp-local/evidencia-022/022-admin-mensualidades.png) · [Dueño](../../.ayp-local/evidencia-022/022-gestion-plan.png) |

## Revisión de código

- **Permisos:** las rutas nuevas de administración pasan por la sesión del administrador y por el control de origen; la vista del plan exige el rol `dueno` y no recibe ningún identificador de comercio.
- **Concurrencia:** la emisión bloquea la fila del comercio y `UNIQUE(merchant_id, period)` impide los duplicados. El pago bloquea el estado de cuenta antes de calcular el saldo.
- **Datos:** todo el SQL va parametrizado y los importes son enteros en céntimos, con `CHECK` en la base, incluido el total igual a la suma de sus partes.
- **Corregido:** el dueño puede cambiar su plan desde «Configuración» (comportamiento de 001). Habría podido tener Profesional (2 %) todo el mes y pasar a Libre (S/ 0) antes de la emisión. Ahora cada cambio, del dueño o del administrador, queda en `plan_changes`, y el mes cobra la mayor cuota entre los planes vigentes.
- **Corregido:** se podía emitir un mes anterior al alta del comercio (`ANTES_DEL_ALTA`). Los comercios ficticios figuran dados de alta el 1 de enero de 2026 para poder ensayar meses pasados.

## Límites

- Las tarifas son las del [modelo de negocio](../../09_Modelo_de_Negocio_Huamanga.md) y las confirma el fundador antes de cobrar.
- No hay prorrateo ni descuentos. El comprobante electrónico se trata con un proveedor simulado en 024.
- El cambio de plan del dueño se aplica de inmediato a los pedidos nuevos, como antes. El fundador decide si debe pedir aprobación de AYP.
