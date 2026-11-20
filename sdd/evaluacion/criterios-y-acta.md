# Criterios y acta de evaluación SDD

Usar una copia del acta para cada función, alta de un comercio o decisión de expansión. Indicar versión, alcance, periodo y evidencia. Los criterios y umbrales son propuestas de evaluación. Este documento no registra pruebas ejecutadas, pilotos aprobados ni funciones publicadas.

## 1. Evaluación técnica de una función

| Decisión | Evidencia requerida | Responsable |
| --- | --- | --- |
| **Aprobar para desarrollo** | Especificación versionada con actor, problema, reglas, condiciones de aceptación, excepciones y prueba prevista para cada caso. Identificar las dependencias que condicionan el alcance, como pagos o disponibilidad del aliado. | Fundador y responsable del flujo en el comercio o el operador, según corresponda. |
| **Aprobar para publicación** | Ejecutar los casos en una versión identificada y un entorno de ensayo. Registrar fecha, datos de prueba, pasos, resultado observado, evidencia y estado de cada caso. Los casos obligatorios deben pasar. Verificar la reversión y el seguimiento de pedidos aceptados antes de habilitar el alcance acordado. | Implementador ejecuta y registra. Fundador revisa y acuerda la salida con el responsable del flujo. |
| **Registrar publicación** | Registrar la fecha efectiva, versión, comercios, sedes, canales y funciones habilitados. Confirmar el acceso público y el primer recorrido real de cada canal cuando ocurra. Guardar el contacto de soporte y la versión recuperable. | Fundador, con confirmación del encargado del local y del aliado si se habilita delivery. |

Aplicar los casos de la ficha de cada función. Para un flujo crítico de venta o despacho, comprobar los siguientes puntos según su alcance.

- **Dos instalaciones.** Dar de alta dos comercios con cartas, precios, usuarios y sedes separados. Conectar una segunda web con diseño y navegación distintos al mismo panel y operaciones de compra. Completar pedido desde ambas webs y desde la app común, comprobar catálogo y origen, y verificar que la segunda instalación reutiliza las reglas de precio, comisión y despacho. Registrar las horas y qué cambios exigió el segundo frontend.
- **Acceso por rol.** Probar con dueño, encargado, cocina y, cuando participe, operador. Intentar acceder a pedidos, exportaciones y liquidaciones fuera del comercio, sede o rol, inclusive por enlace directo. Cocina puede marcar listo, el aliado ve los encargos que le corresponden y los saldos quedan restringidos a roles autorizados.
- **Estados e importes.** Recorrer confirmación, preparación, listo y recojo o entrega. Probar rechazo, cancelación, agotado y reintento. Verificar que los importes de un pedido confirmado se conservan, que un aviso repetido genera un solo pedido, viaje, cargo o ajuste según el caso, y que no se omiten estados al pasar entre sistemas.
- **Retiro y continuidad.** Si falla un caso obligatorio, devolver la función a ajuste. Si ya está publicada y el fallo compromete permisos, importes, cobros o atención, deshabilitar el flujo afectado o restaurar la versión compatible por comercio y comprobar el recorrido de recuperación. Identificar y atender los pedidos aceptados y conciliar sus saldos. Si falla el aliado, suspender las nuevas cotizaciones de la franja afectada y conservar el seguimiento de los viajes en curso.

El resultado de un caso puede ser **pasa, falla, bloqueado o no ejecutado**. Registrar los motivos de los dos últimos. Una captura de un diseño o una simulación de pago solo respalda el entorno y el caso que muestra. [Aceptación del pedido con recojo](../../specs/001-pedido-con-recojo/aceptacion.md) · [Alta y segunda web](../../10_Implementacion_por_Negocio.md)

## 2. Evaluación del piloto por comercio

Antes del turno, el fundador y el dueño confirman la ficha, versión de la web, carta, horario, canal, precio y responsable. El encargado prueba actualizar disponibilidad, operar un pedido con sus propios permisos y explicar un saldo. Si habrá reparto real, el aliado confirma cobertura, cupo y condiciones de cobro, incidencias y liquidación. Si aún no hay acuerdo, se puede evaluar recojo con su propio alcance.

Por comercio, usar pedidos identificables, movimientos efectivamente cobrados y el cierre del turno. Registrar origen, modalidad, reclamos, tiempo de alta y atención, pagos y conciliación. Guardar ensayos por separado. Para evaluar el primer grupo de tres comercios se proponen estas metas agregadas:

| Indicador | Qué se cuenta | Evidencia y responsable |
| --- | --- | --- |
| Pedidos reales completados | ≥20 pedidos únicos que llegaron a recojo o entrega. Mostrar también `completados / pedidos reales confirmados` del mismo periodo. | Bandeja por comercio y canal, validada por el encargado. |
| Pedidos reales con entrega | ≥10 de esos pedidos. Mostrar `pedidos completados con entrega / pedidos reales completados`. | Cruce de pedidos y viajes por referencia, validado por fundador y operador. |
| Mensualidades cobradas | ≥2 cobros efectivos de mensualidad al precio probado. Mostrar `comercios que pagaron / comercios a los que se ofreció ese mismo plan y precio`. | Cobros conciliados con el plan. El fundador registra activaciones y devoluciones por separado. |
| Reclamos y cierre | Contar pedidos reales confirmados con algún reclamo, una vez por pedido, y dividirlos entre los pedidos reales confirmados. Mostrar además `reclamos resueltos / reclamos registrados`, abiertos, antigüedad y causa. Las liquidaciones vencidas deben cuadrar. | Registro de casos, responsable asignado y cierre. Fundador consolida. Comercio y operador confirman los casos que les corresponden. |

