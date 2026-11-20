# Plataforma de comercio local de Huamanga con delivery aliado

**Propuesta de negocio · 19 de noviembre de 2026**

Un restaurante de Huamanga publica su carta una sola vez. Sus clientes habituales pueden pedir desde una web con el nombre del local. Quienes todavía no lo conocen pueden encontrarlo en una aplicación que reúne a los negocios de su zona. Los dos pedidos llegan a la misma bandeja. La cocina confirma la preparación y, cuando el comprador elige entrega, una empresa de delivery aliada asigna uno de sus motorizados.

El fundador aporta y mantiene la tecnología. El operador aporta su red de reparto. Ambos salen a buscar comercios. La propuesta crea dos líneas comerciales sobre la misma plataforma: venta y gestión por suscripción para los negocios, y coordinación de entregas bajo un acuerdo con el operador. El punto de entrada es la gastronomía de Huamanga. La expansión se hará por zonas y ciudades donde se puedan sostener las ventas y cumplir las entregas.

## Qué compraría cada participante

| Participante | Qué obtiene | Qué haría que siga usando el servicio |
| --- | --- | --- |
| Restaurante | Web con su marca, presencia en la app común, un panel de pedidos y acceso al reparto en horarios confirmados. | Que el personal dedique menos tiempo a completar direcciones y buscar motos, que sus clientes vuelvan y que pueda verificar cada cobro. |
| Comprador | Un enlace para volver a su restaurante favorito y una app para descubrir opciones abiertas que atienden su dirección. Ve el total, elige recojo o delivery y conoce el estado. | Encontrar disponibilidad real, recibir el pedido en la ventana ofrecida y saber a quién acudir si algo sale mal. |
| Empresa de delivery | Encargos de distintos comercios en una misma zona, con dirección, hora de recojo y liquidación identificables. Puede aportar comercios de su cartera. | Que los viajes sean rentables, haya menos espera en cocina y se respeten las tarifas y los plazos pactados. |

El primer comercio ideal es una pizzería, hamburguesería o pollería independiente que ya venda por WhatsApp, tenga clientes recurrentes y pueda mostrar cuánto tiempo o dinero pierde en pedidos incompletos, errores o falta de reparto. En una visita conviene observar un turno y reconstruir un pedido problemático. Ese caso permite demostrar qué parte del trabajo merece una mensualidad.

## Qué incluye el producto

La [guía de implementación por negocio](10_Implementacion_por_Negocio.md) define cómo configurar cada comercio, qué debe hacer su panel y cómo sustituir por completo el diseño de su web.

- **Web de cada negocio.** Carta, precios, disponibilidad, promociones, horarios y enlace propio para comprar. El comercio puede compartirlo por WhatsApp y colocar su QR en caja o empaques. Los pedidos originados allí tienen 0% de comisión de venta.
- **Aplicación de todos los negocios.** El cliente encuentra negocios de su zona, consulta sus productos y compra a un comercio por pedido. La primera entrega permite pedir para recojo desde el navegador del teléfono. La propuesta para Android e iOS es una app común en Flutter con Dart. El mismo comercio aparece en los dos sistemas y administra una sola carta. La decisión de invertir en tiendas tendrá en cuenta la recompra, la ventaja para los clientes y el costo de mantener ambas versiones. [Plan de la app móvil](sdd/arquitectura/app-movil.md)
- **Gestión del negocio.** El encargado administra la carta de ambos canales, acepta o rechaza pedidos, registra preparación y recojo y revisa ventas, incidencias y saldos por origen. La siguiente etapa amplía la gestión hacia caja y cierre de turno, mesas y cocina. Inventario, costos y fidelización entran cuando los comercios los usen y paguen por ellos.
- **Despacho para el aliado.** Un panel móvil o una integración con su sistema informa cobertura, tarifa y estado del viaje. El despachador asigna al motorizado. También puede recibir un encargo originado por teléfono o WhatsApp de un comercio que solo necesita reparto.

La vitrina tendrá una identidad visual ayacuchana. Cada negocio aportará las fotos y los nombres de los platos que realmente vende. El fondo marfil, el botón rojo arcilla y un motivo floral inspirado en las puertas del retablo darán continuidad a la compra entre locales. En su web propia, cada negocio podrá expresar su marca con un diseño completamente distinto. [Guía visual y referencias](sdd/diseno/guia-visual-ayacucho.md)

## Cómo gana dinero la plataforma

Los precios siguientes son propuestas para probar con comercios. El piloto debe dejar claro qué funciones están disponibles al contratar, cuánto se cobrará al renovar y qué precio corresponde a servicios opcionales.

