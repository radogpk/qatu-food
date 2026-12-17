---
name: AYP Huamanga
description: Plataforma local de pedidos de Huamanga, enmarcada como un retablo, con la grana de la cochinilla y el naranja y el verde de las cajas de retablo sobre el blanco de cal (v2, 7 dic 2026).
colors:
  arcilla: "#d6084c"
  arcilla-oscura: "#a8063c"
  arcilla-tenue: "#fce4ec"
  ocre: "#f28c1b"
  ocre-tenue: "#feebd3"
  hoja: "#26704f"
  hoja-oscura: "#1d4f3c"
  hoja-tenue: "#e3f2ea"
  marfil: "#f7f5f2"
  papel: "#ffffff"
  hundido: "#efedea"
  borde: "#e3e0db"
  control: "#8a8592"
  pardo: "#5e5a66"
  tinta: "#1d1b2f"
typography:
  display:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(3.1rem, 7vw, 5.6rem)"
    fontWeight: 700
    lineHeight: 0.9
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(2.6rem, 5.4vw, 4.6rem)"
    fontWeight: 700
    lineHeight: 0.92
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(1.85rem, 3.4vw, 2.6rem)"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.01em"
  card-title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1.05
  body:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 700
    lineHeight: 1.3
  button:
    fontFamily: "Barlow, Segoe UI, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.2
rounded:
  s: "0.6rem"
  m: "1rem"
  l: "1.4rem"
  pildora: "999px"
spacing:
  xs: "0.35rem"
  sm: "0.6rem"
  md: "1rem"
  lg: "1.4rem"
  xl: "2.25rem"
  tactil: "48px"
components:
  button-primary:
    backgroundColor: "{colors.arcilla}"
    textColor: "{colors.marfil}"
    typography: "{typography.button}"
    rounded: "{rounded.pildora}"
    padding: "0.75rem 1.4rem"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.arcilla-oscura}"
    textColor: "{colors.marfil}"
  button-secondary:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.button}"
    rounded: "{rounded.pildora}"
    padding: "0.75rem 1.4rem"
    height: "48px"
  button-secondary-hover:
    backgroundColor: "{colors.hundido}"
  button-panel:
    backgroundColor: "{colors.arcilla}"
    textColor: "{colors.marfil}"
    typography: "{typography.button}"
    rounded: "0.8rem"
    padding: "0.65rem 1.1rem"
    height: "48px"
  input:
    backgroundColor: "#ffffff"
    textColor: "{colors.tinta}"
    rounded: "{rounded.s}"
    padding: "0.55rem 0.8rem"
    height: "48px"
  search:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.pildora}"
    padding: "0 1.1rem"
    height: "52px"
  chip-filter:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.button}"
    rounded: "{rounded.pildora}"
    padding: "0.4rem 1.1rem 0.4rem 0.5rem"
    height: "48px"
  chip-filter-selected:
    backgroundColor: "{colors.arcilla}"
    textColor: "{colors.marfil}"
  chip-dato:
    backgroundColor: "{colors.hundido}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.pildora}"
    padding: "0 0.6rem"
    height: "1.75rem"
  sello-abierto:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.hoja}"
    typography: "{typography.label}"
    rounded: "{rounded.pildora}"
    padding: "0 0.7rem"
  sello-cerrado:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.arcilla}"
  estado-en-curso:
    backgroundColor: "{colors.ocre-tenue}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.pildora}"
  estado-recibido:
    backgroundColor: "{colors.ocre}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.pildora}"
  estado-listo:
    backgroundColor: "{colors.hoja-tenue}"
    textColor: "{colors.hoja}"
    rounded: "{rounded.pildora}"
  estado-fallo:
    backgroundColor: "{colors.arcilla-tenue}"
    textColor: "{colors.arcilla-oscura}"
    rounded: "{rounded.pildora}"
  card:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.l}"
    padding: "0.95rem 1.1rem 1.1rem"
  banda-panel:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.marfil}"
    rounded: "{rounded.l}"
    padding: "clamp(1.1rem, 3vw, 2rem)"
  nav-panel-activa:
    backgroundColor: "{colors.arcilla}"
    textColor: "{colors.marfil}"
    rounded: "{rounded.pildora}"
    height: "48px"
  barra-carrito:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.marfil}"
    rounded: "{rounded.pildora}"
    height: "56px"
  aviso:
    backgroundColor: "{colors.ocre-tenue}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.m}"
    padding: "0.9rem 1rem"
---

# Design System: AYP Huamanga

## Overview

**Creative North Star: "El retablo de la plaza"**