Si un denominador es cero, marcar **sin base**. Si falta evidencia o una condición del piloto, indicar **pendiente** y precisar qué alcance puede evaluarse. Una demostración no cuenta como venta y un contrato pendiente de cobro no cuenta como mensualidad pagada. [Análisis y umbrales de validación](../../05_Analisis_y_Potenciacion_del_Negocio.md) · [Plan de comercio y gestión](../../07_Plan_SDD_Comercio_y_Gestion.md)

## 3. Evaluación de expansión

El fundador revisa una ventana de cuatro semanas consecutivas y presenta resultados por comercio, canal y, para reparto, operador, zona y franja. Fijar las fechas y las reglas antes de sumar. Incluir viajes con ventana prometida vencida al corte, para comparar solicitudes y resultados de la misma cohorte.

| Aspecto | Indicador y criterio propuesto | Evidencia |
| --- | --- | --- |
| Reparto | ≥60 entregas completadas en cuatro semanas. Cumplimiento ≥90% = `completadas / solicitudes confirmadas y aceptadas`. Puntualidad ≥85% = `completadas dentro de la ventana prometida / completadas`. Medir rechazos por falta de cupo sobre solicitudes únicas recibidas por el operador en la zona y franja pactadas. Anotar los demás motivos por separado. | Registro de solicitudes y viajes con ventana, estado y hora final. El aliado confirma cupo, incidentes y tiempos. |
| Comercio | ≥4 comercios activos en cada semana, con al menos un pedido real completado cada uno. ≥2 renovaciones efectivamente cobradas al precio evaluado. Mostrar `comercios que renovaron / comercios cuyo periodo venció y podían renovar` y minutos de atención por cuenta. | Pedidos, cobros conciliados y horas. Fundador y encargados validan. |
| Captación de la app | Para ampliar promoción, buscar ≥20 compras completadas y originadas en la app, en ≥2 negocios, ≥10 compradores identificados como nuevos para el local y contribución positiva atribuible. Mostrar `compradores nuevos confirmados / compradores de la app cuyo historial pudo verificarse` y cuántos quedaron sin verificar. | Origen del pedido, evidencia de captación y costos de campaña. Fundador y comercios verifican con los datos mínimos necesarios. |
| Calidad y continuidad | Revisar reclamos, tiempo de resolución, faltantes de capacidad y posibilidad de sostener el corredor inicial. Resolver incidentes críticos de permisos, cobros y pedidos detenidos antes de ampliar. Si se ofrece respaldo, probar cambio de operador sin duplicar un viaje. | Registro de atención, acta de contingencia y capacidad confirmada por franja. |
| Margen y caja | Exigir contribución positiva en la línea que se amplía, con costos observados y soporte imputado. Durante un ensayo o piloto acotado, una contribución de S/0 permite continuar solo si el acta registra la decisión, el alcance, el motivo y la fecha de revisión. Mantener conciliación al día y 13 semanas de caja proyectada que cubra obligaciones y preserve la reserva de S/550. | Cierre operativo, extractos, liquidaciones y flujo semanal. El fundador revisa y el operador confirma sus saldos. |

**Cómo leer el cierre.** Separar mensualidades y acompañamiento, activaciones, comisión de marketplace, ingresos de despacho e incentivos. La comisión de venta propia es 0%. Si la plataforma cobra el envío y liquida al socio, su ingreso logístico es la retención pactada. Si el socio cobra, el ingreso de la plataforma es solo el cargo de despacho acordado, si existe. El importe del operador cubre su servicio y él administra los pagos a sus motorizados. Separar fondos de comercios, operador y propinas de la caja libre. Calcular la contribución restando pasarela, costos variables, incidencias y tiempo de coordinación atribuibles una vez. Para el resultado de cada línea, imputar los gastos compartidos con un criterio documentado. Contrastar el resultado de caja con el retiro objetivo de S/3,999 por separado. El presupuesto del negocio es S/2,850 y cualquier aporte del aliado requiere confirmación. [Estrategia de escalabilidad](../../06_Estrategia_SDD_y_Escalabilidad.md) · [Plan del aliado](../../08_Plan_SDD_Delivery.md) · [Modelo consolidado](../../09_Modelo_de_Negocio_Huamanga.md)

## 4. Acta de decisión

Para una evaluación técnica, duplicar la siguiente fila por escenario. Vincular la evidencia con datos ficticios o anonimizados.

| Caso AC | Fecha y versión | Rol, sede y pasos ejecutados | Resultado esperado | Resultado observado | Pasa, falla, bloqueado o no ejecutado | Evidencia y responsable |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

| Campo | Registro |
| --- | --- |
| Fecha, periodo y responsables | |
| Evaluación y alcance exacto | |
| Versión y entorno, si aplica | |
| Estado de la función, si aplica | |
| Casos ejecutados y pendientes o indicadores con numerador y denominador | |
| Evidencia vinculada | |
| Resultado financiero y diferencias pendientes de conciliación | |
| Motivo del dictamen y condiciones de revisión | |
| Acciones, responsables y fechas | |
| Próximo corte y responsables que confirman | |

**Dictamen**

- [ ] **Seguir.** Indicar si autoriza desarrollo, publicación, continuidad del piloto o expansión, y precisar el alcance autorizado.
- [ ] **Ajustar.** Identificar qué corregir, qué permaneció habilitado, quién actúa y qué evidencia permite reevaluar.
- [ ] **Pausar.** Indicar el alcance a retirar o congelar, cómo se atenderán pedidos y saldos pendientes, y en qué condiciones se reconsiderará.

Para hallazgos de campo y fuentes, enlazar el [registro de evidencia](../investigacion/registro-de-evidencia.md) desde el acta. Guardar los resultados observados y la decisión aquí, conservando el detalle de cada caso en su ficha.
