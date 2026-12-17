# Caja propia de AYP

El fundador puede llevar un registro local de lo que efectivamente cobra y gasta. En esta instalación se trabaja con comprobantes ficticios. Una entrega completada genera un devengo. Para reconocer su cobro en caja, el fundador registra el comprobante cuando recibe el dinero que corresponde a AYP. Los cobros en custodia se rinden en el [panel de liquidaciones](http://127.0.0.1:3000/gestion/liquidaciones).

## Registrar o corregir un comprobante

Con el entorno local iniciado y sus migraciones aplicadas, ejecutar en PowerShell desde la raíz. Se usan céntimos enteros. El ejemplo representa S/ 99 recibidos por el primer mes de un comercio ficticio.

```powershell
pnpm caja registrar --referencia REC-A-001 --fecha 2026-11-19 --comercio A --concepto mensualidad --centimos 9900 --detalle "Primer mes de ensayo"
pnpm caja corte --desde 2026-11-01 --hasta 2026-11-30
```

Guardar la referencia del comprobante para poder repetir la carga. El sistema acepta un reintento idéntico y detecta las diferencias. Para corregir, registrar una reversión con fecha, nueva referencia y motivo. Si procede un valor corregido, ingresar otro comprobante. La corrección afecta al periodo de su fecha y conserva el asiento original.

```powershell
pnpm caja registrar --referencia AJ-A-001 --fecha 2026-11-20 --revierte REC-A-001 --detalle "Comprobante de ensayo atribuido a la sede equivocada"
```

| Conceptos admitidos | Qué registrar |
| --- | --- |
| `alta`, `mensualidad`, `renovacion`, `web`, `soporte` | Importe que AYP recibió del comercio. Registrar la primera cuota como mensualidad y cada renovación bajo su propio concepto. |
| `comision_cobrada`, `despacho_cobrado` | Solo la parte que recibió la plataforma. En un envío de S/ 9 con S/ 8 pactados para el operador, la retención de AYP es S/ 1. |
| `incentivo`, `costo_comercio`, `costo_reparto`, `gasto_comun` | Pagos realizados del propio dinero de AYP. Un incentivo pagado al aliado por captación es un egreso. Registrar cada gasto una vez, con su comprobante. |
| `retiro_fundador` | Importe retirado para gastos personales, identificado por separado. |

## Leer el corte mensual

El seguimiento comercial cuenta negocios distintos con al menos un pedido completado en cada semana, y negocios con renovaciones netas cobradas durante el periodo. Las semanas empiezan el lunes. Si el periodo empieza o termina entre semana, esa fila solo incluye los días seleccionados. El porcentaje de renovación requiere además conocer qué contratos vencían en esa ventana.

El periodo incluye ambos días en hora de Lima. **Actividad** cuenta pedidos recogidos y entregados, el valor de productos y el servicio del operador. **Devengo del periodo** suma la comisión por captación y la retención del envío al completarse la venta. **Caja por concepto** muestra los comprobantes ingresados y sus correcciones. La variación de caja resta los egresos y el retiro a los ingresos efectivamente registrados. El saldo del banco al cierre requiere sumar la caja inicial y contrastarla con el extracto.

Para la meta personal de **S/ 3.999 mensuales**, comparar el excedente antes del retiro de un mes completo, los compromisos próximos y la reserva disponible. Una base sin comprobantes devolverá cero aunque ya contenga pedidos. El costo de las horas aún sin pagar, los cobros atrasados y los indicadores del corredor se evalúan en el [acta de expansión](../evaluacion/criterios-y-acta.md). [Prueba de caja](../../tests/integration/caja-plataforma.test.mjs)
