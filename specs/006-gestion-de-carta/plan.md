# Plan técnico de la carta

La entidad de producto mantiene su identificador y sus relaciones con sede y pedidos. La gestión emplea la sesión actual, el control de versiones del producto y una clave de intento para las altas. El servidor valida que cada imagen seleccionada pertenece al catálogo autorizado. El archivo retira el plato de las lecturas y revisiones públicas.

Las fotos subidas se decodifican, orientan y convierten en WebP antes de guardarse en PostgreSQL. La ruta solo devuelve píxeles normalizados. La huella permite repetir la carga dentro del mismo comercio y la copia de base conserva las imágenes. Las fotos locales de las cartas anteriores siguen disponibles.

Los casos se ejecutan en bases temporales y puertos de prueba del mismo equipo. Se repiten compra, gestión, Android por contrato HTTP, aislamiento entre dos comercios y restauración de datos. [Escenarios](aceptacion.md)
