# Cómo desarrollar y evaluar AYP Huamanga con SDD

La entrega activa es **006 · Gestión de la carta**. El equipo prueba con comercios ficticios cómo crear un plato desde gestión, publicarlo en ambos canales, retirarlo durante el turno y recuperar su histórico. El fundador podrá validar este recorrido con un encargado cuando autorice el trabajo de campo. [Expediente activo](../specs/006-gestion-de-carta/spec.md) · [Tareas](../specs/006-gestion-de-carta/tasks.md)

**Para retomar el trabajo**, abrir el [estado del proyecto](../ESTADO_DEL_PROYECTO.md). Para ubicar la tarea en el ciclo completo, consultar la [ruta hasta operación](ruta-hasta-operacion.md). Esta guía describe el método que se reutilizará en cada entrega.

## Dónde empezar según tu trabajo

| Quién | Acción en la etapa correspondiente | Documento de trabajo |
| --- | --- | --- |
| Fundador | Preparar la ficha del turno. Una vez abierta la etapa de campo, observar con el encargado un pedido y anotar quién mantiene la carta, quién cobra, qué tareas se repiten y cuánto le cuestan al comercio. | [Plan de campo](investigacion/plan-de-campo.md), [análisis de competencia](investigacion/analisis-de-competencia.md) y [registro de evidencia](investigacion/registro-de-evidencia.md) |
| Fundador | Preparar un caso ficticio con sede, destino, hora punta y falta de moto. Cuando se autorice el contacto, pedir al operador una cotización para ese caso y registrar qué condiciones puede cumplir. | [Preparación del delivery](investigacion/preparacion-del-delivery.md) y [plan operativo del aliado](../08_Plan_SDD_Delivery.md) |
| Responsable de producto y desarrollador | Recorrer con el encargado el QR, el descubrimiento en la app, el rechazo y el cobro de S/ 40 en el local. Comparar quién hace cada paso con los casos previstos. Registrar acuerdos o corregir la especificación antes de programar. | [Especificación 001](../specs/001-pedido-con-recojo/spec.md), [aceptación](../specs/001-pedido-con-recojo/aceptacion.md), [plan técnico](../specs/001-pedido-con-recojo/plan.md) y [tareas](../specs/001-pedido-con-recojo/tasks.md) |
| Responsable del alta | Recoger dominio, marca, sede, carta, horarios, personal y alcance visual. Probar que la segunda web puede cambiar completamente de diseño usando las mismas reglas de pedidos y cobros. | [Guía de implementación](../10_Implementacion_por_Negocio.md) y [ficha reutilizable por comercio](../plantillas/Ficha_de_alta_de_comercio.md) |
| Diseñador y responsable de producto | Aplicar la identidad ayacuchana a una compra en la vitrina. Comprobar con un comprador que reconoce el negocio, distingue el recojo y sabe cuánto pagará. | [Guía visual y láminas de referencia](diseno/guia-visual-ayacucho.md) y [escenario de aceptación AC-13](../specs/001-pedido-con-recojo/aceptacion.md) |
| Fundador, implementador y encargado | Registrar versión, casos probados, fallos y diferencias económicas. Tras el piloto, decidir por línea con ingresos cobrados, costos imputados y capacidad del aliado. | [Criterios y acta de decisión](evaluacion/criterios-y-acta.md) |

## Qué proyecto se desarrolla y en qué orden

Un solo repositorio mantiene el panel de gestión, los servicios de pedidos y los contratos de los canales públicos. Cada tienda puede encargar una web exclusiva. La app común reúne los comercios y usa el mismo catálogo de cada sede. En el negocio se mide por separado el rendimiento de las suscripciones y servicios web, la captación por marketplace y el despacho con el aliado. [Modelo económico](../09_Modelo_de_Negocio_Huamanga.md) · [Principios de desarrollo](../.specify/memory/constitution.md)

