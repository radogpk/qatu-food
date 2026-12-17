# Cómo implementar una web y su gestión para cada negocio

**Especificación propuesta para la primera versión.** Un proyecto de software atiende a todos los comercios. Cada alta crea un espacio privado de gestión, una ficha en la app común y una web pública vinculada a la marca. La web admite un diseño completamente propio. El comercio comparte con los demás la versión del sistema y conserva sus usuarios, sedes, carta, precios, pedidos y saldos bajo sus propios permisos.

## Qué identidad verá el cliente

En la **vitrina común**, el cliente reconoce la plataforma por sus colores, sus iconos de compra y el tratamiento de las fotos. Reconoce al comercio por su nombre, portada, platos y sede. En la **web propia**, el dueño decide con el diseñador cómo quiere mostrar su marca, desde la tipografía hasta la composición del carrito. Un restaurante que ya tiene una identidad definida puede usarla en toda su web. El **panel de gestión** prioriza que el personal distinga un pedido recibido de uno listo para recoger, incluso con poco tiempo o sin distinguir los colores. [Guía visual de Ayacucho](sdd/diseno/guia-visual-ayacucho.md)

Por ejemplo, la pollería puede mostrar una foto de su combo familiar a todo el ancho y la pizzería puede abrir con una lista de pizzas. Al entrar por cualquiera de sus QR, el cliente ve la sede, el total en soles y la acción de confirmar el recojo. En la futura app compartida para Android e iOS, ambas marcas aparecen con su propia carta dentro de la identidad visual de la vitrina. [Arquitectura de la app común](sdd/arquitectura/app-movil.md)

## Conectar un diseño propio a la plataforma local

