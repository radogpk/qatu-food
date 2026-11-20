# Una app de compradores para Android e iOS

**Decisión propuesta.** Para la app que reúne a los comercios de Huamanga, usar **Flutter con Dart**. Flutter es el framework y Dart es el lenguaje con el que se escribirán sus pantallas y flujos. La misma base de código móvil permite entregar una versión para Android y otra para iPhone. Cada una tiene configuración, pruebas, firma y publicación propias. [Flutter para iOS y Android](https://flutter.dev/development) · [Cómo ejecuta Dart en cada sistema](https://docs.flutter.dev/resources/faq)

| Superficie | Tecnología propuesta | Qué se conserva al sumar un comercio |
| --- | --- | --- |
| Web de cada comercio | Next.js y TypeScript, con dominio y frontend personalizables | El nuevo diseño usa la carta, el carrito y el pedido de la sede a través de la API v1. |
| Vitrina común en navegador y panel | Next.js y TypeScript en la primera entrega | Un QR abre en el teléfono sin exigir instalación. El personal del local atiende las compras de ambas vitrinas en su panel. |
| App común de compradores para las tiendas | Flutter y Dart en una entrega posterior | Cada negocio aparece con sus datos, su marca y sus productos dentro de una sola app. Android e iOS comparten pantallas y cliente de la API. |
| Servidor y datos | Backend modular en TypeScript y PostgreSQL | Todas las superficies usan el mismo catálogo por sede, permisos, precios, atribución y registro de pedidos. El servidor valida el total y determina la comisión. |

La web y la app Flutter tendrán implementaciones de interfaz propias. Compartirán el contrato de la API, los casos de aceptación y la guía visual. Los colores y los iconos desempeñarán el mismo papel en la vitrina web y en la app común. Un comercio puede rediseñar completamente su propia web. [Guía visual de Ayacucho](../diseno/guia-visual-ayacucho.md) · [Guía de implementación por negocio](../../10_Implementacion_por_Negocio.md) · [Contrato de compra propuesto](../../specs/001-pedido-con-recojo/plan.md)

## Qué ocurre al escanear el QR

El QR del comercio abre un enlace HTTPS estable, asociado por el servidor al comercio y a la sede. Si el comprador inicia un carrito y elige continuar en la app, la web le entrega un enlace de continuación que identifica ese carrito en el servidor. Cuando la aplicación instalada lo admite, Android App Links o iOS Universal Links permiten abrir la pantalla correspondiente. Si el teléfono sigue en el navegador, la ruta HTTPS ofrece la misma compra. Para facilitar el alta de tiendas, la continuación puede usar un dominio verificado de la plataforma compartido por todos los comercios. [Android App Links en Flutter](https://docs.flutter.dev/cookbook/navigation/set-up-app-links) · [iOS Universal Links en Flutter](https://docs.flutter.dev/cookbook/navigation/set-up-universal-links)

**Caso de paridad.** Para un combo de S/ 40 del plan de ensayo al 4%, verificar en Android e iOS, con la app instalada y sin instalar, que el QR propio conserva sede, importe y comisión de S/ 0.00. En una compra nueva iniciada por descubrimiento en la vitrina, el recojo completado devenga S/ 1.60. Si se pierde la respuesta al confirmar, el mismo intento devuelve la referencia del pedido ya creado. [Escenarios de la entrega 001](../../specs/001-pedido-con-recojo/aceptacion.md)

## Cuándo desarrollar y publicar en las tiendas

1. **Entrega 001 en navegador móvil.** Probar el recojo y pago en el local desde las webs de marca y la vitrina común. El usuario puede comprar desde el primer enlace que recibe. Los criterios de aceptación de esta entrega se ejecutan en el navegador.
2. **Decisión de inversión.** Revisar cuántos compradores con 30 días de seguimiento volvieron a pedir y qué tarea frecuente mejoraría al instalar la app. Estimar desarrollo, pruebas y mantenimiento en ambos sistemas y contrastar ese costo con la contribución observada. Registrar en el acta el beneficio esperado, el presupuesto y la evidencia para abrir la especificación móvil. [Plan del piloto](../../07_Plan_SDD_Comercio_y_Gestion.md) · [Acta de evaluación](../evaluacion/criterios-y-acta.md)
3. **Prueba de distribución.** Preparar una compilación Android y otra iOS, firmarlas y recorrer en ambos sistemas la compra directa y la del marketplace, el paso desde QR y la recuperación tras un reintento. Para compilar y distribuir en iOS se necesita un entorno macOS con Xcode, que puede ser propio o de integración continua. Planificar las cuentas de publicación y la revisión de cada tienda. La compra web sigue disponible durante el despliegue. [Publicación iOS con Flutter](https://docs.flutter.dev/deployment/ios) · [Publicación Android con Flutter](https://docs.flutter.dev/deployment/android)
