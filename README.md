# Qatu Food · Huamanga

Plataforma de pedidos y delivery para negocios de Huamanga (Ayacucho, Perú). Cada comercio vende desde **su propia web con su marca** y desde una **vitrina común** (marketplace), recibe ambos tipos de pedido en un **panel de gestión** y puede ofrecer **delivery con repartidores propios o un operador aliado**. Incluye una **app móvil Flutter** para compradores y repartidores.

> Proyecto final del curso. Todo el sistema corre en local con datos ficticios: no hay cobros, envíos ni proveedores reales activos (los adaptadores externos están simulados y apagados por defecto).

## Qué resuelve

| Actor | Qué puede hacer |
| --- | --- |
| Comprador | Explorar la vitrina o la web del comercio, armar el carrito con variantes, elegir recojo o delivery, pagar contraentrega o Yape/Plin (simulado), seguir el pedido en vivo, dejar reseñas y usar cupones. |
| Comercio | Gestionar carta, fotos, horarios y pausas; recibir y preparar pedidos por roles (dueño, encargado, cocina); ver reportes, liquidaciones diarias y su plan mensual. |
| Repartidor / aliado | Aceptar viajes, registrar retiro y entrega, rendir el efectivo cobrado. |
| Plataforma | Administración, multiciudad, soporte e incidencias, libro de reclamaciones, marketing, caja propia y métricas. |

## Arquitectura

```
  Navegador (vitrina, webs de comercios,            App Flutter
  panel de gestión, portal del aliado)              (Android / iOS / Web)
                 │                                         │
                 └────────► Next.js 16 · React 19 · TS ◄───┘
                            · páginas (src/app)
                            · API REST /api/v1 (src/app/api)
                            · módulos de dominio (src/compra, src/despacho, src/gestion, …)
                            · adaptadores de proveedores (simulados)
                                         │ pg
                                         ▼
                            PostgreSQL 17 (40 migraciones en db/migrations)
```

- **Monolito modular en Next.js**: cada carpeta de `src/` es un módulo de dominio (compra, despacho, envíos, gestión, liquidaciones, pagos, cupones, reseñas, reportes, soporte, marketing, mapa, etc.); `src/app` contiene las páginas y las rutas de la API.
- **PostgreSQL** como única fuente de verdad, con migraciones SQL versionadas y siempre compatibles hacia atrás (solo se agregan columnas con valor por defecto, tablas o índices `CONCURRENTLY`).
- **Proveedores externos detrás de adaptadores** (pagos, comprobantes electrónicos, SMS, correo, push). Hoy solo existe el modo `simulado`; ninguna llamada sale del equipo.
- **Mapa y rutas** con MapLibre y datos de OpenStreetMap de Huamanga (`datos/mapa`) para calcular el envío por distancia.
- **App móvil** en Flutter (`movil/`), que consume la misma API.
- **Despliegue reproducible** con `Dockerfile` (imagen multietapa sin root), `docker-compose.*.yml` y Caddy como proxy HTTPS (`Caddyfile.*`).

| Carpeta | Contenido |
| --- | --- |
| `src/` | Aplicación web y API (Next.js + TypeScript) |
| `db/migrations/` | Esquema de base de datos en SQL |
| `movil/` | App Flutter (Android, iOS, Web, Windows) |
| `tests/integration/` | Pruebas de integración contra PostgreSQL (test runner de Node) |
| `tests/e2e/` | Pruebas de navegador con Playwright y axe (accesibilidad) |
| `scripts/` | Base de datos, servicio local, despliegue, carga y verificaciones |
| `specs/` | Una especificación por entrega (spec, plan, tareas, aceptación) |
| `sdd/` | Metodología, arquitectura, diseño, operación y actas de evaluación |
| `00_…` a `10_…` | Documentos de negocio: plan, modelo comercial, hoja de ruta |

## Enfoque de desarrollo

El proyecto se construyó con **Spec-Driven Development (SDD)**: cada funcionalidad nace como especificación en `specs/NNN-…/` (qué y por qué), pasa a un plan técnico y a una lista de tareas, y se cierra con criterios de aceptación y un acta de evaluación en `sdd/evaluacion/`. Son 41 entregas incrementales, desde el pedido con recojo (001) hasta el modo piloto con despliegue sin cortes (040–041). El estado vivo está en [ESTADO_DEL_PROYECTO.md](ESTADO_DEL_PROYECTO.md).

