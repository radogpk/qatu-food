# Cómo desarrollar y evaluar AYP Huamanga con SDD

El trabajo empieza con dos actividades que pueden avanzar esta semana. El fundador observa cómo recibe pedidos un restaurante y cuánto le cuesta atenderlos. En paralelo, el equipo revisa una compra concreta con recojo desde la web propia o la app común. El primer resultado comercial será evidencia de campo. El primer resultado técnico será una compra reproducible en dos comercios con diseños distintos.

**Estado inicial, 19 de noviembre de 2026.** Spec Kit está configurado para Codex y PowerShell en un repositorio Git local. La entrega 001 tiene especificación, plan, tareas y aceptación preparados para revisión. Las casillas de implementación, el registro de campo y el acta de piloto quedan abiertos. El aliado, sus tarifas y su capacidad por franja están pendientes de confirmación.

## Dónde empezar según tu trabajo

| Quién | Acción inmediata | Documento de trabajo |
| --- | --- | --- |
| Fundador con un dueño y un encargado | Observar un turno habitual, reconstruir un pedido e identificar quién mantiene la carta, quién cobra y en qué paso se repite trabajo. Anotar fecha, franja, volumen observado y cuánto pagaría el comercio por una oferta concreta. | [Plan de campo](investigacion/plan-de-campo.md) y [registro de evidencia](investigacion/registro-de-evidencia.md) |
| Fundador con un operador candidato | Elegir una sede, un destino y una hora punta. Pedir una cotización concreta, preguntar quién podría aceptar el viaje y ensayar qué ocurre si se queda sin moto. Registrar qué confirmó y qué sigue abierto. | [Preparación del delivery](investigacion/preparacion-del-delivery.md) y [plan operativo del aliado](../08_Plan_SDD_Delivery.md) |
| Responsable de producto y desarrollador | Recorrer con el encargado el QR, el descubrimiento en la app, el rechazo y el cobro de S/ 40 en el local. Comparar quién hace cada paso con los casos previstos. Registrar acuerdos o corregir la especificación antes de programar. | [Especificación 001](../specs/001-pedido-con-recojo/spec.md), [aceptación](../specs/001-pedido-con-recojo/aceptacion.md), [plan técnico](../specs/001-pedido-con-recojo/plan.md) y [tareas](../specs/001-pedido-con-recojo/tasks.md) |
| Responsable del alta | Recoger dominio, marca, sede, carta, horarios, personal y alcance visual. Probar que la segunda web puede cambiar completamente de diseño usando las mismas reglas de pedidos y cobros. | [Guía de implementación](../10_Implementacion_por_Negocio.md) y [ficha reutilizable por comercio](../plantillas/Ficha_de_alta_de_comercio.md) |
| Diseñador y responsable de producto | Aplicar la identidad ayacuchana a una compra en la vitrina. Comprobar con un comprador que reconoce el negocio, distingue el recojo y sabe cuánto pagará. | [Guía visual y láminas de referencia](diseno/guia-visual-ayacucho.md) y [escenario de aceptación AC-13](../specs/001-pedido-con-recojo/aceptacion.md) |
| Fundador, implementador y encargado | Registrar versión, casos probados, fallos y diferencias económicas. Tras el piloto, decidir por línea con ingresos cobrados, costos imputados y capacidad del aliado. | [Criterios y acta de decisión](evaluacion/criterios-y-acta.md) |

## Qué proyecto se desarrolla y en qué orden

Un solo repositorio mantiene el panel de gestión, los servicios de pedidos y los contratos de los canales públicos. Cada tienda puede encargar una web exclusiva. La app común reúne los comercios y usa el mismo catálogo de cada sede. En el negocio se mide por separado el rendimiento de las suscripciones y servicios web, la captación por marketplace y el despacho con el aliado. [Modelo económico](../09_Modelo_de_Negocio_Huamanga.md) · [Principios de desarrollo](../.specify/memory/constitution.md)

