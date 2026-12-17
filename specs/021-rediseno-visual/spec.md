# 021 · Rediseño visual con identidad de Huamanga

El fundador juzgó la interfaz anterior genérica y pidió una identidad propia a partir de sus referencias (`sdd/diseno/referencias`, `sdd/diseno/guia-visual-ayacucho.md`, `paleta-ayacucho.png`). Esta entrega cambia el aspecto de todas las superficies sin cambiar su función, sus textos accesibles ni sus pruebas. De Uber Eats, PedidosYa y Rappi se toman solo patrones de uso conocidos por el comprador; nunca su marca, colores, ilustraciones ni tipografía. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — Un sistema de tokens único (`src/app/base.css`) con la paleta de Ayacucho (marfil, tinta, arcilla, ocre, hoja, pardo y sus tonos tenues), radios, sombras, curva de movimiento y dos familias locales con licencia libre (Barlow y Barlow Condensed, OFL, en `public/fuentes`). Ninguna fuente ni librería se pide a un servidor externo.
- FR-02 — Superficies del comprador (vitrina, webs propias de cada comercio, carta, variantes, carrito, seguimiento, cuenta y libro de reclamaciones): fotos de los platos como protagonistas, búsqueda dentro de la portada, chips de categoría con icono, tarjeta con sello de abierto o cerrado y medios de pago, barra fija del carrito en móvil, avance del pedido por pasos y estados vacíos o de carga propios. Cada web propia conserva su diseño.
- FR-03 — Paneles de gestión, liquidaciones, aliado de reparto y administración con el mismo sistema: banda de cabecera, navegación en píldoras, tarjetas, estados por color siempre acompañados de su palabra y tablas legibles.
- FR-04 — La app Flutter usa un tema Material 3 con los mismos tokens y fuentes empaquetadas, icono y pantalla de arranque propios.
- FR-05 — Accesibilidad sin retroceso: contraste AA (texto grande ≥ 3:1 y normal ≥ 4.5:1), objetivos táctiles de 48 px, foco visible, movimiento reducido respetado, sin desborde horizontal a 360 px con texto al 200 %. El motivo del retablo (la flor) se usa con mesura.

Fuera de alcance: cambios de flujo, de textos con valor legal o de datos; ilustraciones nuevas por comercio; modo oscuro.
