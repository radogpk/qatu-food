# Evaluar un corredor

El informe permite comprobar con qué muestra se calculan el cumplimiento, la puntualidad, la falta de cupo y las renovaciones. Las fechas son días completos de Lima. Elegir un periodo que ya concluyó. La consulta lee PostgreSQL y acepta observaciones guardadas en un archivo JSON de esta computadora. Los resultados de una muestra ficticia sirven para ensayar el cálculo de los [criterios de expansión](../evaluacion/criterios-y-acta.md).

```powershell
node --env-file=.env.local scripts/evaluar-corredor.mjs --desde 2026-10-05 --hasta 2026-11-01 --sedes A1,B1 --operador aliado-demo --zona Centro --franja Almuerzo
```

Para incorporar el material de campo, añadir `--observaciones .ayp-local/observaciones-corredor.json`. El archivo debe corresponder al mismo periodo, sedes, operador, zona y franja. Omitir `--franja` incluye todas las franjas. En el archivo se puede omitir ese campo o escribir `null` para el mismo alcance.

| Indicador | Numerador y denominador |
| --- | --- |
| Actividad comercial | Comercios distintos de las sedes elegidas con al menos un pedido completado en cada semana. Usa la fecha del cobro al recojo o de la entrega efectiva. Incluye la actividad de esas sedes en todas las zonas. Una semana parcial solo abarca los días del periodo. |
| Solicitudes y aceptación | Viajes del operador y las sedes seleccionadas, en la zona y franja del filtro, con fecha de servicio en el periodo y creados antes del corte. Los eventos de aceptación y entrega se cuentan únicamente si ocurrieron antes del fin del último día. |
| Cumplimiento | Entregas completadas sobre solicitudes aceptadas con ventana prometida vencida al corte. Guardar la ventana original por referencia, la hora en que se pactó y la fuente. La franja del sistema por sí sola carece del plazo exacto. |
| Puntualidad | Entregas dentro de su intervalo prometido (ambos extremos incluidos) sobre entregas completadas de la cohorte vencida. Una aceptación sin plazo verificable suspende los porcentajes de la cohorte y se informa por separado. |
| Falta de cupo | Solicitudes únicas recibidas por el operador y rechazadas por cupo sobre el total de solicitudes únicas recibidas. Combina referencias internas y las que recibió por fuera del sistema. Para una referencia interna se exige un rechazo registrado. Una mera consulta de disponibilidad del comprador no cuenta como solicitud recibida. |
| Renovación | Comercios distintos con vencimiento elegible observado y renovación cobrada al precio pactado, sobre todos los comercios distintos con vencimiento elegible en la ventana. El comprobante debe estar en caja y seguir vigente al corte. Una cuota anticipada se admite cuando la ficha del vencimiento identifica ese comprobante. Una referencia desconocida deja el porcentaje pendiente de conciliación. |

Las solicitudes externas completan el denominador de falta de cupo. El cumplimiento y la puntualidad describen los viajes con trazabilidad en el sistema. Los conteos siguen visibles sin observaciones suficientes. En esos casos el porcentaje es `null`. El estado «sin denominador» representa cero oportunidades con cobertura completa. La regla de expansión de cuatro semanas requiere elegir las cuatro semanas consecutivas y evaluar también margen, soporte y evidencia de comercios reales. [Corte de caja](caja-de-la-plataforma.md)

## Formato de las observaciones

Este ejemplo ilustra el formato. Sustituir las referencias y las fuentes por las que correspondan al periodo observado. `coberturaCompleta` afirma que se contrastó el registro completo del alcance. Usar `false` cuando el registro solo cubra una parte. El informe siempre identifica su entorno de ensayo.

```json
{
  "version": 1,
  "alcance": {"desde":"2026-10-05","hasta":"2026-11-01","sedes":["A1","B1"],"operador":"aliado-demo","zona":"Centro","franja":"Almuerzo"},
  "plazos": [
    {"referencia":"AYP-REFERENCIA","pactadoEn":"2026-10-28T10:00:00-05:00","inicio":"2026-10-28T12:00:00-05:00","fin":"2026-10-28T13:00:00-05:00","fuente":"Ficha de confirmación de muestra"}
  ],
  "solicitudes": {
    "coberturaCompleta":false,"fuente":"Cuaderno de turno de muestra",
    "registros":[{"referencia":"SOL-CAMPO-1","sede":"A1","fechaServicio":"2026-10-28","recibidaEn":"2026-10-28T11:00:00-05:00","resultado":"sin_cupo","fuente":"Solicitud identificada por el aliado"}]
  },
  "renovaciones": {
    "coberturaCompleta":false,"fuente":"Registro de vencimientos de muestra",
    "registros":[{"comercio":"A","vencimiento":"2026-10-28","precioCentimos":9900,"comprobante":"REC-A","fuente":"Ficha mensual del comercio"}]
  }
}
```

En solicitudes, usar `otra` para un contacto externo recibido y aceptado o rechazado por otro motivo. Si la solicitud también está en el sistema, usar su misma referencia para contarla una sola vez. En renovaciones, omitir `comprobante` si el registro completo confirma que el vencimiento quedó impago. Los nombres y teléfonos de compradores quedan fuera del archivo.

Cuatro pruebas automatizadas usaron seis solicitudes internas, cinco aceptadas y dos entregadas al corte. Una tenía ventana todavía vigente. En la muestra con fuentes, se obtuvo cumplimiento de **2/4**, puntualidad de **1/2**, rechazo por falta de cupo de **2/8** y renovación de **1/2**. La misma muestra sin fuentes devolvió los conteos internos y porcentajes pendientes. [Pruebas reproducibles](../../tests/integration/evaluacion-corredor.test.mjs) · [Herramienta](../../scripts/evaluar-corredor.mjs)
