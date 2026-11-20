# Plan técnico de la entrega 001

**Resultado demostrable.** Desde un móvil se puede pedir un combo de S/ 40 por el QR de una pollería y repetir la compra como un cliente que la descubre en la app. El encargado ve las dos ventas en su panel. Al recogerlas, el dueño puede explicar por qué la comisión es S/ 0.00 en la primera y S/ 1.60 en la segunda con el plan ficticio de 4%. Una pizzería del mismo sistema conserva sus datos privados y tiene un diseño completamente distinto. [Requisitos](spec.md) · [Casos y datos de prueba](aceptacion.md)

## Decisiones de implementación propuestas

| Decisión | Aplicación en la primera versión | Condición para revisarla |
| --- | --- | --- |
| Una plataforma para web y móvil | En 001, TypeScript y React con Next.js sirven las webs, la vitrina web y el panel. PostgreSQL conserva los datos. Catálogo, atribución, pedidos y comisiones se resuelven en el servidor. | Para la versión instalable de la vitrina se propone una base común Flutter/Dart para Android e iOS. Su futura especificación probará el enlace con y sin instalación, la continuidad del carrito y la paridad de importes y origen por la API v1. [Decisión sobre la app móvil](../../sdd/arquitectura/app-movil.md) |
| Contrato de compra versionado | El dominio o ruta conocida resuelve el comercio en el servidor. Cada diseño usa el contrato v1 de catálogo, revisión del carrito, confirmación y seguimiento. El panel llama a las mismas reglas de dominio. | Un cambio de presentación usa el contrato existente. Si cambia qué se puede comprar o cobrar, ampliar el contrato, ensayar ambos frontends y conservar compatibilidad para los carritos activos. |
| Persistencia transaccional | Unicidad y claves foráneas compuestas por comercio y sede. Crear pedido, líneas, origen y evento inicial en una transacción. Registrar transición final, pago local y comisión aplicable en otra transacción indivisible. | Verificar en PostgreSQL dos confirmaciones simultáneas y una respuesta perdida. Repetir con un cambio de catálogo posterior. [Restricciones de PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html) |
| Entorno de ensayo reproducible | Migraciones versionadas, importación repetible y cuatro cuentas de personal de prueba. El comprador puede seguir su compra con un acceso privado. Usar sesiones del lado servidor para permisos del panel y datos ficticios de los dos comercios. | Antes de cada entrega, restaurar el entorno, ejecutar la segunda alta, ambas compras y la reversión visual sin perder un pedido. |

## Identidad en las tres superficies

La implementación web mantiene un tema para la vitrina común con colores por función, tipografía, iconos y motivos locales identificados en la guía. Cada web de comercio puede tener su propia composición, paleta y fotografía. Reutiliza el contrato de compra y las etiquetas operativas del pedido. El panel aplica las señales de estado y los criterios de legibilidad en su bandeja. Para la futura app Flutter pueden reutilizarse las definiciones de colores, usos e iconos y contrastar sus componentes contra los mismos ejemplos. [Guía visual](../../sdd/diseno/guia-visual-ayacucho.md)

## Datos mínimos y reglas

| Entidades | Qué se debe conservar o validar |
| --- | --- |
| Comercio, sede, dominio, diseño, plan, usuario y asignación de rol | Claves estables y alcance verificable. Dominio o ruta inequívocos, diseño activo con versión anterior recuperable y visibilidad de reportes según rol. |
| Producto publicado | Código estable y único en su sede, nombre, precio en céntimos, disponibilidad y revisión. Publicar actualiza la lectura en ambos canales. Vincular toda caché pública a sede y revisión. |
| Carrito y revisión de compra | Un comercio y una sede. El servidor vincula el origen al punto de entrada y a la continuación de ese carrito. Guardar revisión aceptada, cantidades y relación con el intento. Un salto a la app preserva ese contexto. |
| Pedido, líneas y eventos | Referencia privada interna, referencia visible y acceso privado de seguimiento distintos. Guardar nombre y contacto del comprador con acceso restringido, copia de nombres de productos, cantidades, precios, plan, tasa y origen. Registrar cada transición con actor, hora y motivo cuando corresponda. |
| Intento de confirmación | Clave única por contexto de compra e intento, vinculada al contenido recibido. Si existe un pedido para ese intento y coincide el contenido se devuelve la referencia estable antes de volver a consultar el catálogo. Comparar y escribir de forma atómica. |
| Pago en local y devengo | Dinero en céntimos PEN. Tasa en puntos básicos (4% = 400). Para montos positivos, redondear medio céntimo hacia arriba una vez por pedido. En el plan ficticio, 4.000 céntimos × 400 / 10.000 = 160 céntimos de comisión. Un solo registro financiero por concepto y pedido. |

