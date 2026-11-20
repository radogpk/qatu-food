# Plan SDD de comercio y gestión para restaurantes

Para dar de alta un local, definir sus permisos o publicar una web con diseño exclusivo, seguir la [guía de implementación por negocio](10_Implementacion_por_Negocio.md).

## Oferta y alcance inicial

Cada negocio tiene una web con su marca y una ficha en la **app multimarca de Huamanga**. La app permite descubrir comercios, consultar sus cartas y comprar desde el piloto. Está incluida en todos los planes. El primer grupo reúne restaurantes del mismo corredor. Una carta alimenta la web y la app. Cada compra genera un solo pedido a un negocio, con recojo o delivery según cobertura.

El fundador aporta las aplicaciones, configura el catálogo inicial, capacita y atiende incidencias de la plataforma. Busca una empresa de delivery con motorizados. Una vez cerrada la alianza, esta empresa asigna viajes, coordina entregas y resuelve incidencias del reparto. El restaurante publica precios, horarios y disponibilidad, confirma pedidos y avisa cuando están listos. Su panel reúne pedidos, preparación, entregas, cobros e incidencias, con acceso delimitado por comercio. El canal propio conserva el 0% de comisión de venta. Envío y procesamiento se informan por separado.

Ambas partes prospectan comercios y acuerdan quién lleva cada incorporación. Registran por separado quién presentó al comercio, dónde se originó el pedido y quién hace la entrega. Los incentivos por incorporación se acuerdan aparte. Se informa el uso de datos y se solicita consentimiento cuando corresponda. Para cotizar se comparte la zona. El aliado recibe dirección y contacto para los repartos que acepta, con acceso limitado a la entrega y sus incidencias.

