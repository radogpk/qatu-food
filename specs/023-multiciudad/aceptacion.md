# Aceptación de varias ciudades

## AC-01 · Catálogo y alta

FR-01 y FR-02. Tras migrar, Huamanga está activa y las sedes A1 y B1 le pertenecen. El administrador crea «Huanta» (`huanta`, Ayacucho); repetir `huanta` da `CIUDAD_DUPLICADA` y `Huanta!` da `400`. Crear un comercio con la ciudad `cusco`, que no existe, da `CIUDAD_INVALIDA`. Al crear un comercio en Huanta, su sede queda en Huanta. Los tres cambios quedan en la auditoría.

## AC-02 · Vitrina por ciudad

FR-03 y FR-04. Con solo Huamanga activa, `GET /api/v1/ciudades` devuelve una ciudad y la vitrina no muestra el selector. Con Huanta activa y un comercio publicado allí, `/?ciudad=huanta` muestra solo ese comercio, y `/` muestra solo los de Huamanga. `/?ciudad=lima` muestra Huamanga. Al desactivar Huanta, su comercio desaparece de la vitrina y de `GET /api/v1/comercios?ciudad=huanta`, pero su web propia sigue respondiendo.

## AC-03 · Navegador y app

FR-03 a FR-05. A 390 px, el comprador elige Huanta en «Ciudad», ve el comercio de Huanta, agrega un plato y confirma. El seguimiento funciona igual. Sin errores de consola. En la app, `flutter test` cubre el selector con dos ciudades y su ausencia con una.