El negocio confirma que recibió el efectivo u otro medio aceptado en el local. La plataforma registra el hecho. El importe que la plataforma debe cobrarle al comercio queda como comisión devengada. El movimiento de dinero entre ambos se especifica en la etapa de conciliación.

## Interfaces que un frontend exclusivo puede consumir

| Operación propuesta bajo `/api/v1` | Solicitud y respuesta observables |
| --- | --- |
| Consultar carta por sede | Resuelve sede y versión publicada. Devuelve productos, precios, disponibilidad y dirección de recojo. Un diseño puede ordenar o presentar los datos a su manera. |
| Abrir carrito y continuar en la app | El servidor vincula la entrada reconocida con la sede y el origen. La continuación intercambia una credencial de alcance limitado por acceso al mismo carrito. El canal declarado por una pantalla carece de autoridad para fijar la comisión. |
| Revisar carrito | Recibe códigos y cantidades. Devuelve una revisión de los productos, importe en PEN, dirección, modo de cobro y envío cero. Si cambia la sede se solicita una elección explícita. |
| Confirmar pedido | Recibe revisión aceptada, clave de intento, nombre y contacto. Devuelve referencia, estado y acceso privado a seguimiento. Ante un precio distinto o agotado, devuelve el detalle para revisar sin generar el pedido. Reutilizar una clave ya consumida con contenido distinto devuelve conflicto. |
| Gestionar carta, bandeja y estados | El servidor identifica al usuario y valida el rol y la sede. Aplica las transiciones exactas de la especificación. Dos acciones concurrentes de cierre producen un cobro registrado y un devengo aplicable. |
| Consultar seguimiento y resumen | El comprador consulta los estados de su compra. El dueño o encargado autorizado ve por sede las ventas, su origen, los cobros del local y la comisión devengada. Cocina recibe solo los datos de preparación. |

## Orden de entrega y verificación

1. **Entorno y datos.** Reproducir la carga de los dos comercios y acordar el contrato v1 antes de desarrollar el primer diseño. Aislar cuentas y dominios locales.
2. **Canales y compra.** Hacer que web y vitrina lean la misma publicación. Ensayar primero el recorrido directo y después descubrimiento, continuación desde QR, cambio de precio, carritos mezclados y reintento concurrente.
3. **Trabajo del local.** Conectar el panel, validar permisos del servidor y cerrar los dos pedidos con importes comprobables. Registrar rechazos y cancelaciones.
4. **Salida a ensayo.** Verificar una instalación limpia y la segunda web en navegador móvil. Cambiar el diseño de A y revertirlo con pedidos existentes. Adjuntar versión, resultados y tiempos por comercio al acta. Medir en el ensayo confirmaciones simultáneas, errores y tiempos de respuesta como línea base antes de prometer capacidad de servicio.

En T001 se confirma el entorno local disponible y se fija el mecanismo de autenticación del personal. En T012 se evalúan esfuerzo de soporte, fallos y diferencias de importe. La cobertura y la tarifa del motorizado se investigan en paralelo al recojo. [Tareas](tasks.md) · [Acta de evaluación](../../sdd/evaluacion/criterios-y-acta.md)