DoorDash sincroniza carta y gestión entre canales. Uber Direct admite reparto de pedidos propios. El aliado, su cobertura y tarifas en Huamanga están por definir. [DoorDash Direct Ordering](https://merchants.doordash.com/en-us/products/online-ordering) · [Uber Direct](https://merchants.uber.com/uber-direct.html)

## Qué se cobra y qué se mide

El [tarifario original](02_Modelo_Comercial_y_Financiero.md) plantea Libre S/0 y 10%, Básico S/49 y 6%, Negocio S/99 y 4%, y Profesional S/149 y 2%. Los porcentajes aplican a ventas originadas en la vitrina común y completadas, sobre el importe de los productos. Si un enlace propio abre esa misma compra en la app, conserva el 0% de origen directo. El tarifario original reservaba la página propia para Básico. En el piloto se propone dar una web básica de marca y presencia en la app a cada participante, con niveles de gestión y soporte por definir. Un pedido propio recibido por WhatsApp mantiene su origen al registrarlo. Caja, mesas, inventario y fidelización quedan fuera del compromiso inicial.

Se puede probar un servicio acompañado por **S/199 o S/249 mensuales en total**. Negocio a S/99 más S/100 de acompañamiento suma S/199 y conserva el 4% sobre ventas de la app. Profesional a S/149 más S/100 suma S/249 y conserva el 2%. Antes de vender uno, acordar funciones disponibles, soporte, una actualización agrupada de carta y el reporte. La activación opcional de **S/149 por única vez** cubre entregables como carga inicial, QR y capacitación. Registrar precio, pago y renovación. Todos los parámetros son hipótesis.

Medir mensualidades y comisiones efectivamente cobradas. Registrar aparte la activación, los incentivos de captación y la liquidación de cada entrega. Restar herramientas, procesamiento asumido, movilidad, apoyo e incidencias. Medir minutos de incorporación y soporte. Con S/199 de mensualidad, S/30 de costo variable y S/450 fijos, se requieren 27 pagadores para cubrir un retiro de S/3,999 antes de impuestos y reservas. Proteger los S/550 de reserva dentro del capital de S/2,850 y liberar gasto según cobros y uso. [Análisis de costos y retiro](05_Analisis_y_Potenciacion_del_Negocio.md#la-meta-personal-exige-cambiar-la-escala-económica)

## Etapas y decisiones

| Días | Acciones y evidencia |
| --- | --- |
| 0–14 | Identificar 20 prospectos cercanos, observar ocho flujos y buscar tres restaurantes para un piloto pagado. Evaluar al posible aliado y acordar por escrito cobertura, atención, datos, cobros y captación antes de ofrecer su delivery. |
| 15–30 | Publicar las webs y lanzar un piloto funcional de la app, con descubrimiento y compra en el mismo flujo. Difundir los QR propios y el enlace común por separado. Buscar 20 pedidos reales completados y dos mensualidades cobradas. Probar recojo y ensayar el delivery desde ambos canales. Habilitar entregas reales del aliado después del acuerdo y de verificar el flujo. |
| 31–90 | Buscar dos renovaciones y cuatro negocios activos por semana. Comparar margen, confirmación, soporte, errores y pedidos por canal. Medir conversión y recompra en la app y puntualidad de las entregas con el aliado. |
| 91–180 | Sumar negocios en la misma zona si las renovaciones y el aporte cubren la capacidad adicional. Decidir cuándo llevar a tiendas la aplicación móvil planificada para iOS y Android, según recurrencia, costo y ventajas de la experiencia nativa. |

La primera entrega permite comprar para recojo en el navegador móvil. Para la futura distribución en Android e iOS se propone una sola app de compradores en Flutter con Dart, conectada a la misma API v1 que las webs y el panel. [Arquitectura y pruebas por plataforma](sdd/arquitectura/app-movil.md)

Ampliar la promoción de la app cuando aporte, en cuatro semanas, 20 pedidos completados a dos o más restaurantes, diez compradores nuevos para esos negocios y contribución positiva después de promoción, cobros y soporte atribuibles. La primera compra es una señal inicial de captación. Si hay uso directo y poca captación, ajustar surtido, horarios o difusión. Si tras dos ciclos faltan renovaciones o el soporte absorbe el aporte, revisar alcance, segmento o precio.

## Primeras fichas de desarrollo guiado por especificaciones

### 1. Carta compartida y permisos por comercio

**Dado** un responsable autorizado de un restaurante con una carta publicada, **cuando** cambia el precio o marca un producto como agotado, **entonces** su web y su ficha en la app muestran la misma disponibilidad y precio. Los pedidos confirmados conservan sus importes. Cada responsable accede únicamente a la gestión de su comercio.

**Tareas verificables.** Preparar dos comercios ficticios y sus responsables. Publicar, agotar y reactivar un producto. Intentar consultar y editar desde el otro comercio, incluso con el enlace directo a su gestión. Revisar las dos superficies públicas y el importe guardado de una compra previa.

### 2. Pedido único, atribución y comisión

**Dado** un comprador que inicia un pedido por la web del negocio o la app, **cuando** envía o reintenta la misma solicitud, **entonces** queda un pedido con un identificador y un origen de venta. Un pedido completado de **S/40 en productos en Negocio** genera **S/1.60** si nació en la app y **S/0** si nació en el canal propio. La empresa que presentó al comercio o atiende el envío se registra aparte. Cancelar antes de completar evita generar la comisión.

**Tareas verificables.** Comprar al mismo comercio desde ambos canales y repetir el envío de la solicitud. Verificar origen, pedido único y comisiones para un negocio referido por el aliado. Probar cancelación y revisar el reporte del comercio.

### 3. Modalidad de entrega

**Dado** un pedido desde la web propia o la app, **cuando** el comprador elige delivery y hay cobertura, **entonces** se informa el total antes de confirmar y se vincula la solicitud al mismo pedido. El aliado recibe los datos necesarios, asigna la entrega y comunica sus estados. Fuera de cobertura se ofrece recojo o el operador externo que use el comercio, si está disponible, y el cliente confirma la modalidad y el total.

**Tareas verificables.** Probar delivery desde ambos canales y simular un cierre de cobertura. Comprobar el total, el estado recibido, el límite de datos visibles para el aliado y el cambio a recojo sin duplicar el pedido.

[Estrategia SDD y escalabilidad](06_Estrategia_SDD_y_Escalabilidad.md)