| Concepto | Propuesta para el piloto | Quién paga y cuándo |
| --- | --- | --- |
| Suscripción y comisión de la app | Libre S/ 0 + 10%, Básico S/ 49 + 6%, Negocio S/ 99 + 4%, Profesional S/ 149 + 2%. | El comercio elige un plan. Paga la mensualidad correspondiente y el porcentaje sobre los productos de ventas completadas que se originaron en la app común. |
| Acompañamiento | S/ 100 adicionales al mes por actualización agrupada de carta, reporte y seguimiento. Negocio acompañado suma S/ 199 y Profesional acompañado suma S/ 249. | Solo el comercio que delega esas tareas. El alcance y la frecuencia quedan escritos. |
| Activación delegada | S/ 149 por única vez, por carga inicial de carta, QR, configuración y capacitación. | El comercio que contrata la puesta en marcha. Esta entrada se registra aparte de las mensualidades. |
| Coordinación del delivery | Tarifa del envío menos importe pactado con el aliado bajo el esquema de intermediación. Otra opción es que el operador cobre el envío y pague un cargo acordado por despacho. | Normalmente paga el comprador. El comercio puede subsidiar una promoción. La remuneración propia depende del acuerdo y los costos de cobro. |

El tarifario original ofrece la web personalizada desde Básico. Para el piloto propongo una web básica a cada participante para probar los dos canales. El acuerdo de prueba debe indicar qué modalidad conservará al terminar. Fotografía, gestión de campañas y trabajo para sucursales adicionales pueden cotizarse cuando se soliciten.

**Ejemplo de un pedido.** Una familia compra S/ 40 de productos de una pollería en plan Negocio y paga S/ 9 de envío. Para ilustrar el cálculo, supongamos que el operador cotiza S/ 8 por ese servicio. El cliente paga S/ 49 en ambos canales.

| Origen de la compra | Le corresponde al comercio | Le corresponde al operador | Ingreso bruto de la plataforma |
| --- | ---: | ---: | ---: |
| QR o web propia de la pollería | S/ 40.00 | S/ 8.00 | S/ 1.00 de despacho |
| Descubrimiento y compra en la app común | S/ 38.40 | S/ 8.00 | S/ 2.60 entre comisión y despacho |

Se trata de un ejemplo antes de procesamiento, devoluciones, incidencias e impuestos. Los S/ 8 son el precio del operador por el servicio completo. El pago a sus motorizados lo gestiona bajo las condiciones acordadas con su red. El esquema anterior de 88/12 correspondía al supuesto de afiliación directa y queda como antecedente. Una recompra iniciada desde el enlace propio conserva su 0% de comisión aunque el teléfono abra la app. Los fondos de comercios, operador y propinas se concilian antes de determinar la caja disponible.

## La alianza que propondría al operador

Ofrecería un piloto de 30 días en un corredor donde el operador ya atienda pedidos. El fundador prepara las aplicaciones, capacita a los comercios y responde por el funcionamiento del sistema. El operador designa un responsable por turno, declara su capacidad, asigna motos y atiende las incidencias de reparto. El restaurante responde por disponibilidad, preparación y empaque. Para el comprador hay una sola entrada de ayuda y una persona responsable de comunicar la solución.

Ambas partes pueden presentar prospectos. Se registra quién presentó al negocio, quién realiza la visita y quién lo incorpora. Si se pacta una recompensa por captación, propondría pagarla tras la primera renovación cobrada. El origen del comercio, el origen de cada compra y el operador del viaje son tres datos separados.

Antes de ofrecer entregas, el piloto necesita un acuerdo sobre zona y turnos, tarifa y espera, cupo, tiempo de respuesta, quién cobra en cada medio, quién asume fallos y devoluciones, cómo se distribuyen las propinas y cuándo se liquida. También deben acordarse los permisos de uso del software y la marca, los datos necesarios para entregar y la continuidad de los pedidos si termina la colaboración. La búsqueda del aliado está pendiente. El modelo financiero no supone aportes monetarios, exclusividad ni reparto de participaciones societarias.

## Cómo conseguir comercios y compradores

Las visitas arrancan con una demostración de dos pedidos al mismo local. El dueño ve el pedido de su QR, luego el de la app, prepara ambos y comprueba cuánto le corresponde en cada caso. Los primeros casos de venta deben mostrar una mejora medible frente a la semana anterior, por ejemplo menos minutos de confirmación, menos pedidos incompletos o compras nuevas con margen para el local.

El comercio promociona su web entre los clientes que ya tiene. La plataforma y el aliado promocionan la app común en la zona cubierta, vinculando cada campaña a un enlace identificable. Una variedad pequeña de negocios realmente disponibles en la misma franja da al comprador una razón para abrirla. Se mide cuánto cuesta conseguir su primera compra, cuántos repiten a 30 días y qué aporte dejan después de promociones. Los pedidos trasladados desde WhatsApp pueden ahorrar trabajo al comercio. Para justificar inversión en captación se medirán además compradores nuevos y pedidos adicionales.