## Cómo ejecutarlo

Requisitos: Node 24, pnpm 12 y PostgreSQL 17 (o Docker). Para la app móvil, Flutter 3.x.

### Opción A · Docker

```bash
docker compose -f docker-compose.ensayo.yml up --build
```

Levanta PostgreSQL, la aplicación y Caddy con valores de ensayo ficticios.

### Opción B · Local

```bash
cp .env.example .env.local            # ajustar DATABASE_URL a tu PostgreSQL local
pnpm install --frozen-lockfile
pnpm run db:migrate                   # crea el esquema
pnpm run db:seed && pnpm run db:demo  # comercios y cuentas ficticias
pnpm run build && pnpm start          # http://127.0.0.1:3000
```

En Windows, `pwsh -NoProfile -File ./scripts/servicio-local.ps1` hace todo lo anterior y verifica la salud en `http://127.0.0.1:3000/api/v1/salud`. Detalle en la [guía de desarrollo local](sdd/desarrollo-local.md).

Pantallas principales: vitrina (`/`), web de la pollería (`/tienda/polleria`), panel de gestión (`/gestion`) y portal del aliado (`/aliado`). Cuentas de prueba ficticias: `dueno.a`, `encargado.a`, `cocina.a` y `dueno.b`, con clave `SoloLocal-001!`.

### App móvil

```bash
cd movil
flutter pub get
flutter run --dart-define=QATU_API=http://127.0.0.1:3000
```

## Pruebas

| Tipo | Orden | Qué cubre |
| --- | --- | --- |
| Integración | `pnpm run test:integracion` | 50 archivos: pedidos, despacho, liquidaciones, pagos, cupones, reseñas, mapa, soporte, piloto… sobre PostgreSQL real |
| Navegador (E2E) | `pnpm run test:navegador` | 42 recorridos con Playwright, incluida accesibilidad con axe y cabeceras de seguridad |
| Todo | `pnpm test` | Integración + compilación + E2E |
| Tipos | `pnpm run typecheck` | TypeScript estricto |
| Carga | `pnpm run test:carga` | Ensayo de concurrencia (`docker-compose.carga.yml`) |
| Móvil | `cd movil && flutter test` | Pruebas de widgets y del contrato con la API |
| Trazabilidad | `pwsh -File ./sdd/verificar.ps1` | Que cada especificación tenga plan, tareas y aceptación |

## Guía detallada de la demostración