AYP Huamanga es una app de pedidos al nivel de las grandes, pero se reconoce como de Huamanga. La comida del comercio manda en fotos grandes y la plataforma la enmarca como un retablo ayacuchano: un campo de arcilla, un arco ocre, una flor de ocho pétalos. Los colores son los engobes de la cerámica de Quinua (marfil, tinta, arcilla, ocre, hoja y pardo) y los titulares tienen la voz condensada de los letreros pintados del mercado.

La densidad es de app de compra en el celular: una columna a 360–412 px, tarjetas cálidas fáciles de recorrer con el pulgar, controles de 48 px y una barra fija del carrito al pie. De Uber Eats, PedidosYa y Rappi se toman solo patrones de uso (búsqueda destacada, chips de categoría, tarjeta con foto y sello de estado, barra del carrito, pasos de seguimiento), nunca su marca. Los paneles de gestión, aliado y administración usan el mismo sistema con prioridad de lectura durante el turno: banda tinta, tarjetas claras, estados con color y palabra.

El fundador rechazó la interfaz anterior por genérica: tarjetas grises con un acento suelto. Este sistema existe para que eso no vuelva. Cada web de comercio conserva su propio diseño; el sistema de la plataforma la enmarca, no la reemplaza.

**Key Characteristics:**
- Fondo de cal, tarjetas blancas con sombra suave y esquinas de 16 px (v2).
- Grana para el banner, la acción y la barra del carrito; cabecera blanca; naranja escaso; verde solo para abierto y listo. Categorías en círculos con el nombre debajo (v2).
- Barlow Condensed 700 en los h1 y la marca; Barlow 400–700 en secciones, tarjetas e interfaz. Fuentes locales con licencia OFL.
- Todo control táctil en píldora y de 48 px como mínimo.
- La flor del retablo de ocho pétalos es el marcador de estado.

## Colors

**Paleta v2 (7 de diciembre de 2026).** El fundador encontró terrosa la v1 (engobes de Quinua) y pidió colores vivos de Ayacucho, como en la referencia que envió ([guía visual](sdd/diseno/guia-visual-ayacucho.md)). Para no tocar cada componente, las variables conservan los nombres de la v1: `arcilla` es ahora la grana, `ocre` el naranja, `marfil` la cal y `tinta` la noche.

