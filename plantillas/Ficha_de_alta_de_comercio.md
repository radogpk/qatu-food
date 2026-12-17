# Ficha de alta de comercio

Copia esta ficha para cada alta. Sustituye los campos entre corchetes y marca «No aplica» con un motivo cuando corresponda. Usa roles y referencias a registros autorizados. Mantén las credenciales, claves, datos bancarios y datos personales fuera de esta ficha. La muestra de catálogo es ficticia y se reemplaza antes de publicar.

## Comercio, sede y alcance

| Dato | Completar |
| --- | --- |
| Comercio y rubro | [Nombre comercial] · [rubro] · [identificador interno] |
| Sede y ciudad | [Nombre e ID de sede] · [ciudad y zona] · [referencia autorizada del punto de recojo] |
| Alta comercial | [Quién presentó al prospecto] · [responsable de incorporación] · [fecha] |
| Aprobación y operación | [Rol que aprueba marca y condiciones] · [rol que mantiene carta y horarios] · [rol que confirma y prepara pedidos] |
| Alcance contratado | [Plan, mensualidad, comisión de app y servicios opcionales] · [qué entra en esta alta] · [entregables y fecha] |
| Soporte | [Responsable técnico de plataforma] · [responsable del comercio por turno] · [referencia al canal de ayuda] |

## Web propia, app y panel

- **Web de marca** [Dominio o subdominio, responsable de DNS y referencia web]. Definir estructura, navegación, composición, tipografías, colores, imagen, textos y comportamiento móvil. Adjuntar referencias de logotipo, fotos y otros recursos con aprobación de uso. Indicar quién aprueba el diseño y la versión.
- **App común** [Nombre visible, descripción corta, portada, categoría y sedes publicadas]. La ficha usa la misma carta y disponibilidad de la web. Registrar los enlaces y QR propios que conservan origen directo incluso al abrir la app.
- **Material visual del comercio** [Foto de portada y plato representativo, autor o responsable y permiso de uso] · [paleta y tipografías de la web propia] · [composición y recortes aprobados para la ficha móvil]. Si el comercio encarga una ilustración inspirada en una tradición local, registrar [referencia concreta, autoría y crédito acordado]. En la vitrina se aplica la [guía visual común](../sdd/diseno/guia-visual-ayacucho.md).
- **Panel estándar configurable** [Roles y módulos habilitados por sede]. Revisar los módulos de piloto disponibles para esta alta: catálogo, disponibilidad y horarios, bandeja de pedidos, preparación, recojo o entrega, ventas, cobros e incidencias. Marcar cada uno como habilitado, pendiente o no contratado. Registrar caja, mesas, cocina avanzada, inventario, costos y fidelización en [módulos futuros solicitados].
- **Contrato del checkout común** [Versión de la especificación y responsable]. La web puede tener un diseño completamente propio y la app su interfaz compartida. Ambas respetan las mismas reglas de carrito, precio, validación de opciones, origen, forma de pago y confirmación. Cada compra corresponde a un negocio, una sede y un pedido.

## Catálogo y operación

### Dar de alta un negocio de ensayo en la instalación local

Copiar el [JSON de muestra](../db/seed/comercios-demo.json) a un archivo local de trabajo, por ejemplo `.ayp-local/mi-comercio.json`. Conservar la lista exterior y dejar un solo comercio en la copia. Completar las decisiones de esta tabla y reflejarlas en ese archivo.

| Campos | Qué hay que definir |
| --- | --- |
| `id`, `slug`, `domain`, `branch.id` | [Clave estable del comercio], [ruta pública corta], [dominio de ensayo] y [clave estable de sede]. Usar valores propios y únicos. |
| `name`, `branch.name`, `branch.address`, `design`, `plan`, `rateBps` | [Nombre de marca], [sede y dirección de recojo], [versión del diseño disponible], [plan] y [tasa de marketplace en puntos básicos]. Un plan de 4% equivale a 400. |
| `category`, `coverImage` y `products[].image` | [Categoría], [portada del local] y [foto de cada plato]. Guardar los archivos autorizados en `public/imagenes/`, por ejemplo `public/imagenes/mi-comercio/plato.jpg`. En el JSON usar `/imagenes/mi-comercio/plato.jpg`. Se aceptan JPG, JPEG, PNG, WebP y AVIF. Documentar autor y permiso en esta ficha. |
| `products[]` y `staff[]` | Dar a cada producto su propio código, nombre, disponibilidad y precio entero en céntimos. S/ 18.00 se guarda como 1800. Asignar ID y login únicos a cada usuario, su rol y `passwordEnv`, por ejemplo `AYP_CLAVE_MI_COMERCIO_DUENO`. Configurar ese nombre en el entorno local con una clave individual de 12 caracteres o más. |

