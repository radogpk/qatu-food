# Aceptación de la administración de la plataforma

## AC-01 · Acceso exclusivo y separado

FR-01. Sin sesión, `GET /api/v1/admin/comercios` responde `401`, igual que una clave incorrecta. La cookie de `dueno.a` no abre la administración y la de `admin.ayp` no abre el panel del comercio. El listado no expone hashes. `crearAdministrador` rechaza una clave débil y acepta una válida.

## AC-02 · Alta web atómica y primer ingreso

FR-02 y FR-03. Un identificador con espacios, un plan inexistente o un rol desconocido responden `400`. Un usuario repetido responde `409` y no deja comercio a medias. El alta válida crea un borrador con dominio `<identificador>.test`, tasa del plan y clave temporal `XXXX-XXXX-XXXX-XXXX`, y no aparece en la vitrina. Con la clave temporal, el dueño obtiene `403 CAMBIO_CLAVE_REQUERIDO` hasta cambiarla; una clave débil o una actual incorrecta responden `400`. Después carga su carta. En el navegador, el alta y el cambio de clave se hacen sin escribir JSON.

## AC-03 · Publicación, plan, sedes y personal

FR-04. Publicar sin platos responde `409 NO_LISTO_PARA_PUBLICAR`; con carta y dueño activo, el comercio aparece en la vitrina y en `/tienda/<identificador>`. El cambio de plan actualiza la tasa (Profesional 2% → Negocio 4%). Las sedes nuevas reciben el identificador `<comercio>-<n>` y el personal nuevo, su clave temporal. Despublicar sin motivo responde `400`; con motivo, retira el comercio de la vitrina.

## AC-04 · Accesos y auditoría

FR-05 y FR-06. Restablecer cierra la sesión abierta (`401`), invalida la clave anterior y vuelve a exigir el cambio. Desactivar al único dueño de un comercio publicado responde `409 SIN_DUENO`. Desactivar a cocina cierra su sesión e impide su ingreso. La auditoría del comercio lista las diez acciones en orden con actor, valores antes y después y motivo, sin claves temporales ni hashes, y la base rechaza su modificación o borrado.