> **Nombre definitivo: Qatu Food** (confirmado por el fundador el 7 dic 2026, entrega 027), parte de su ecosistema de software. El nombre visible sale de [`marca.json`](marca.json): la web lo importa y `node scripts/aplicar-marca.mjs` lo lleva a la app y a los manifiestos. Identificadores: app `pe.qatu.food` (Android e iOS), paquete Dart `qatu_food`, paquete npm `qatu-food`, referencias nuevas `QF-…` (las `AYP-…` anteriores siguen válidas). Variables de entorno: **`QATU_*` es la forma oficial**; `AYP_*` queda como alias temporal (si ambas existen con valores distintos, la publicación se bloquea). La carpeta `F:\PROYECTOS\AYP`, la base `ayp_dev` y los nombres internos de tablas no cambian; renombrarlos es una tarea opcional descrita en [desarrollo local](sdd/desarrollo-local.md#renombrar-carpeta-y-base-opcional).

Plataforma para que un negocio venda desde una web con su marca y desde una vitrina común, reciba ambos tipos de pedido en su panel y pueda ofrecer delivery con un operador aliado.

**Para continuar una sesión, abrir [ESTADO_DEL_PROYECTO.md](ESTADO_DEL_PROYECTO.md).** Ahí figuran el trabajo verificado, los asuntos abiertos, el responsable y el siguiente paso. El proyecto se desarrolla y se prueba en esta carpeta local.

## Abrir la demostración en este equipo

Desde PowerShell en la raíz, con las dependencias y la base de ensayo preparadas, ejecutar:

```powershell
pwsh -NoProfile -File ./scripts/servicio-local.ps1
```

Al recibir el mensaje de disponibilidad, abrir la [vitrina de compradores](http://127.0.0.1:3000/), la [web de la pollería](http://127.0.0.1:3000/tienda/polleria), la [web de la pizzería](http://127.0.0.1:3000/tienda/pizzeria), el [panel de gestión](http://127.0.0.1:3000/gestion) o el [ensayo de delivery](http://127.0.0.1:3000/ensayo/delivery). En la [guía local](sdd/desarrollo-local.md) están las cuatro cuentas ficticias, la primera instalación y la detención. Un recorrido inicial es comprar un combo por S/ 40 desde la pollería, confirmar el recojo en el panel y comparar la comisión con una compra iniciada desde la vitrina.

| Para qué | Qué abrir |
| --- | --- |
| Entender qué vendemos y en qué orden avanzamos | [Modelo de negocio vigente](09_Modelo_de_Negocio_Huamanga.md) · [Ruta hasta operación y expansión](sdd/ruta-hasta-operacion.md) |
| Trabajar con especificaciones y validar el mercado | [Guía SDD](sdd/README.md) · [Plan de campo](sdd/investigacion/plan-de-campo.md) · [Registro de evidencia](sdd/investigacion/registro-de-evidencia.md) |
| Desarrollar y probar la primera entrega | [Entorno local](sdd/desarrollo-local.md) · [Especificación](specs/001-pedido-con-recojo/spec.md) · [Plan técnico](specs/001-pedido-con-recojo/plan.md) · [Tareas](specs/001-pedido-con-recojo/tasks.md) · [Aceptación](specs/001-pedido-con-recojo/aceptacion.md) |
| Incorporar un comercio y preparar sus canales | [Guía de alta](10_Implementacion_por_Negocio.md) · [Ficha reutilizable](plantillas/Ficha_de_alta_de_comercio.md) · [Identidad visual](sdd/diseno/guia-visual-ayacucho.md) · [App Android e iOS](sdd/arquitectura/app-movil.md) |
| Probar el reparto o preparar una compilación móvil | [Escenarios de despacho y conciliación](sdd/investigacion/ensayo-tecnico-reparto.md) · [Fuentes y pruebas del cliente Flutter](movil/README.md) |
| Atender delivery desde las mismas webs y cerrar el día | [Despacho integrado](specs/002-despacho-local/spec.md) · [Portal del aliado local](http://127.0.0.1:3000/aliado) · [Liquidaciones del dueño](http://127.0.0.1:3000/gestion/liquidaciones) |
| Llevar la caja del fundador y evaluar el corredor | [Cobros propios, gastos y retiros](sdd/operacion/caja-de-la-plataforma.md) · [Evaluación por corredor](sdd/operacion/evaluar-corredor.md) |
| Evaluar, publicar y dar soporte cuando se autorice | [Criterios y acta](sdd/evaluacion/criterios-y-acta.md) · [Publicación y recuperación](sdd/operacion/publicacion-y-soporte.md) |

Los documentos numerados 00 a 05 conservan los antecedentes y el análisis inicial. Las decisiones vigentes de negocio están en el modelo 09. Los documentos 06 a 08 desarrollan la estrategia, el comercio y el reparto con aliado. La carpeta `specs/` guarda una especificación por entrega y `sdd/` reúne los procedimientos reutilizables y sus evidencias.

## Probar un turno de reparto

1. En la [vitrina](http://127.0.0.1:3000/), abre Pollería Prueba y agrega el combo de S/ 40. Elige delivery, una dirección ficticia en Centro y el turno **Ensayo local** del día disponible. Revisa S/ 9 de envío y S/ 49 a pagar. Guarda el enlace privado de seguimiento.
2. En [gestión](http://127.0.0.1:3000/gestion), entra como `dueno.a` con `SoloLocal-001!`. Confirma el pedido, pásalo a preparación y márcalo listo.
3. En el [portal del aliado](http://127.0.0.1:3000/aliado), entra como `operador.local` con `AliadoLocal-002!`. Acepta el viaje, registra el retiro y luego la entrega. El comprador puede actualizar el estado desde su enlace.
4. En [liquidaciones](http://127.0.0.1:3000/gestion/liquidaciones), el dueño elige la fecha de entrega en Lima, registra el importe ficticio rendido por la referencia, cierra y descarga su constancia. Para un pedido captado por la vitrina, deben figurar S/ 38,40 para el comercio, S/ 8 para el aliado y S/ 2,60 para AYP. Desde la web propia, el comercio conserva S/ 40 y AYP recibe S/ 1 por despacho.
