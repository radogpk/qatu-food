# Acta de evaluación local · 021 Rediseño visual

**Corte del 6 de diciembre de 2026, hora de Lima.** El fundador pidió el 6 de diciembre una identidad propia a partir de sus referencias, porque la interfaz anterior le parecía genérica. Se verificó en PostgreSQL 17 y Next.js (compilación `PRM-7P93K1NMuyWEE2GOi`) y en el emulador Android que todas las superficies usan el nuevo sistema sin cambiar su función ni sus nombres accesibles. [Especificación](../../specs/021-rediseno-visual/spec.md) · [Tareas](../../specs/021-rediseno-visual/tasks.md) · [Estado del proyecto](../../ESTADO_DEL_PROYECTO.md)

**Cobertura verificada.** **117 de 117 pruebas** (82 de integración y 35 de navegador o contrato HTTP), `flutter analyze` sin hallazgos y `flutter test` 10 de 10. Carga: p95 en frío 265 ms y en caliente 29 ms. El respaldo se restauró y verificó en 760 ms (`2026-12-06T23-37-42-015Z-nGqpDJ`). [Salida completa](../../.ayp-local/evidencia-021/verificacion-completa.txt) · [Comparación antes y después](../../.ayp-local/rediseno/comparacion.html)

## Dirección visual

- **Paleta de Ayacucho** como tokens en `src/app/base.css`: marfil de fondo, tinta para texto, la cabecera de la vitrina y bandas oscuras, arcilla para la acción principal y la portada, ocre para la portada y los acentos, hoja para «abierto», «listo» y foco, pardo para texto secundario; más tonos tenues para estados.
- **Tipografía local con licencia OFL**: Barlow Condensed (600, 700) para titulares y Barlow (400–700) para texto, servidas desde `public/fuentes` y empaquetadas en la app.
- **Patrones de las grandes apps, sin su marca**: búsqueda dentro de la portada, chips de categoría con icono, tarjetas con foto del plato y sello abierto/cerrado, medios de pago visibles, barra fija «Ver carrito» en móvil, avance del pedido por pasos y estados vacíos o de carga.
- **Retablo con mesura**: la flor de ocho pétalos marca la cabecera, los pasos del pedido, los estados vacíos y el arco de la portada; las fotos de los platos son las protagonistas.
- **Paneles** (gestión, liquidaciones, aliado y administración): banda tinta con flor ocre, navegación en píldoras, tarjetas y estados por color acompañados siempre de su palabra.
- **App Flutter**: tema Material 3 con los mismos tokens, barra arcilla, portada ocre, tarjetas con foto, barra tinta del carrito, pasos con la flor, icono y arranque propios.

## Resultados por escenario

| Caso | Resultado | Qué se comprobó y dónde repetirlo |
| --- | --- | --- |
| AC-01 · Tokens y fuentes | Pasa en local | `@font-face` locales con `OFL-Barlow.txt`; ninguna petición sale del equipo. [base.css](../../src/app/base.css) |
| AC-02 · Comprador | Pasa en local | 16 capturas web «antes» y «después»; e2e de compra, seguimiento y cuenta en verde sin cambiar nombres accesibles. [Comparación](../../.ayp-local/rediseno/comparacion.html) |
| AC-03 · Paneles | Pasa en local | Gestión, liquidaciones, aliado y administración en verde. |
| AC-04 · App | Pasa en local | `flutter analyze` limpio, 10 de 10 pruebas; 5 capturas del emulador. |
| AC-05 · Accesibilidad | Pasa en local | axe sin infracciones en las 9 rutas a 360 px; sin desborde horizontal a 360 y 412 px con texto normal y al 200 % en 9 rutas (vitrina, webs propias, cuenta, gestión, aliado, administración y libro). [Prueba de accesibilidad](../../tests/e2e/accesibilidad.test.mjs) |

## Revisión

- **Corregido:** `entrega.module.css` y `publico.css` empezaban con un BOM UTF-8 que invalidaba la primera regla; los grupos «¿Cómo recibirás tu pedido?» y «¿Cómo pagarás?» mostraban el borde gris del navegador.
- **Corregido:** la primera corrida falló en contraste: «Huamanga» en ocre sobre la banda arcilla da 3.7:1 y solo vale como texto grande; ahora va en negrita 700 y nunca baja de 20 px.
- **Corregido:** los reinicios de estilo en `.ayp-publico :is(...)` ganaban especificidad a las clases y quitaban el peso de los botones; ahora van en `:where(...)`.
- **Corregido:** el chip «Pizzería» mostraba el icono genérico (la expresión buscaba «pizza»).
- **Corregido:** en la app, «Confirmado» y «Preparando» se partían a media palabra en el avance a 360 dp; ahora cada paso ocupa una línea y se reduce si hace falta.
- **Corregido:** la foto 16:10 de la tarjeta empujaba «Pollería Prueba» fuera de la superficie de prueba de 800 × 600; la foto tiene alto fijo de 176.
- El detector de diseño no devolvió hallazgos en los archivos cambiados.
- **Revisión de diseño independiente** (contra el contrato de dirección, con las capturas). Su veredicto fue que aún no cumplía. Se corrigió:
  - la portada en campo ocre contradecía la guía, que reserva el ocre a la flor y a los avisos: ahora es arcilla con texto marfil y «hoy?» en ocre, y la cabecera de la vitrina pasó a tinta;
  - a 360 px la portada se compactó (titular, arte del retablo y entradilla más cortos);
  - la etiqueta «Web del comercio» / «Vitrina común» encima del nombre ahora es el primer chip, y la carta de la vitrina abre con la foto del comercio;
  - los estados de los pedidos en gestión usaban signos Unicode (○ ◉ ◐ ✓ ×): ahora es la flor del retablo, que se abre según el avance, y una cruz dibujada para rechazado o cancelado;
  - en la app, la referencia ya no repite «Referencia», el estado va en mayúscula y el verde hoja solo aparece en «listo» o cerrado; las tarjetas muestran «Abierto» o «Cerrado ahora» según la atención real y los medios de pago; se quitó la flor suelta junto a «Restaurantes»; la portada pasó a tinta para no fundirse con la barra arcilla.
