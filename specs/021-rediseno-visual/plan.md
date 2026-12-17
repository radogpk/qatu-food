# Plan técnico del rediseño visual

- `src/app/base.css`: tokens, `@font-face` locales, selección, cursor y movimiento reducido. `public/fuentes/*.woff2` desde `@fontsource/barlow` y `@fontsource/barlow-condensed` (dependencias de desarrollo) con `OFL-Barlow.txt`.
- `src/webs/publico.css`: reescrito con los mismos nombres de clase; los reinicios van en `:where(.ayp-publico)` para no ganar especificidad a las clases.
- `src/webs/identidad.tsx`: iconos nuevos e `iconoCategoria()`; la cabecera es una banda arcilla en la vitrina.
- `src/vitrina/descubrimiento.tsx`, `src/compra/carta.tsx` y `src/compra/seguimiento.tsx`: búsqueda en la portada, chips, sello abierto/cerrado, barra fija del carrito y pasos del pedido con `aria-current="step"`.
- `src/app/gestion/panel.module.css` y `src/app/gestion/liquidaciones/panel.module.css`: el mismo sistema en los paneles; el estado del pedido se colorea con `data-estado`.
- `movil/lib/tema.dart`, `movil/lib/main.dart`, `movil/lib/modalidad.dart`, `movil/pubspec.yaml` y recursos Android: tema Material 3, fuentes empaquetadas, icono y arranque.
- Capturas: `scripts/capturas-rediseno.mjs` (web), `scripts/capturas-app.ps1` (emulador) y `scripts/comparacion-rediseno.mjs` (página lado a lado). Registro de diseño: `PRODUCT.md` y `DESIGN.md`.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
