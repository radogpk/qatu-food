# Plan técnico de la experiencia de app de reparto

- `db/migrations/027-verticales.sql`: columnas de vertical, cocinas, logo, frase, mínimo, preparación y demostración en `merchants`; pasillo, descripción, presentación, existencias y destacado en `products`; `coupons.public`; función `unaccent_simple` para buscar sin tildes.
- `src/catalogo/verticales.ts`, `src/catalogo/catalogo.ts`, `src/catalogo/inicio.ts`: verticales, cocinas, filtro de demostración, valoración combinada, popularidad, envío mínimo y promoción; `portada()` y `buscar()`.
- `src/app/api/v1/inicio` y `src/app/api/v1/buscar`: rutas públicas; la búsqueda con límite por minuto.
- `scripts/semilla-huamanga.mjs`, `scripts/ilustraciones-demo.mjs`, `db/seed/huamanga-demo.json`, `scripts/db.mjs demo`: semilla y dibujos propios en `public/imagenes/demo/`.
- `movil/lib/main.dart` con `vistas_inicio.dart`, `vistas_local.dart`, `vistas_cuenta.dart`; `movil/lib/compra.dart` con portada, búsqueda, historial, direcciones y edad.
- `src/vitrina/portada.tsx` y `portada.css`; `src/compra/carta.tsx` y `local.css`; iconos nuevos en `src/webs/identidad.tsx`.
- Pruebas: `tests/integration/portada.test.mjs`, `tests/e2e/portada.test.mjs`, `movil/test/portada_test.dart`, ajustes de nombres accesibles en `compra.test.mjs` y `vitrina-instalable.test.mjs`, y el bloqueo `AYP_DEMO` en `publicacion.test.mjs`.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
