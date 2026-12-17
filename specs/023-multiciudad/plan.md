# Plan técnico de varias ciudades

- `db/migrations/025-ciudades.sql`: crea `cities(slug, name, region, active)` con Huamanga y añade `branches.city` (por defecto `huamanga`, con referencia a `cities`). Amplía la auditoría con la entidad `ciudad`.
- `src/catalogo/catalogo.ts`: `listarCiudades()` (solo activas, con sedes publicadas) y `listarComercios(ciudad)`, que filtra por ciudad activa. `Comercio` informa `city`.
- `src/admin/ciudades.ts`: `crearCiudad` y `cambiarCiudad`. `crearComercio` y `crearSede` aceptan `ciudad`.
- API: `GET /api/v1/ciudades`; `GET /api/v1/comercios?ciudad=`; en administración, `GET/POST ciudades` y `PATCH ciudades/<slug>`.
- Web: `src/app/page.tsx` lee `?ciudad=` y elige la ciudad (o la inicial). `Descubrimiento` muestra el selector cuando hay dos o más ciudades. En `/admin`, la vista «Ciudades» y el campo «Ciudad» en el alta.
- App: `movil/lib/compra.dart` pide las ciudades y filtra los comercios. `main.dart` muestra el selector.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