Con el clúster activo y las migraciones aplicadas, importar primero el borrador. Mientras el comercio sea borrador, se puede corregir el archivo y repetir el primer comando. Al publicar localmente, el importador conserva su configuración en posteriores ejecuciones.

```powershell
node --env-file=.env.local scripts/db.mjs draft .ayp-local/mi-comercio.json
node --env-file=.env.local scripts/db.mjs seed .ayp-local/mi-comercio.json
```

Verificar la nueva ficha en la vitrina, la web en `/tienda/SLUG`, su entrada directa en `/r/SLUG`, el acceso al panel con la cuenta de esa sede y el total de un producto. Esta carga en el entorno de ensayo usa fotos y pedidos de prueba. La autorización de una alta comercial y las condiciones de lanzamiento quedan en los campos de aceptación. [Entorno y accesos](../sdd/desarrollo-local.md)

### Levantamiento de catálogo

Importar desde [referencia a carta aprobada]. Repetir una fila por producto y documentar cada grupo de opciones. Validar precio, moneda, vigencia, disponibilidad por sede y topes de unidades antes de publicar.

| ID o SKU | Categoría y producto de muestra | Precio | Disponibilidad | Grupo de opciones y reglas |
| --- | --- | ---: | --- | --- |
| EJ-01 | Combos · Combo de muestra | S/ 18.00 | Sede de prueba · 18:00–21:00 | Tamaño: regular +S/ 0 o grande +S/ 4, mín. 1 y máx. 1. Adicionales: salsa +S/ 1 o queso +S/ 2, mín. 0 y máx. 2, sin repetir. |
| [SKU] | [Categoría · nombre · referencia de imagen] | [Precio S/] | [Sede, franja y estado] | [Grupo, opciones, diferencias de precio, selección mín./máx. y si se permite repetir] |

- **Horario** [Días y horas de atención por sede] · [corte de pedidos] · [excepciones, feriados y aviso por cierre] · [tiempo de preparación].
- **Pagos** [Medios habilitados por canal y modalidad] · [quién cobra productos y envío] · [confirmación de pago, comisión, incidencias, reembolsos y liquidación].
- **Origen de compra** [Directo web, enlace/QR propio o vitrina de la app]. Registrar por separado el origen comercial del prospecto y el operador de reparto. La venta directa tiene 0% de comisión de venta. Anotar [comisión aplicable sobre productos de pedidos completados de la vitrina].
- **Modalidad** [Recojo, delivery aliado u otro operador autorizado]. Para recojo definir [ventana e instrucciones]. Para delivery registrar [aliado confirmado o estado pendiente] · [zonas, franjas y cupos] · [tarifa y cotización] · [quién despacha, atiende incidencias y liquida]. Habilitar el aliado tras confirmar el acuerdo y probar el flujo. Compartir zona para cotizar y los datos necesarios para las entregas aceptadas, según las condiciones de uso y consentimiento aplicables.

## Aceptación, lanzamiento y reversión

- [ ] El comercio aprobó marca, carta, horarios, medios de pago y condiciones. [Aprobador · fecha · evidencia].
- [ ] El dueño reconoció su marca tanto en la web como en la ficha de la vitrina. En el teléfono se leen el nombre del plato, la sede, el importe en soles y «Pago al recojo», incluso con la foto desactivada. [Capturas de ambos canales · versión · responsable].
- [ ] Se probó una compra por la web y otra por la vitrina. Ambas llegan al mismo panel con origen correcto, total visible y pedido único incluso al reintentar. Las reglas mín./máx. y los permisos por sede funcionan. [Responsable · evidencia].
- [ ] Se probaron recojo y las modalidades de delivery habilitadas, incluido un caso fuera de cobertura. El operador comprobó estado, datos visibles y liquidación. [Responsable · evidencia o No aplica].
- [ ] Se fijaron [fecha y hora], [responsable de publicar web y app], [versión aprobada] y [responsable de revisar primeras compras].
- [ ] Se ensayó la reversión a [versión anterior de web y configuración]. Ante un fallo, [responsable] puede pausar pedidos nuevos en el canal afectado y volver a la versión anterior. Se conservan las cuentas, la carta vigente, los pedidos, su historial y los saldos. [Evidencia · responsable de atender pedidos abiertos].

**Ficha completa** cuando estén cubiertos los campos aplicables, las pruebas y aprobaciones tengan evidencia y haya un responsable para el lanzamiento y la reversión. Registrar [estado · fecha · pendientes y dueño].

[Guía de implementación por negocio](../10_Implementacion_por_Negocio.md) · [Plan de comercio y gestión](../07_Plan_SDD_Comercio_y_Gestion.md) · [Modelo de negocio Huamanga](../09_Modelo_de_Negocio_Huamanga.md)