### Primary
- **Grana de cochinilla** (arcilla, #d6084c): banner de la vitrina, acción principal, barra del carrito, categoría elegida, pestaña activa del panel, enlaces e iconos de lugar y carrito. Blanco sobre grana da 5,25:1; grana sobre cal, 4,83:1.
- **Grana oscura** (arcilla-oscura, #a8063c): pulsado, fondo del arte del retablo, botón «Ver carrito» dentro de la barra, texto sobre grana tenue (6,33:1).
- **Grana tenue** (arcilla-tenue, #fce4ec): botón «Agregar», fondos de selección, sello «Cerrado ahora», errores.

### Secondary
- **Naranja de retablo** (ocre, #f28c1b): centro de la flor, aro del retablo, línea de avance del pedido y alertas del panel. Nunca es texto sobre blanco ni sobre cal (2,46:1); sobre noche da 6,83:1.
- **Crema** (ocre-tenue, #feebd3): avisos, pasos alcanzados y el «hoy?» del titular sobre grana (4,51:1).

### Tertiary
- **Verde de retablo** (hoja, #26704f): «Abierto», «Listo», pago confirmado, paso final y anillo de foco. Sobre su tenue da 5,17:1; sobre cal, 5,49:1.
- **Verde tenue** (hoja-tenue, #e3f2ea): fondo de los estados de éxito.

### Neutral
- **Cal** (marfil, #f7f5f2): fondo de la página; texto sobre grana y noche.
- **Blanco** (papel, #ffffff): tarjetas, cabecera de la vitrina, búsqueda, círculos de categoría y diálogos.
- **Hundido** (#efedea): esqueletos, chips de dato y control de cantidad.
- **Borde** (#e3e0db): divisores decorativos.
- **Contorno de control** (#8a8592): borde de campos y secundarios, 3,59:1 sobre blanco.
- **Gris pizarra** (pardo, #5e5a66): texto secundario, 6,16:1 sobre cal.
- **Noche** (tinta, #1d1b2f): texto, precios, pie de página y bandas de los paneles. 15,44:1 sobre cal.

### Named Rules
**The Grana Manda Rule.** La grana es el único color fuerte de las superficies del comprador: el banner, la acción y el carrito. Las tarjetas quedan blancas y la foto aporta el resto del color.

**The Naranja Escaso Rule.** El naranja solo marca la flor, el aro del retablo y el avance. Nunca es fondo de una superficie grande ni texto sobre claro.

**The Verde Es Listo Rule.** El verde significa abierto, listo, confirmado o foco. Un pedido que avanza va en naranja; uno que falló, en grana.

**The Color Con Palabra Rule.** Ningún estado se comunica solo con color: cada sello, chip o paso lleva su palabra, y en los estados del pedido también la flor o una cruz dibujada.

## Typography

**Display Font:** Barlow Condensed 600 y 700 (respaldo Arial Narrow)
**Body Font:** Barlow 400, 500, 600 y 700 (respaldo Segoe UI, system-ui)

**Character:** La condensada pesada es el letrero pintado del mercado: alta, apretada, con interlineado bajo. Barlow, de la misma familia, da a la interfaz una lectura clara y algo técnica. Ambas se sirven desde `public/fuentes` y se empaquetan en la app, bajo SIL OFL 1.1.

### Hierarchy
- **Display** (700, clamp(3.1rem, 7vw, 5.6rem), 0.9): solo el titular de la portada de la vitrina, «¿Qué se come hoy?». A 360 px baja a clamp(2.5rem, 12vw, 3.2rem).
- **Headline** (700, clamp(2.6rem, 5.4vw, 4.6rem), 0.92): nombre del comercio en su página, «Tu pedido» en el seguimiento; en los paneles, clamp(2.3rem, 5.5vw, 3.9rem) a 0.95.
- **Title** (Barlow 700, clamp(1.5rem, 2.8vw, 2.1rem), 1.1, -0.02em): títulos de sección como «Restaurantes», el carrito y la referencia del pedido. En la v2 dejó la condensada.
- **Card title** (Barlow 700, 1.25rem, 1.15): nombre del restaurante en su tarjeta (v2). Las cifras de reportes usan la misma condensada (1.7rem) con números tabulares.
- **Body** (400, 1rem, 1.5): texto corrido y descripciones; la entradilla de portada va en 500 a 1.1rem.
- **Label** (700, 0.82–0.85rem): categoría y sede, chips de medios de pago, sellos de estado, nombres de los pasos.
- **Button** (700, 1rem, 1.2): botones, chips de filtro, navegación.

### Named Rules
**The Letrero Rule.** Desde la v2 la condensada es solo para h1, la marca y cifras grandes. Botones, campos, precios y texto corrido van en Barlow.

**The Crema Grande Rule.** La palabra destacada del titular va en crema sobre grana (4,51:1) y siempre en negrita grande.

**The Cifra Tabular Rule.** Precios, totales, cantidades y referencias de pedido usan cifras tabulares; los importes se escriben `S/ 40.00`.

## Layout

Columna de lectura limitada a 76rem en las superficies del comprador (72rem en paneles, 54rem en liquidaciones), con márgenes laterales de 1.25rem que bajan a 0.75rem por debajo de 50rem. La vitrina usa una rejilla de tarjetas `auto-fill` de mínimo 20rem con separación 1.4rem × 1.2rem; los pedidos del panel, `auto-fit` de mínimo 22rem con 1rem.

La portada de la vitrina es una tarjeta de dos columnas (1.05fr texto, 0.95fr arte) que se apila en una sola por debajo de 50rem; la compra pasa de dos columnas (carta 1.6fr, carrito fijo de 19rem mínimo) a una. Por debajo de 38rem la cabecera se envuelve, la portada se compacta y las tarjetas de plato se reducen. En el celular el carrito se vuelve una barra fija al pie, a 0.75rem de los bordes y respetando el área segura.

Ritmo de espaciado observado: 0.35rem dentro de grupos pequeños, 0.6rem entre controles, 1rem dentro de tarjetas, 1.4rem entre tarjetas y 2.25rem antes de una sección. Los chips de categoría se desplazan en horizontal sin barra visible; la navegación del panel también.

**The Pulgar Rule.** Todo control táctil principal mide 48 px de lado como mínimo; la barra del carrito, 56 px. A 360 y 412 px, con el texto al 200 %, nada desborda en horizontal.

## Elevation & Depth

Sistema híbrido: profundidad tonal (marfil al fondo, papel encima, marfil o hundido dentro de la tarjeta) más dos sombras cálidas teñidas de tinta, difusas y nunca desplazadas en duro. Las tarjetas suben de la primera a la segunda sombra al pasar el puntero; la acción arcilla lleva un halo propio del mismo color.

### Shadow Vocabulary
- **Reposo** (`box-shadow: 0 1px 2px rgb(48 36 32 / .07), 0 2px 6px -2px rgb(48 36 32 / .08)`): tarjetas, chips, búsqueda, sellos sobre foto.
- **Alzada** (`box-shadow: 0 2px 4px rgb(48 36 32 / .06), 0 12px 28px -14px rgb(48 36 32 / .32)`): portada, carrito, resumen del pedido, banda del panel y hover de tarjetas.
- **Halo de acción** (`box-shadow: 0 6px 16px -8px rgb(156 55 41 / .7)`): botón principal arcilla; desaparece al pulsar.
- **Flotante** (`box-shadow: 0 14px 30px -12px rgb(48 36 32 / .7)`): barra fija del carrito y alerta fija del panel.

### Named Rules
**The Sombra Cálida Rule.** Toda sombra está teñida de tinta o arcilla, es suave y cae hacia abajo. Nada de sombras grises neutras ni desplazamientos duros.

## Shapes

Formas redondeadas y llenas, como la cerámica. Tres radios de superficie: 0.6rem para campos, 1rem para bloques internos y avisos, 1.4rem para tarjetas, portada y banda del panel (la app usa 22). Todo lo que se toca o etiqueta (botones, chips, sellos, búsqueda, pestañas, barra del carrito) es una píldora; los botones del panel son la excepción, con 0.8rem. Los divisores dentro de tarjetas son líneas discontinuas de 1 px en borde.

La única silueta propia es el arco del retablo: medio punto con `border-radius: 50% 50% 0 0 / 34% 34% 0 0` y un filo ocre de 3 px, que enmarca la foto del comercio en la portada de la vitrina.

## Components

### Buttons
Táctiles y seguros: píldoras llenas que se levantan un poco al pasar el puntero.
- **Shape:** píldora (999px), alto mínimo de 48px.
- **Primary:** arcilla con texto marfil, 700, relleno 0.75rem × 1.4rem, halo de acción; con flecha cuando lleva a otra página.
- **Hover / Focus:** arcilla-oscura y subida de 1 px, y la flecha se corre 3 px. Al pulsar, baja 1 px y pierde el halo. Foco: anillo hoja de 3 px a 3 px de distancia (ocre sobre bandas tinta).
- **Secondary:** papel con borde control de 1.5 px y texto tinta; hover hundido.
- **Sobre arcilla:** en la portada, el principal conserva su color y lleva un filo marfil interior de 2 px para separarse de la banda.
- **Enlace de acción:** texto arcilla 700 subrayado, 48 px de alto, sin fondo.
- **Panel:** mismos colores con radio 0.8rem; sobre la banda tinta, los secundarios son translúcidos con borde marfil y el principal pasa a ocre con texto tinta.
- **Agregar:** píldora arcilla compacta con «+»; agotado, en hundido con texto pardo.

### Chips
- **Filtro de categoría:** píldora papel de 48 px con borde, icono de categoría en un círculo hundido y texto tinta 700. Seleccionado (`aria-pressed`): arcilla con texto marfil.
- **Dato:** píldora hundida baja (1.75rem) para medios de pago (Efectivo, Yape, Plin). Variante abierta en hoja sobre hoja-tenue y cerrada en arcilla-oscura sobre arcilla-tenue. «Web del comercio» o «Vitrina común» va como primer chip, en contorno.
- **Filtro del panel:** píldora papel con borde; seleccionado en tinta con texto marfil.

### Cards / Containers
- **Corner Style:** 1.4rem en tarjetas de restaurante, carrito, pedido y paneles; 1rem en tarjetas de plato.
- **Background:** papel sobre marfil; bloques internos en marfil.
- **Shadow Strategy:** sombra de reposo; alzada en hover y en el carrito.
- **Border:** ninguno; los divisores internos son discontinuos.
- **Internal Padding:** 0.95–1.4rem.
- **Tarjeta de restaurante:** foto 16:10 arriba (la app fija el alto en 176), sello «Abierto» o «Cerrado ahora» sobre la foto, nombre en condensada, categoría y sede, dirección con marcador, medios de pago en chips y un botón circular de flecha que se llena de arcilla en hover.

### Inputs / Fields
- **Style:** fondo blanco, borde control de 1.5 px, radio 0.6rem, 48 px de alto, cursor y casillas arcilla.
- **Focus:** borde arcilla con halo de 4 px `rgb(156 55 41 / .12)`; con teclado, además el anillo hoja.
- **Búsqueda:** píldora papel de 52 px con lupa pardo y sombra de reposo; dentro de la portada ocupa todo el ancho en el celular.
- **Opción elegida:** la fila de radio elegida pasa a arcilla-tenue con filo arcilla interior de 2 px.

### Navigation
- **Cabecera de la vitrina:** banda tinta con la flor y «Huamanga» en ocre (700) y enlaces marfil en píldora de hover translúcido.
- **Cabecera de compra:** marfil con línea inferior en borde; marca en tinta con la flor y «Huamanga» en arcilla.
- **Panel:** pestañas en una píldora papel; la activa en arcilla con texto marfil y se desplaza en horizontal en el celular.
- **Pie:** tinta con marca condensada marfil y enlaces legales claros; el Libro de Reclamaciones, en negrita y con icono.
- **Barra del carrito (móvil):** píldora tinta fija al pie con la cuenta en un círculo ocre y «Ver carrito» en una píldora arcilla.

### Flor del retablo (componente firma)
Flor de ocho pétalos dibujada en SVG con un centro ocre: es el marcador de la plataforma.
- **Marca:** junto a «AYP Huamanga», en arcilla sobre marfil y ocre sobre tinta.
- **Seguimiento:** cada paso es una flor en un círculo de 2.5rem. Pendiente, en borde; alcanzado, arcilla sobre ocre-tenue con filo ocre; actual, ocre sobre arcilla con un halo arcilla-tenue y un solo florecimiento (escala y giro, 1 s); el paso final actual va en hoja. Una línea ocre crece entre los pasos.
- **Estado en gestión:** flor de 16 px dentro del chip de estado que abre 2, 4, 6 u 8 pétalos según el avance; una cruz dibujada para rechazado o cancelado.
- **Estados vacíos:** flor arcilla (comprador) u ocre (panel) sobre un mensaje y una acción para salir.
- **Portada:** dos flores marfil giradas en las esquinas del arte del retablo.

### Portada de la vitrina
Tarjeta arcilla de radio 1.4rem: chip translúcido «Huamanga, Ayacucho» con marcador, titular display marfil con «hoy?» en ocre, entradilla marfil, búsqueda y «Explorar restaurantes». A la derecha (o debajo en el celular), el arco del retablo sobre arcilla-oscura con la foto del comercio, que se abre desde el centro al cargar. En la app Android la portada va en tinta, porque la barra superior ya es arcilla.

### App Android (Material 3)
`movil/lib/tema.dart` lleva los mismos tokens: primary arcilla, secondary ocre, tertiary hoja, surface marfil, outline control. Barra superior arcilla con la flor ocre, botones en píldora de 48 px, tarjetas papel de radio 22, campos blancos de radio 12 con borde control y foco arcilla, y mensajes emergentes en tinta.

## Do's and Don'ts

### Do:
- **Do** usar los tokens de `src/app/base.css` (o `movil/lib/tema.dart`) y no escribir valores hexadecimales nuevos en los componentes.
- **Do** dejar que la foto del plato o del comercio sea lo más grande de cada tarjeta y de cada página de comercio.
- **Do** acompañar cada estado de su palabra: «Abierto», «Cerrado ahora», «Listo para recoger», «recibido».
- **Do** dar a todo control táctil 48 px de lado y foco visible con el anillo hoja de 3 px (ocre sobre tinta).
- **Do** medir cada par de color nuevo: 4,5:1 para texto, 3:1 para iconos y bordes de control.
- **Do** usar la flor del retablo para marcar estado, avance, vacío o marca, y el arco con dos flores solo en la portada de la vitrina.
- **Do** respetar `prefers-reduced-motion`: las entradas, el florecimiento y la apertura del retablo se reducen a 1 ms.
- **Do** dejar que cada web de comercio use su propio diseño, manteniendo reconocibles el punto de recojo, el total y la acción de confirmar.

### Don't:
- **Don't** volver a la pantalla genérica: tarjetas grises con un único acento suelto.
- **Don't** usar ocre como campo de portada o fondo grande, ni como texto sobre marfil o papel.
- **Don't** usar hoja para estados que solo avanzan; hoja es abierto, listo, confirmado o foco.
- **Don't** marcar estados con signos Unicode (○ ◉ ◐ ✓ ×) ni con color solo.
- **Don't** dejar la flor suelta junto a títulos o listas como adorno.
- **Don't** poner rótulos decorativos encima de los titulares; un rótulo solo nombra un dato, como «Referencia del pedido».
- **Don't** cargar fuentes, mapas o imágenes desde servidores externos; las fuentes son Barlow y Barlow Condensed locales.
- **Don't** usar sombras grises neutras o desplazadas en duro.
- **Don't** tomar la marca, colores o ilustraciones de Uber Eats, PedidosYa o Rappi; solo sus patrones de uso.
- **Don't** imponer la paleta de la plataforma a las webs propias de los comercios (brasas, pizzas).
