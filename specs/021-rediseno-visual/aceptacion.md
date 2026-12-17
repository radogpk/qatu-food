# Aceptación del rediseño visual

## AC-01 · Tokens y fuentes locales

FR-01. `base.css` declara los tokens y las `@font-face` apuntan a `public/fuentes`; la licencia OFL acompaña a los archivos. Ninguna petición de la suite sale del equipo.

## AC-02 · Comprador

FR-02. Las 16 capturas web «después» (vitrina, webs propias, carta, opciones, carrito, seguimiento, gestión, aliado, cuenta y administración) muestran la nueva identidad junto a su «antes» en `.ayp-local/rediseno/comparacion.html`. Las pruebas e2e de compra, seguimiento y cuenta pasan sin cambiar nombres accesibles.

## AC-03 · Paneles

FR-03. Gestión, liquidaciones, aliado y administración usan los tokens; las pruebas e2e de esos paneles pasan.

## AC-04 · App

FR-04. `flutter analyze` sin hallazgos y `flutter test` en verde; capturas «después» de la app en el emulador (inicio, carta, carta con carrito, carrito, seguimiento).

## AC-05 · Accesibilidad

FR-05. axe (contraste, nombres, etiquetas, imágenes, atributos ARIA) sin infracciones en las nueve rutas de la prueba de accesibilidad a 360 px; el escenario de texto al 200 % de la entrega 001 sigue en verde.
