# Plan de liquidación local

La vista `entregas_para_liquidar` del despacho integrado entrega únicamente referencias completadas, atribución y valores históricos. La consulta filtra el intervalo de medianoche a medianoche en America/Lima y la sede de la sesión. Se mantiene fuera del cálculo cualquier rendición del laboratorio.

1. En PostgreSQL conservar la rendición original y un posible ajuste exacto por referencia. Monto esperado = productos + envío. Saldo por rendir = esperado − rendido − ajuste.
2. Para cada entrega repartir el total entre comercio (productos − comisión), operador (tarifa del operador) y plataforma (comisión + envío − tarifa del operador).
3. Serializar las escrituras por sede y fecha. Antes de cerrar comprobar la huella de las filas observadas, que cada saldo sea cero y que todas tengan rendición. Guardar una constancia con valores históricos por referencia en la misma transacción. Una entrega posterior a un corte del mismo día pasa a un corte complementario.
4. En el panel del dueño presentar las referencias abiertas y los cortes con opción de descarga. Probar un día sin movimientos, diferencias de signos opuestos y el reintento de un cierre cuando ya entró otra entrega.

La custodia y el cronograma de pagos se acuerdan con el operador antes del piloto real. El registro local admite únicamente importes de ensayo.

## Repetir la comprobación

Con la base local iniciada y la versión web compilada, ejecutar desde la raíz. Ambos comandos usan bases temporales con datos ficticios.

```powershell
node --env-file=.env.local --test tests/integration/liquidacion.test.mjs
node --env-file=.env.local tests/e2e/ejecutar.mjs tests/e2e/liquidacion.test.mjs
```

Para una demostración manual, entrar como dueño en gestión y abrir «Liquidaciones de reparto». Seleccionar el día en que el aliado marcó entregado el pedido. El formulario acepta importes con punto o coma decimal. Registrar primero lo rendido por referencia. Si hubo una diferencia explicada, documentar el ajuste y su motivo. Al cerrar, la constancia descargada en JSON indica la sede, la fecha, la moneda PEN, el valor en céntimos de cada partida y quién hizo el registro.
