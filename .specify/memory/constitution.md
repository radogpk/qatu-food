# Principios de desarrollo de AYP Huamanga

**Versión 1.0.0 · 19 de noviembre de 2026.** Base de trabajo derivada del modelo de negocio y de la guía de implementación por comercio. El fundador mantiene las decisiones de producto. Los acuerdos comerciales particulares se registran con su fecha y alcance. [Modelo consolidado](../../09_Modelo_de_Negocio_Huamanga.md) · [Implementación por comercio](../../10_Implementacion_por_Negocio.md)

## I. Una plataforma con espacios privados por comercio

El panel y los servicios de pedidos son compartidos. Cada comercio, sede, dominio y usuario tiene identidad explícita. Consultas privadas, cambios, reportes, cargas de datos y cachés respetan ese ámbito y los permisos del rol. Cada flujo que use datos de más de un comercio se prueba con dos comercios y cuentas distintas. El socio de reparto recibe únicamente los encargos y datos necesarios para su servicio.

## II. Libertad de diseño con reglas comunes

Cada web puede cambiar por completo su frontend y tiene una versión recuperable por comercio. La web, la app común y el panel utilizan el mismo catálogo y los mismos servicios de negocio. El servidor valida precios, disponibilidad, ámbito, origen e importes. Una nueva regla de gestión se especifica como capacidad común configurable. Se ensaya la incorporación de un segundo comercio y el cambio de diseño conservando dominios o enlaces de compra, QR e historial.

## III. Origen de la venta

La entrada propia del comercio, incluido su QR reconocido y la continuación de esa compra en la app, conserva el origen directo y su comisión de venta de 0%. El descubrimiento en la vitrina común aplica el plan pactado. El sistema guarda el origen, la base y la tasa vigentes al crear el pedido. La modalidad de entrega y el operador se registran por separado del canal de adquisición.

## IV. Un pedido, un efecto económico por concepto

Los importes se expresan en PEN y se calculan con precisión de céntimos. Cada regla define la base, el redondeo, el momento del devengo y qué pasa ante una cancelación. Reintentos de solicitudes y avisos conservan una única referencia y efecto. En el recojo, el local confirma cobro y entrega, y recién entonces se devenga la comisión aplicable. Todo resumen distingue venta del comercio, cobro real, comisión y, cuando corresponda, saldo del operador y de la plataforma.

## V. Capacidad de reparto comprobable

La empresa aliada aporta los motorizados. Para habilitar reparto real deben constar zona, franja, cupo, tarifa, responsable de cobro, tratamiento de incidencias y forma de conciliación. El canal propio y la app comparten esas condiciones por sede. Si falta confirmación se ofrece una modalidad disponible como recojo. Una incidencia del socio conserva el seguimiento de viajes y pedidos ya aceptados.

## VI. Una decisión debe poder revisarse

Cada función identifica al actor, el resultado, las excepciones, los casos de aceptación y las tareas que los cubren. Los ensayos usan datos ficticios. Los pilotos identifican versión, periodo, denominador, costo y evidencia antes de recomendar expansión. Las notas de investigación se comparten con códigos y los contactos o comprobantes identificables se custodian fuera del historial de Git.

## Cómo modificar estos principios

Registrar el motivo, el responsable y las funciones afectadas. Para un cambio de comportamiento, actualizar primero la especificación y sus casos, después el plan y las tareas, y volver a ejecutar los casos afectados. Identificar las operaciones antiguas que conservan su regla original. Un cambio incompatible de principio aumenta la versión mayor, una ampliación compatible la menor y una aclaración la de corrección. Guardar la decisión y la versión examinada en el [acta de evaluación](../../sdd/evaluacion/criterios-y-acta.md).
