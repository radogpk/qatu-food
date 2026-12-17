# Plan técnico de las reseñas de pedidos

La migración `db/migrations/022-resenas.sql` crea `order_reviews` (una por pedido, con comercio, sede, aliado si hubo reparto, estrellas, comentario, respuesta y ocultamiento) y amplía la auditoría de `/admin` a la entidad `resena`.

- `src/resenas/resenas.ts`: `calificarPedido` (por huella del seguimiento), `resenasComercio` y `responderResena` (personal), `resenasPublicas` (por slug), `moderarResena` y `resenasAdmin` (administración, con auditoría y promedio por aliado). Constantes de plazo y mínimo público en el mismo archivo.
- API: `POST /api/v1/seguimiento/<token>/resena`, `GET /api/v1/gestion/resenas`, `POST /api/v1/gestion/resenas/<referencia>/respuesta`, `GET /api/v1/comercios/<slug>/resenas`, `GET /api/v1/admin/resenas` y `POST /api/v1/admin/resenas/<id>/moderacion`. El seguimiento informa `resena` (si ya existe) y `puedeResenar`.
- Interfaz: formulario en `src/compra/resena.tsx` dentro del seguimiento, sección «Reseñas» en el panel de gestión, opiniones en la web del comercio y la vitrina (`src/compra/opiniones.tsx`) y lista con moderación en `/admin`.

[Especificación](spec.md) · [Escenarios](aceptacion.md)