La instalación de prueba ya ofrece una [web de pollería](http://127.0.0.1:3000/tienda/polleria) y una [web de pizzería](http://127.0.0.1:3000/tienda/pizzeria). Para incorporar otro negocio, usar la [ficha del comercio](plantillas/Ficha_de_alta_de_comercio.md). Para implementar otra presentación, conservar las claves de comercio y sede y probar este recorrido con su carta.

| Paso del comprador | Contrato HTTP de la versión local |
| --- | --- |
| Consultar la carta | `GET /api/v1/comercios/{slug}?sede={id}` entrega la carta publicada, sus precios en céntimos y la dirección de la sede. |
| Entrar y abrir un carrito | Para QR o canal propio, pedir `GET /r/{slug}?sede={id}` con `Accept: application/json`. Para descubrimiento, usar `GET /api/v1/comercios/{slug}/entrada?sede={id}`. Enviar la respuesta con `branchId` y `entryToken` a `POST /api/v1/carritos`. El servidor devuelve `cartToken`, sede y origen. |
| Revisar o continuar | Enviar `cartToken` e `items` a `POST /api/v1/carritos/revisar`. Cada línea lleva `productId` y `quantity`. Mostrar la dirección y el total devueltos. Conservar la revisión aceptada por el comprador. `GET /api/v1/carritos/{cartToken}` recupera el mismo carrito al continuar. |
| Confirmar | Enviar `cartToken`, `revision`, una clave única `intento`, `nombre` y `contacto` a `POST /api/v1/pedidos`. Si se pierde la respuesta, reenviar los mismos datos y la misma clave. Ante `PRECIO_CAMBIO`, pedir conformidad con el total actualizado. Ante `AGOTADO`, identificar el artículo y permitir retirarlo. |
| Mostrar el pedido | Entregar al comprador la referencia y el seguimiento privado. `GET /api/v1/seguimiento/{trackingToken}` devuelve el estado de su compra. Conservar las credenciales del carrito y seguimiento en el contexto privado de ese comprador. |

Cada cambio de diseño se prueba con una compra directa, otra por descubrimiento y un reintento. La prueba de reversión conserva el QR, los pedidos históricos y la web del segundo negocio. [Ejemplo ejecutable del contrato](tests/e2e/contrato-movil.test.mjs) · [Prueba de los diseños](tests/e2e/compra.test.mjs)

## Las tres decisiones al incorporar un comercio

| Decisión | Qué se entrega | Quién mantiene los cambios |
| --- | --- | --- |
| **Alta y configuración** | Identidad del negocio, sedes, dominio o subdominio, horarios, carta, roles, plan, canales, medios de pago y opciones de entrega por sede. | El equipo de la plataforma configura acuerdos e integración. El encargado del local mantiene carta, disponibilidad y horarios. |
| **Diseño de la web pública** | El negocio puede elegir una plantilla, encargar una variante reutilizable o pedir un frontend exclusivo. Este último puede cambiar navegación, páginas, composición, componentes, buscador, presentación del carrito y aspecto del proceso de compra. | El equipo de diseño y desarrollo mantiene la presentación en una versión identificable. El dueño aprueba la experiencia en una vista previa. |
| **Funciones del sistema de gestión** | Panel común con permisos por rol y sede. Los módulos se habilitan según funciones disponibles, necesidad y plan. Una capacidad que exige una regla nueva se especifica una vez y queda disponible para los negocios que la necesiten. | El equipo de producto mantiene cada función y sus pruebas. El comercio administra el uso diario de los módulos contratados. |

**Ejemplo.** Una pollería quiere una portada con sus combos familiares y un botón de recompra. Una pizzería prefiere empezar directamente por un configurador de tamaño, masa y adicionales. Pueden tener dos sitios visualmente distintos. Si ya existe selección de variantes y adicionales con límites, el configurador es trabajo de frontend y de carga de carta. Si la pizzería quiere cobrar una pizza mitad y mitad según la mitad más cara, esa regla de precios se incorpora al catálogo, se prueba y se usa también en la app común. Así el cliente obtiene el mismo precio por su selección en ambos canales, salvo una promoción de canal configurada expresamente.

## Qué debe poder hacer el sistema de gestión

| Requisito del piloto | Prueba que debe superar con dos negocios de ejemplo |
| --- | --- |
| **Administrar sedes y permisos.** Dueño, encargado y cocina tienen acceso según su trabajo. El aliado recibe los encargos que acepta y sus datos de entrega. | El dueño ve los reportes de sus sedes autorizadas. Cocina puede marcar un pedido listo y el sistema restringe su acceso a liquidaciones. Un reporte de una sede contiene solo sus operaciones. |
| **Mantener una carta.** Gestionar categorías, productos, fotos, variantes, adicionales, precios y agotados. | Marcar un producto agotado actualiza web y app. Si alguien lo tenía en el carrito, el sistema le informa el cambio antes de confirmar. Una compra anterior conserva el precio pactado. |
| **Controlar la atención.** Configurar horario habitual, excepciones, pausa temporal, recogida en local, zona y franja de delivery. | Un local puede pausar el reparto por falta de capacidad y seguir aceptando recojos. Los pedidos ya aceptados conservan su seguimiento. |
| **Atender pedidos.** Bandeja con canal, sede, productos, total, modalidad y hora. El personal confirma, rechaza con motivo, marca en preparación, listo y finalmente entregado o recogido según corresponda. | Un pedido directo y uno de la app aparecen una vez cada uno. Si la conexión cae y el cliente vuelve a confirmar, recupera la referencia del mismo pedido. |
| **Coordinar el reparto.** Solicitar cotización, registrar aceptación del cliente, enviar el encargo y mostrar el estado del operador. | Con cupo se vincula un solo viaje al pedido. Sin cobertura, el cliente puede aceptar recojo con un nuevo total. Un aviso repetido del aliado conserva el viaje y su saldo. |
| **Cerrar ventas y revisar dinero.** Identificar medio de pago, importes cobrados y pendientes, reversos, comisiones, importe del operador y saldo del local por canal y fecha. | En el escenario de plan Negocio, una compra completada de S/ 40 en productos genera S/ 0 de comisión de venta desde el QR propio y S/ 1.60 si nace en el marketplace. El cargo de envío aparece separado. |

**Crecimiento funcional.** Primero se prioriza caja por turno con apertura, movimientos y cierre. Después, mesas, comandas y estaciones de cocina para quienes atiendan en salón. Inventario por insumo, recetas, costos y fidelización pueden incorporarse como módulos posteriores. En la ficha se distingue lo que se puede entregar hoy de lo solicitado para otra etapa. Una petición de un módulo se estima por separado del rediseño de la web.

## Cómo construir la primera versión reutilizable

1. **Crear el modelo de comercio y sede.** Dar a cada uno una clave estable. Resolver el dominio verificado o la ruta pública a su comercio. Guardar la referencia al catálogo, los módulos habilitados, la versión de la web y la cobertura del aliado. Aplicar ese contexto también a permisos, archivos, caché, reportes y procesos de fondo.
2. **Construir el panel y las operaciones comunes.** Publicar carta, cotizar el carrito, crear y consultar pedido, registrar pago y coordinar una entrega. La plataforma valida sede, disponibilidad, importes, promociones, origen, permisos y cotización al confirmar. La web puede dibujar el proceso de compra a su manera y utilizar el flujo autorizado del medio de pago.
3. **Construir la primera web y la app común sobre esas operaciones.** La entrada por un dominio propio o un QR directo mantiene el origen del pedido aunque se abra en la app. El descubrimiento en la vitrina usa el origen marketplace. Dar visibilidad al comercio sobre ese dato en cada venta.
4. **Implementar una segunda web muy distinta.** Conectar al mismo panel un segundo comercio mediante la ficha. Demostrar el configurador de la pizzería junto a la web de combos de la pollería. Si hace falta copiar las reglas de precio, comisión o despacho para completar la compra, corregir el contrato compartido antes del siguiente alta.
5. **Versionar diseño y contrato.** Mantener en el repositorio un catálogo de diseños y asociar un identificador y una versión a cada sitio. Una mejora compatible del sistema llega a todos los comercios. Ante un cambio incompatible, probar y migrar los diseños que consumen la versión anterior antes de retirarla. Registrar quién publicó cada versión y conservar la anterior para poder volver a ella.

## Procedimiento que se repite por negocio

| Paso | Responsable | Resultado para pasar al siguiente paso |
| --- | --- | --- |
| 1. Levantar requisitos | Fundador y dueño | Copia de la ficha con sedes, responsables, materiales, catálogo, funciones contratadas, solicitudes futuras y alcance del diseño. |
| 2. Configurar un borrador | Implementador | Comercio, sedes, roles, plan, canales y modos de entrega creados. Repetir el alta con la misma clave actualiza el borrador y conserva los identificadores. Los productos se importan por código estable. |
| 3. Preparar la web | Implementador y diseñador | Plantilla o frontend exclusivo vinculados al comercio. Vista previa privada con carta de muestra, versión del diseño y comportamiento en móvil. Las ventas de ensayo permanecen fuera de las liquidaciones reales. |
| 4. Probar un turno | Encargado, implementador y aliado si se habilita reparto | Completar compras desde web y app, probar agotado, cancelación, cobro, falta de moto y reintento. Cuadrar el cierre de prueba y comprobar que otro local permanece aislado. |
| 5. Publicar y capacitar | Dueño e implementador | Dueño aprueba contenidos y precios. Verificar dominio, conexión segura, URL de compra, QR, horarios, disponibilidad del operador y acceso del responsable. Confirmar el primer pedido real de cada canal que entre. |
| 6. Entregar y dar seguimiento | Fundador y encargado | Entregar accesos individuales, guía de turno, contacto de soporte y condiciones de mantenimiento. Revisar la primera liquidación y medir horas de alta y soporte. |

Para una **segunda sede**, crear su dirección, horarios, personal, disponibilidad, precios aplicables y cobertura dentro del mismo comercio. Para una **marca independiente**, abrir un nuevo comercio con sus propios permisos y liquidaciones. Para **rediseñar una web existente**, conservar la clave del comercio, catálogo, historial, origen y enlaces ya difundidos. Publicar la nueva presentación por comercio y guardar redirecciones para las páginas que cambien de ruta.

Si un diseño publicado impide confirmar pedidos, reactivar la última versión compatible para ese comercio y comprobar una compra de prueba por el mismo enlace. La reversión afecta a la presentación. Los pedidos reales aceptados durante el cambio se siguen atendiendo y conciliando. Si el problema procede de una tarifa o falta de cobertura, el equipo corrige la configuración de la sede y revisa los pedidos afectados.

## Criterio de entrega y alcance comercial

El alta se considera completada cuando el encargado puede actualizar la carta, atender una compra y explicar el saldo de un pedido con sus propios accesos, y el cliente puede completar el flujo contratado desde el móvil. Se guarda la ficha aprobada, la evidencia de las pruebas, la versión publicada y el nombre del responsable de soporte. Estos son criterios propuestos para el futuro producto.

La activación opcional de S/ 149 del modelo comercial contempla carga de carta, configuración, QR y capacitación según alcance. **El frontend exclusivo se presupuesta como un proyecto de diseño e implementación**, con páginas, estados, materiales, revisiones, mantenimiento y entrega definidos. La mensualidad corresponde al acceso y servicios del plan. Esta separación permite aceptar un rediseño completo sin convertir cada incorporación en el desarrollo de otro sistema de gestión.

Usar una copia en blanco de la [ficha de alta por comercio](plantillas/Ficha_de_alta_de_comercio.md) para cada implementación. Las reglas comerciales y de reparto se detallan en el [modelo consolidado](09_Modelo_de_Negocio_Huamanga.md).
