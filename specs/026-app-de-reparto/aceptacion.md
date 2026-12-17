# Aceptación de la experiencia de app de reparto

## AC-01 · Portada con verticales, cocinas y promociones

FR-01, FR-02, FR-05. Con la semilla de demostración, la portada cuenta al menos 13 restaurantes, 2 licorerías, 2 farmacias y 2 mercados, cierra con Envíos «próximamente», trae el aviso de la Ley 28681 en Licorería, solo cocinas con locales y promociones con código. Cada local trae valoración entre 1 y 5, reseñas, logo y costo de envío.

## AC-02 · Búsqueda agrupada

FR-02. «POLLO» devuelve locales de pollo a la brasa y platos solo de restaurantes o pastelerías; «cervéza» encuentra productos de licorería; «%» y «%%» no devuelven productos; la ruta HTTP responde 200 con la pizzería de la semilla.

## AC-03 · Demostración fuera de producción

FR-05. Con `NODE_ENV=production` y sin `AYP_DEMO`, la lista, la búsqueda y la ficha no muestran comercios de demostración; con `AYP_DEMO=1` vuelven. La comprobación previa a publicar bloquea `AYP_DEMO=1`.

## AC-04 · App

FR-03. `flutter analyze` sin problemas y `flutter test` con las pruebas anteriores más: portada con verticales, promoción y carrusel, filtro por Licorería con su aviso; búsqueda agrupada que recuerda la consulta y abre el local con su pasillo; «Volver a pedir» que repite lo disponible y avisa lo que falta. Con la compilación web de la app a 412 px se ven Inicio, los carruseles, un local, Buscar, Pedidos y Cuenta sin errores de consola ni peticiones fuera del equipo.

## AC-05 · Web

FR-04. En 412 px, el comprador elige una vertical (con aviso legal y estado vacío), una cocina, ordena y filtra, cambia modalidad y barrio (se recuerdan), busca «combo», ve el grupo Platos, prueba comodines sin resultados y abre el local, que muestra su servicio. axe sin incidencias en la portada y la vitrina a 360 y 412 px, y la suite completa pasa.

## AC-06 · CORS solo para la vista local

FR-06. Sin `AYP_CORS_LOCAL` no hay cabecera CORS. Con `AYP_CORS_LOCAL=1`, `http://localhost:5050` recibe su origen sin `Allow-Credentials` y la consulta previa responde 204 con `GET, POST`; `https://localhost:5050`, `http://localhost` sin puerto, un dominio ajeno, `http://localhost:5050.evil.invalid` y `null` no reciben cabecera. La comprobación previa a publicar bloquea `AYP_CORS_LOCAL=1`.

## AC-07 · Nombre visible desde un único archivo

FR-07. `node scripts/aplicar-marca.mjs --comprobar` confirma que la app, la etiqueta de Android, iOS, el título, la pantalla de arranque y los manifiestos usan el nombre de `marca.json`; `src/marca.ts` devuelve el mismo nombre y ningún texto visible de `src/` conserva el nombre anterior. En el navegador, la cabecera de la vitrina se llama «Qatu Food, inicio» y el título lo incluye. Las pruebas que leían «AYP» en la interfaz leen el nombre de `marca.json`.