| Entrega | Capacidad de la instalación local | Evidencia y próximo hito |
| --- | --- | --- |
| [001 · Pedido con recojo](../specs/001-pedido-con-recojo/spec.md) | Dos webs de marca y la vitrina comparten carta y panel. El turno distingue origen y comisión de cada pedido. | El primer expediente queda como ejemplo histórico de SDD. Sigue abierta la evaluación en teléfono con lector de pantalla. [Acta de recojo](evaluacion/acta-001-local.md) |
| [002 · Despacho con aliado](../specs/002-despacho-local/spec.md) | Desde los dos canales se cotiza por sede, se reserva cupo y se sigue el viaje atendido por el operador ficticio. | Antes del reparto real, acordar cobertura, horario, tarifa y custodia del dinero con el socio. [Tareas de despacho](../specs/002-despacho-local/tasks.md) |
| [003 · Liquidación y ajustes](../specs/003-liquidacion-local/spec.md) | El dueño rinde por referencia, explica diferencias y descarga la constancia de un corte por sede y día. | La primera liquidación real requiere el turno y el dinero efectivamente rendido por el socio. [Evaluación local](evaluacion/acta-operacion-local.md) |
| [004 · Compra móvil](../specs/004-compradores-movil/spec.md) | La vitrina web ofrece instalación en navegadores compatibles. El cliente Flutter usa la misma API para recojo y reparto. | Se verificaron en local instalación web y contrato HTTP. Quedan compilaciones y pruebas nativas con Flutter, Android e iOS y validación asistida en teléfono. [Tareas móviles](../specs/004-compradores-movil/tasks.md) |
| [005 · Caja de la plataforma](../specs/005-caja-plataforma/spec.md) | El fundador registra cobros, costos, retiros y correcciones. El corte distingue efectivo, devengo y dinero del operador. | Los indicadores del corredor señalan qué datos y denominadores se observaron. Decidir expansión requiere evidencia del piloto comercial. [Caja](operacion/caja-de-la-plataforma.md) · [Evaluación por corredor](operacion/evaluar-corredor.md) |
| [006 · Gestión de la carta](../specs/006-gestion-de-carta/spec.md) | Dueño y encargado crean, editan, archivan y reactivan platos por sede con fotos de su biblioteca. Los pedidos confirmados conservan el nombre y precio pactados. | Revisar el cambio en web propia y vitrina, un carrito abierto durante el retiro, dos editores concurrentes y la visibilidad de una foto antes y después de publicarla. [Casos de aceptación](../specs/006-gestion-de-carta/aceptacion.md) · [Tareas y evidencia](../specs/006-gestion-de-carta/tasks.md) |
| **Ampliaciones de gestión por demanda** | Multisede avanzada, inventario, mesas, nuevas zonas e integraciones. | Priorizar por observación, renovaciones al precio probado, horas ahorradas o volumen y contribución que justifiquen el costo. [Plan de gestión](../07_Plan_SDD_Comercio_y_Gestion.md) |

## Usar Spec Kit desde Codex

La configuración del proyecto usa **GitHub Spec Kit 1.4.3** con la extensión **Assess 1.0.2**. Abrir Codex en la raíz del proyecto. Las instrucciones con `$speckit-` se escriben en el chat. Las órdenes de PowerShell se ejecutan en una terminal. GitHub documenta por separado la investigación de una idea y el desarrollo de una función. [Guía de desarrollo](https://github.github.com/spec-kit/quickstart.html) · [Guía de evaluación](https://github.github.com/spec-kit/guides/assessment.html)

**Para retomar 006**, el [selector local](../.specify/feature.json) apunta a su carpeta. Leer primero las [tareas de carta](../specs/006-gestion-de-carta/tasks.md) y la última entrada del estado. Se puede revisar la correspondencia entre los requisitos y su evidencia con este mensaje.

```text
$speckit-analyze Revisa la entrega 006 contra la constitución, aceptacion.md, plan.md y tasks.md. Comprueba permisos por sede, fotos de la carta, altas repetidas, ediciones concurrentes y continuidad de un pedido al retirar un plato. Indica cualquier contradicción usando sus IDs.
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
Set-Content -Encoding utf8 -Path .specify/feature.json -Value '{"feature_directory":"specs/006-gestion-de-carta"}'
```

Para consultar la instalación con la caché del equipo, ejecutar `uvx --offline --from specify-cli==1.4.3 specify extension list`. Las habilidades, las plantillas, los scripts de PowerShell y el historial de decisiones se leen desde esta carpeta. Abrir o actualizar los documentos de trabajo solo requiere acceso al disco.

## Cómo registrar un cambio

Si una visita revela, por ejemplo, que quien entrega el pedido en caja es otra persona, registrar el hecho en investigación y enlazarlo al requisito de permisos. El responsable de producto decide si cambia la entrega 001 o se abre otra función. Si cambia 001, actualizar requisito, escenario y tareas en la misma revisión, repetir los casos afectados y anotar versión y resultado en el acta. Para una petición visual, el alta identifica la web y versión del diseño afectadas. Para una nueva regla de precios o gestión, se especifica el comportamiento reutilizable y su efecto sobre pedidos anteriores.
