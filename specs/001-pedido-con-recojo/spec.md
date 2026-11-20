# 001 — Pedido con recojo desde web propia y app común

## Objetivo y alcance

Un comprador puede elegir productos publicados por un comercio, hacer un pedido para recogerlo en una sede y pagar allí. El personal recibe en una bandeja los pedidos de los dos canales y gestiona su preparación hasta el recojo. El dueño puede identificar dónde se originó cada venta y cuánto corresponde a comisión.

La entrega incluye dos comercios ficticios de Huamanga, cada uno con su web de marca y una sede activa, una app común web con descubrimiento y compra, y un panel compartido de gestión. Se usa una carta publicada por sede. El piloto ofrece recojo y pago al recojo. Quedan fuera la pasarela, la recaudación y transferencia de dinero por la plataforma, la facturación, los reembolsos posteriores al recojo, el reparto y su integración, y los módulos de caja por turnos, mesas, inventario y fidelización.

## Historias de usuario y demostración

| Historia | Resultado que se puede demostrar |
| --- | --- |
| US1 · El encargado incorpora su comercio | Dos altas repetibles publican dos webs de marca con diseños distintos, consultan la misma fuente que la app y conservan sus propias cartas. |
| US2 · El comprador pide para recojo | Desde el QR o la vitrina puede revisar sede e importe, enviar una compra y seguirla. Un reintento conserva la misma referencia y cada venta guarda su origen. |
| US3 · El personal atiende y el dueño revisa el cobro | Los roles autorizados preparan y cierran el pedido. El dueño distingue cuánto recibió el local y qué comisión corresponde a la plataforma. |

## Requisitos funcionales

| ID | Comportamiento requerido |
| --- | --- |
| **FR-01** | Dar de alta un comercio y su sede con claves estables, marca, punto de recojo, ruta o dominio público, versión del diseño y plan comercial. Repetir la misma alta de borrador conserva las claves y actualiza la configuración sin duplicar comercios, sedes ni productos ya importados con su código estable. |
| **FR-02** | Permitir al dueño y al encargado de la sede mantener y publicar títulos, precios en soles y disponibilidad por producto. La web de marca y la ficha en la app muestran el mismo catálogo vigente en una nueva consulta. Los cambios de una sede no modifican otras cartas. |
| **FR-03** | Publicar dos webs con navegación, composición y componentes visiblemente distintos. Ambas y la app consumen el mismo contrato versionado para consultar la carta, revisar el carrito y crear un pedido. Publicar un diseño o reactivar la versión compatible anterior conserva el enlace público, QR, claves de comercio y sede, catálogo e historial, e incide solo en el comercio seleccionado. |
| **FR-04** | Antes de enviar el pedido, mostrar sede y dirección de recojo, productos, cantidades, subtotal, S/ 0 de envío, total en soles y «pago al recojo». Recoger nombre y contacto del comprador. Cada pedido admite productos de un solo comercio y una sola sede. Si el comprador cambia de tienda o sede, la app debe pedir que decida si conserva su carrito actual o comienza otro. |
| **FR-05** | Asignar origen `directo` si la compra empieza en la web de marca o en su enlace o QR propio reconocido. Asignar `marketplace` si empieza al descubrir el comercio en la vitrina común. Continuar esa misma compra en la app conserva el carrito y el origen directo. El sistema determina y guarda el origen. Tras crear el pedido, ni el comprador, ni el panel, ni un cambio de diseño, ni un reintento pueden cambiarlo. |
| **FR-06** | Validar en el servidor, en la misma operación que registra el pedido, que los productos pertenecen a la sede, que están disponibles en las cantidades solicitadas y que los precios e importes coinciden con la última revisión aceptada por el comprador. Si cambia el precio, mostrar el nuevo importe y exigir confirmación expresa desde el carrito actualizado. Si un producto queda agotado, identificarlo y pedir al comprador que ajuste el carrito antes de confirmar. En ambos casos no se crea un pedido ni se registra importe alguno. Al crear un pedido válido se guardan producto, nombre mostrado, cantidad, precio unitario, total, plan y tasa de comisión aplicables en ese momento. Las actualizaciones posteriores del catálogo o plan no recalculan esos datos históricos. |
| **FR-07** | Una confirmación válida crea un pedido con referencia única y muestra el estado inicial. Reintentar la misma confirmación con los mismos datos devuelve la misma referencia, incluso si la primera respuesta se perdió o el catálogo cambió después del primer registro. Dos envíos simultáneos del mismo intento generan un único pedido. Si el intento ya creó un pedido, reenviarlo con datos distintos causa un conflicto y conserva el pedido existente. Confirmar un carrito corregido o iniciar otro pedido usa un nuevo intento. |
| **FR-08** | La bandeja muestra referencia, sede, hora, origen, productos, total, estado del pedido y estado de pago. El comprador puede ver la referencia y el estado de su compra. Los cambios de estado siguen la tabla de transiciones y registran quién hizo el cambio y cuándo. Repetir una acción ya aplicada sobre el mismo pedido no duplica el evento ni modifica importes. |
| **FR-09** | El pago se mantiene pendiente hasta el recojo o el cierre anticipado. Al marcar `recogido`, el personal autorizado confirma que recibió el importe y entregó el pedido. El sistema completa el pedido, registra el pago al local y devenga en la misma operación la comisión que corresponda. La comisión de venta es 0% en canal directo. En marketplace se devenga una sola vez, al completar, sobre el importe histórico de productos y según la tasa guardada. Un rechazo o cancelación termina en `sin cobro`, sin pago pendiente ni comisión. El resumen autorizado distingue el total pagado al local de la comisión devengada a favor de la plataforma. |
| **FR-10** | Aplicar permisos en cada consulta y acción, también al abrir una ruta de gestión por referencia. El dueño accede a las sedes autorizadas de su comercio. El encargado administra carta y pedidos de su sede y consulta su resumen. Cocina accede a la referencia, los productos, las cantidades y el estado de preparación de su sede. Puede pasar pedidos a `en preparación` o `listo`. El comprador accede al estado de su compra mediante el acceso privado que recibe al hacerla. La referencia visible por sí sola no da acceso a datos privados. |
| **FR-11** | La vitrina común presenta los comercios con la paleta, las fotografías de productos y los motivos ayacuchanos de la guía visual. Cada web de marca conserva su diseño. Durante el recojo, el comprador puede leer en un móvil la sede, el total en soles, la acción principal y el estado en español del Perú. Los estados combinan texto con una señal visual. El panel prioriza la referencia, el estado y la siguiente acción. El comprador puede completar el recojo como invitado con la ubicación del dispositivo desactivada. |