| Orden propuesto | Resultado que habilita | Evidencia para avanzar |
| --- | --- | --- |
| **001 · Pedido con recojo** | Alta repetible, dos webs, vitrina común, carta, pedido, bandeja y comisiones por origen. Permite probar el servicio sin esperar motorizados. | Los dos comercios de ensayo completan los escenarios, conservan sus permisos y pueden revertir un diseño. |
| **002 · Despacho con aliado** | Solicitar desde cualquiera de los canales un viaje cotizado por sede, zona y franja. Preparar primero la modalidad manual si el candidato opera sin API. | Acuerdo operativo para el alcance a probar, cupo, responsables y ensayo de rechazo, duplicado y fallo tras el recojo. El mecanismo de cierre debe estar probado antes del primer envío real. |
| **003 · Liquidación y ajustes** | Conciliar por pedido lo cobrado, la venta del comercio, la comisión, el servicio del operador y la diferencia pendiente. Automatizar el cierre que se haya ensayado con el socio. | Contrastar la liquidación con cobros y rendiciones en un periodo acordado. Si queda diferencia, identificarla por referencia y asignarle responsable. |
| **App instalable de compradores** | Una base de código en Dart con Flutter para Android e iOS. La entrega 001 ya contempla la compra desde el navegador móvil. | Abrir su propia especificación cuando la recompra, la necesidad del comprador y el costo de mantener las dos distribuciones justifiquen la inversión. [Decisión de arquitectura móvil](arquitectura/app-movil.md) |
| **Ampliaciones de gestión por demanda** | Multisede avanzada, inventario, mesas, nuevas zonas e integraciones. | Priorizar por observación, renovaciones al precio probado, horas ahorradas o volumen y contribución que justifiquen el costo. [Plan de gestión](../07_Plan_SDD_Comercio_y_Gestion.md) |

## Usar Spec Kit desde Codex

La configuración del proyecto usa **GitHub Spec Kit 1.4.3** con la extensión **Assess 1.0.2**. Abrir Codex en la raíz del proyecto. Las instrucciones con `$speckit-` se escriben en el chat. Las órdenes de PowerShell se ejecutan en una terminal. GitHub documenta por separado la investigación de una idea y el desarrollo de una función. [Guía de desarrollo](https://github.github.com/spec-kit/quickstart.html) · [Guía de evaluación](https://github.github.com/spec-kit/guides/assessment.html)

**Para empezar con 001**, la función activa ya apunta a su carpeta. El primer mensaje para Codex puede ser el siguiente.

```text
$speckit-analyze Revisa la entrega 001 contra la constitución, aceptacion.md, plan.md y tasks.md. Comprueba el origen QR → app, la comisión al recojo, el segundo comercio y los reintentos. Indica cualquier contradicción usando sus IDs.
```

Con los hallazgos resueltos y el alcance revisado, usar `$speckit-implement` para ejecutar las tareas y `$speckit-converge` para contrastar el resultado con la especificación. La aprobación de publicación depende de las pruebas ejecutadas en la versión que se desea entregar.

**Para investigar si conviene invertir**, la extensión ofrece `$speckit-assess-intake`, `$speckit-assess-research`, `$speckit-assess-define`, `$speckit-assess-shape` y `$speckit-assess-decide`. Por ejemplo, abrir la evaluación «despacho en hora punta en un corredor» y aportar las observaciones y cotizaciones registradas. Vincular evidencias por su ID y conservar las incógnitas que exijan una entrevista. Una decisión favorable sirve de entrada a la especificación de esa función.

**Para una función nueva**, usar `$speckit-specify` con actor, problema, alcance y resultado observable. Continuar con `$speckit-clarify`, `$speckit-plan`, `$speckit-checklist`, `$speckit-tasks` y `$speckit-analyze`. En cada carpeta de `specs/`, asignar un identificador FR a cada requisito en `spec.md`, escribir los escenarios bajo títulos AC en `aceptacion.md` y referenciar sus FR y AC en tareas T001, T002 y siguientes. La carpeta 001 es el ejemplo completo para copiar la estructura.

**Para verificar los documentos**, desde la raíz en PowerShell ejecutar lo siguiente. El comando devuelve un código de salida distinto de cero si faltan archivos o referencias. Ejecutarlo cada vez que cambien requisitos o escenarios.

```powershell
pwsh -NoProfile -File ./sdd/verificar.ps1
```

Spec Kit guarda la selección por copia de trabajo. Al abrir una **copia nueva** del repositorio, establecer en esa terminal la función con la que se va a trabajar y guardar el selector local para que lo lea el verificador. Sustituir la ruta por la de la función elegida en los siguientes ciclos.

```powershell
Set-Content -Encoding utf8 -Path .specify/feature.json -Value '{"feature_directory":"specs/001-pedido-con-recojo"}'
```

Para consultar la instalación local del CLI se puede ejecutar `uvx --from specify-cli==1.4.3 specify extension list`. Las habilidades, las plantillas y los scripts de PowerShell del proyecto ya están en el repositorio de trabajo.

## Cómo registrar un cambio

Si una visita revela, por ejemplo, que quien entrega el pedido en caja es otra persona, registrar el hecho en investigación y enlazarlo al requisito de permisos. El responsable de producto decide si cambia la entrega 001 o se abre otra función. Si cambia 001, actualizar requisito, escenario y tareas en la misma revisión, repetir los casos afectados y anotar versión y resultado en el acta. Para una petición visual, el alta identifica la web y versión del diseño afectadas. Para una nueva regla de precios o gestión, se especifica el comportamiento reutilizable y su efecto sobre pedidos anteriores.