- **Corregido en la corrida:** la prueba de turno mide el contraste del icono de estado por `header span[aria-hidden]`; la flor nueva va dentro de ese `span`.
- **No se aplicó:** la búsqueda montada sobre el borde de la banda (anotada como adaptación en el contrato) ni el rótulo «Referencia del pedido», que nombra el dato y no es un titular.

## Límites

- En la app, un plato con opciones se agrega con el botón «+» sin abrir el selector de opciones; ya ocurría antes del rediseño y queda anotado para la revisión general.
- axe deja como «requiere revisión» el título «Restaurantes» de la vitrina (no puede resolver el fondo); el contraste real es tinta sobre marfil, 13.8:1.
- **Fotos:** las cuatro imágenes de ensayo son pequeñas (la de pizza mide 467 × 240) y la del pollo es una ilustración: a tamaño de portada se ven blandas. No se generaron fotos nuevas porque el trabajo es local y sin fuentes externas. Cada comercio real debe subir las suyas; la procedencia queda en `public/imagenes/PROCEDENCIA.md`.
- La tirada de composición (seed `9bd2c724b3c6a72630685da4e6118b9e`) se hizo después de construir y no se presentó: el fundador puede elegir otra composición de la vitrina sobre la misma identidad.
- Sin modo oscuro.

## Adenda · v2 del rediseño (7 de diciembre de 2026)

**Pedido.** El fundador envió como referencia [«Pedidos Ya — Rediseño UX/UI», de Agustina Velasco](https://www.behance.net/gallery/121463035/Pedidos-Ya-Rediseno-UXUI) y pidió usarla porque «usa los colores de Ayacucho». La obra se analizó en el navegador del equipo. Las cuatro capturas de consulta están en [referencias/behance-pedidosya](../diseno/referencias/behance-pedidosya/LEEME.md), solo para uso interno, con autora y dirección.

**Qué cambió respecto de la v1.**

- **Paleta.** La v1 usaba engobes de Quinua: arcilla `#9C3729`, ocre, marfil y tinta parda. La v2 usa la grana de la cochinilla (`#D6084C`), el naranja (`#F28C1B`) y el verde (`#26704F`) del retablo, sobre cal (`#F7F5F2`), con tinta de noche (`#1D1B2F`). No se usa el rojo de la marca de referencia (`#FF004B`). Las variables conservan sus nombres. El porqué y los contrastes están en la [guía visual](../diseno/guia-visual-ayacucho.md#paleta-v2-7-de-diciembre-de-2026).
- **Vitrina.** La cabecera pasa a ser blanca, con la marca en grana. El banner es grana, con búsqueda en pastilla blanca y la acción «Explorar restaurantes» en blanco con texto grana. Las categorías son círculos con el nombre debajo, y la elegida se rellena de grana. Las fichas tienen esquinas de 16 px y nombre en Barlow recta.
- **Carta y carrito.** «Agregar» pasa a una pastilla grana tenue: la grana fuerte queda para la acción principal. La barra fija del carrito es grana, con el contador en blanco.
- **Tipografía.** La condensada queda para los h1 y la marca. Los títulos de sección y de tarjeta pasan a Barlow 700.
- **App.** La barra superior es blanca, con marca grana. El bloque de inicio y la barra del carrito pasan a grana, y las tarjetas tienen 16 dp. Se conservan la flor del retablo, el arco y Barlow.

**Qué no se tomó de la referencia:** logotipos, nombre, ilustraciones, iconos, textos y el rojo de marca. Tampoco funciones que AYP no tiene, como comparar precios o un carrito con varios comercios.

**Revisión.**

- La primera corrida de la suite falló en axe por contraste en la ubicación del banner: texto blanco sobre un velo translúcido sobre grana. Se corrigió con fondo grana oscura (7,62:1).
- La prueba `AC-13` exigía el color de fondo de la acción de la v1 (`rgb(156, 55, 41)`). Ahora exige el blanco de la v2 y sigue midiendo el contraste mínimo de 4,5:1.
- Con la compilación `EKAMhEQ9lmwI8_csDAJjX` pasaron **127 de 127 pruebas** (90 + 37), con axe sin infracciones, la carga (p95 de 357 ms en frío y 67 ms en caliente, 2 aprobados y 8 `SIN_CUPO`) y el respaldo (`2026-12-07T03-42-10-931Z-GeTHPK`, 1063 ms).
- No hubo desborde horizontal a 360 ni a 412 px, con texto normal y al 200 %, en `/`, las dos webs, la vitrina, `/cuenta`, `/gestion`, `/aliado`, `/admin` ni el Libro de Reclamaciones.
- En la app, `flutter analyze` no encontró problemas y `flutter test` pasó.

**Evidencia.**

- [Comparación antes / v1 / v2](../../.ayp-local/rediseno/comparacion.html)
- [Capturas v2](../../.ayp-local/rediseno/despues-v2/)
- [Salida de la suite](../../.ayp-local/evidencia-021v2/verificacion-completa.txt)

**Límite.** El emulador Android se colgó: sin servicio `package` y con el reloj detenido, incluso después de `adb reboot`. Pasaron más de 15 minutos y se anotó. Las capturas de la app v2 quedan para la revisión general, con arranque en frío. La app v2 pasó `flutter analyze` sin problemas y `flutter test` 12 de 12.