## Capital, dedicación y viabilidad

El capital previsto del fundador es **S/ 2,850**, con S/ 2,300 asignables por etapas y S/ 550 de reserva. Dentro de lo asignable, los S/ 250 antes destinados al alta de motorizados podrían financiar pruebas con el socio y S/ 350 están previstos para contingencias logísticas. Conviene revisar semanalmente 13 semanas de caja con cobros efectivos, obligaciones con terceros, gastos y retiro personal. Los meses disponibles de respaldo personal siguen por precisar.

La meta personal es **S/ 3,999 al mes**. Una combinación ilustrativa de 12 negocios a S/ 199 y 12 a S/ 249 produce S/ 5,376 de mensualidades. Con S/ 30 de costo variable de caja por cuenta y S/ 450 de gastos fijos totales quedarían **S/ 4,206** antes de impuestos y reservas. El cálculo supone que reparto y marketplace cubren sus propios costos, y que los costos por cuenta contemplan la atención y el cobro acordados. El margen sobre la meta sería de S/ 207. Alcanzar esas 24 cuentas y retenerlas exige comprobar disposición a pagar y horas del fundador por negocio.

## Lanzamiento y expansión

| Etapa | Acción | Evidencia para decidir |
| --- | --- | --- |
| Días 1–14 | Comparar operadores candidatos, documentar tarifas y capacidad por turno. Reunir 20 prospectos, observar al menos ocho flujos de pedido y presentar la oferta a tres comercios de la misma zona. | Un operador dispuesto a probar condiciones concretas y un primer pago por un servicio entregable. Mientras se confirma cobertura, web y app pueden probar compras para recojo. |
| Días 15–30 | Publicar los tres negocios con compra desde ambos canales. Probar cotización, entrega, cancelación, reclamo y cierre. | Objetivos iniciales de 20 pedidos reales completados, al menos 10 de ellos con entrega, dos mensualidades cobradas y todas las liquidaciones cuadradas. |
| Días 31–90 | Observar renovaciones al precio probado, ajustar la oferta y medir compras repetidas en la app y calidad por franja. | Para ampliar reparto, probar cuatro semanas con 60 entregas completadas, al menos 90% de cumplimiento sobre solicitudes aceptadas, 85% de puntualidad sobre entregas completadas y contribución positiva. Registrar también los rechazos por falta de cupo. Para ampliar comercio, buscar dos renovaciones cobradas y cuatro negocios activos cada semana. |
| Días 91–180 | Repetir el lanzamiento en un corredor próximo con catálogo, horarios, tarifa, soporte y operador configurables. Evaluar apps en tiendas y nuevos módulos de gestión a partir de uso y costo. | Mantener el servicio del primer corredor y comprobar que el siguiente puede cubrir captación, soporte y reparto. Abrir otra ciudad requiere validar su propia demanda y capacidad en hora punta. |

Estos umbrales sirven para decidir cuánto invertir. Si los comercios renuevan pero la app trae pocos compradores, se mantiene el canal propio y se ajustan surtido y captación. Si hay pedidos pero falta capacidad logística, se limita el cupo, se renegocia la franja o se incorpora un segundo operador verificado. La carta, la web, los pedidos y la relación con los comercios deben poder continuar al cambiar de operador.

La primera versión utiliza una plataforma compartida, con permisos por comercio y operador. Para cada función crítica se escribe una especificación comprobable. Por ejemplo, dos avisos de entrega del mismo viaje deben producir una sola liquidación. El crecimiento se construye sobre reglas de precios, coberturas y cuentas que se configuran por sede y ciudad. Los detalles de ejecución están en la [estrategia de escalabilidad](06_Estrategia_SDD_y_Escalabilidad.md), el [plan de web, app y gestión](07_Plan_SDD_Comercio_y_Gestion.md) y el [plan de delivery con aliado](08_Plan_SDD_Delivery.md).

La [guía de trabajo SDD](sdd/README.md) reúne la investigación de campo, la primera función preparada para desarrollo, sus pruebas de aceptación y los criterios para decidir si ampliar cada línea de negocio.

## Presentación breve para un posible aliado

> Queremos que los negocios de Huamanga puedan vender desde su propia web y desde una app donde los vecinos encuentren qué pedir. Nosotros ponemos las aplicaciones, incorporamos las cartas y damos soporte. Les proponemos captar comercios juntos y que su empresa atienda los envíos dentro de las zonas y horarios que pueda cubrir. Empecemos con tres restaurantes, acordemos la tarifa por viaje y revisemos juntos los pedidos, la puntualidad y lo que gana cada parte al cerrar el primer mes.