Los importes se muestran con dos decimales. Para este flujo, la comisión se calcula una vez sobre el subtotal de productos y se redondea al céntimo más próximo. Si cae exactamente en medio céntimo, se redondea hacia arriba. Las ventas de prueba se verifican con datos ficticios.

## Estados del pedido

`Confirmar` como comprador significa enviar el pedido y recibir una referencia en estado `recibido`. `Confirmar` en el panel significa que el comercio aceptó prepararlo.

| Desde | Hacia | Responsable y condición |
| --- | --- | --- |
| Carrito revisado | `recibido` | Comprador. La solicitud pasó las validaciones. |
| `recibido` | `confirmado` | Dueño o encargado. El local acepta prepararlo. |
| `recibido` | `rechazado` | Dueño o encargado. Debe registrar un motivo. |
| `confirmado` | `en preparación` | Dueño, encargado o cocina. |
| `en preparación` | `listo` | Dueño, encargado o cocina. |
| `listo` | `recogido` | Dueño o encargado. Confirma el cobro del total y el retiro en local. |
| `confirmado`, `en preparación` o `listo` | `cancelado` | Dueño o encargado. Debe registrar un motivo. |

`Recogido`, `rechazado` y `cancelado` son estados finales. Una transición fuera de la tabla no cambia el pedido. El comprador puede consultar el seguimiento. Las solicitudes de cambio o cancelación se atienden con el local en este alcance.

## Decisiones para esta entrega

- Se prueba una sede activa por comercio. Los datos y permisos conservan la sede explícita para admitir altas posteriores.
- Los productos del piloto se venden a precio fijo y en cantidad entera. Las dos webs demuestran variedad de diseño con el mismo contrato. Las reglas especiales de variantes y adicionales quedan para una especificación posterior.
- En la entrega 001, «app común» designa la vitrina que se abre en un navegador móvil. Los recorridos directo y marketplace permiten la misma compra y seguimiento privado. La referencia visual orienta las pantallas de descubrimiento, carta, carrito y seguimiento. Registro, mapas, favoritos, reseñas y pago en línea necesitan sus propias decisiones de producto.
- Las reglas de cambios de precio, cancelación previa al recojo y redondeo son decisiones operativas de este alcance. Cualquier política de devoluciones después de registrar el cobro necesita su propio flujo.

## Referencias del proyecto

- [Estrategia SDD y escalabilidad](../../06_Estrategia_SDD_y_Escalabilidad.md)
- [Plan SDD de comercio y gestión](../../07_Plan_SDD_Comercio_y_Gestion.md)
- [Plan SDD de delivery](../../08_Plan_SDD_Delivery.md)
- [Modelo de negocio Huamanga](../../09_Modelo_de_Negocio_Huamanga.md)
- [Implementación por negocio](../../10_Implementacion_por_Negocio.md)
- [Guía de imagen ayacuchana y seis láminas de referencia](../../sdd/diseno/guia-visual-ayacucho.md)
- [Escenarios de aceptación](aceptacion.md)
