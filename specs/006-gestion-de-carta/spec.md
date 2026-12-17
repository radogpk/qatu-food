# 006 · Mantener la carta desde el local

El encargado necesita publicar un plato, cambiarlo o retirarlo durante el turno sin editar archivos del proyecto. La misma carta alimenta la web del negocio y la vitrina. El propietario controla los productos de su sede y la biblioteca de fotos de su comercio.

- FR-01 — Dueño y encargado pueden crear y editar un plato de su sede con nombre, precio en céntimos, disponibilidad y foto opcional. Reenviar el mismo intento de alta devuelve un solo producto.
- FR-02 — Se puede archivar un plato y volver a publicarlo con su identificador original. Una edición concurrente no debe sobrescribir silenciosamente una versión más reciente.
- FR-03 — Los cambios llegan a los dos canales de compra. Una revisión nueva usa la carta vigente y el histórico del pedido confirmado conserva sus datos pactados.
- FR-04 — La biblioteca admite fotos JPEG, PNG y WebP elegidas en el equipo, de hasta 5 MiB. Una carga repetida conserva una sola copia por comercio. La foto en borrador solo es accesible al personal que gestiona el comercio y la imagen publicada puede verla el comprador.
- FR-05 — Una compra móvil puede quitar un producto retirado y revisar el resto. Una confirmación pendiente por pérdida de respuesta conserva los datos exactos del intento original.
