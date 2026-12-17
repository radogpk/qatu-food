# Una app de compradores para Android e iOS

**Decisión aplicada en el cliente de ensayo.** Para la app que reúne los comercios de Huamanga se incorporó **Flutter con Dart**. La misma base de código contiene las pantallas de catálogo, carrito, confirmación y seguimiento para Android e iOS. El contrato HTTP que consume el cliente se probó con el servidor local y PostgreSQL. La ejecución del código Dart, la compilación y las pruebas por sistema quedan pendientes. [Fuentes y preparación del cliente](../../movil/README.md)

| Superficie | Tecnología propuesta | Qué se conserva al sumar un comercio |
| --- | --- | --- |
| Web de cada comercio | Next.js y TypeScript, con dominio y frontend personalizables | El nuevo diseño usa la carta, el carrito y el pedido de la sede a través de la API v1. |
| Vitrina común en navegador y panel | Next.js y TypeScript en la primera entrega | Un QR abre en el teléfono sin exigir instalación. El personal del local atiende las compras de ambas vitrinas en su panel. |
| App común de compradores | Cliente Flutter/Dart implementado en `movil/`, con configuración de ensayo para Android e iOS | Cada negocio aparece con sus datos, fotos y productos dentro de una sola app. Android e iOS comparten pantallas y cliente de la API. La distribución en tiendas mantiene su propia etapa. |
| Servidor y datos | Backend modular en TypeScript y PostgreSQL | Todas las superficies usan el mismo catálogo por sede, permisos, precios, atribución y registro de pedidos. El servidor valida el total y determina la comisión. |

La web y la app Flutter tienen implementaciones de interfaz propias y comparten la API v1, los casos de compra y la guía visual. Un comercio puede rediseñar completamente su web y usar la misma sede, productos e historial. [Guía visual de Ayacucho](../diseno/guia-visual-ayacucho.md) · [Guía de implementación por negocio](../../10_Implementacion_por_Negocio.md) · [Contrato de compra](../../specs/001-pedido-con-recojo/plan.md)

## Qué ocurre al escanear el QR

En el ensayo, `/r/polleria` abre la web de marca en el navegador. El mismo punto de entrada con `Accept: application/json` devuelve la credencial de compra directa al cliente móvil. El descubrimiento utiliza la entrada de marketplace de la API. Al continuar un carrito desde la web, la credencial del fragmento permite recuperar sede, selección y origen en el servidor. El cliente Flutter admite el esquema local `ayp-local://app/r/polleria` una vez compilada e instalada la configuración de prueba. [Prueba de las rutas y sus respuestas](../../movil/tool/contrato-local.test.mjs)

Para abrir la aplicación de tienda desde un enlace HTTPS habrá que verificar el dominio y configurar Android App Links e iOS Universal Links. Mientras se usa un navegador, el enlace del comercio permite completar la compra directamente en la web. [Android App Links en Flutter](https://docs.flutter.dev/cookbook/navigation/set-up-app-links) · [iOS Universal Links en Flutter](https://docs.flutter.dev/cookbook/navigation/set-up-universal-links)

**Caso de paridad.** Para un combo de S/ 40 del plan de ensayo al 4%, verificar en Android e iOS, con la app instalada y sin instalar, que el QR propio conserva sede, importe y comisión de S/ 0.00. En una compra nueva iniciada por descubrimiento en la vitrina, el recojo completado devenga S/ 1.60. Si se pierde la respuesta al confirmar, el mismo intento devuelve la referencia del pedido ya creado. [Escenarios de la entrega 001](../../specs/001-pedido-con-recojo/aceptacion.md)

## Qué falta para una distribución instalable

1. **Validación móvil local.** La entrega web cuenta con ensayos en Chromium móvil emulado. En este equipo se encontró Android SDK. Aún se necesitan Flutter y Dart con sus cachés locales para ejecutar el análisis, las cinco pruebas de modelo y widgets, y la compilación Android. Para iOS se necesita también macOS con Xcode. Comprobar por separado simulador, dispositivo físico y lector de pantalla en cada plataforma. [Pruebas del cliente](../../movil/test/compra_test.dart)
2. **Decisión de inversión.** Revisar cuántos compradores con 30 días de seguimiento volvieron a pedir y qué tarea frecuente mejoraría al instalar la app. Estimar pruebas y mantenimiento en ambos sistemas y contrastar ese costo con la contribución observada. Registrar en el acta el beneficio esperado, el presupuesto y la decisión del fundador antes de invertir en distribución. [Plan del piloto](../../07_Plan_SDD_Comercio_y_Gestion.md) · [Acta de evaluación](../evaluacion/criterios-y-acta.md)
3. **Prueba de distribución.** Preparar una compilación Android y otra iOS, firmarlas y recorrer en ambos sistemas la compra directa y la del marketplace, el paso desde QR y la recuperación tras un reintento. Para compilar y distribuir en iOS se necesita un entorno macOS con Xcode, que puede ser propio o de integración continua. Planificar las cuentas de publicación y la revisión de cada tienda. La compra web sigue disponible durante el despliegue. [Publicación iOS con Flutter](https://docs.flutter.dev/deployment/ios) · [Publicación Android con Flutter](https://docs.flutter.dev/deployment/android)

## Estado de la entrega móvil

La [especificación 004](../../specs/004-compradores-movil/spec.md) amplía la vitrina web instalable y el cliente Flutter al reparto integrado. La selección de franja, la cotización y la recuperación de un intento usan las mismas rutas públicas que las webs de marca. La [guía de ejecución](../../movil/README.md) identifica qué se comprobó en navegador y qué requiere los SDK y dispositivos nativos.
