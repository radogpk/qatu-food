# 023 · Varias ciudades

La [ruta hasta operación](../../sdd/ruta-hasta-operacion.md) contempla abrir otro corredor después de Huamanga. Hasta ahora la plataforma suponía una sola ciudad. Con esta entrega, cada sede pertenece a una ciudad, el administrador da de alta y activa ciudades, y el comprador elige su ciudad en la vitrina web y en la app. Huamanga queda como ciudad inicial y nada cambia mientras sea la única activa. [Plan](plan.md) · [Aceptación](aceptacion.md) · [Tareas](tasks.md)

- FR-01 — Catálogo de ciudades con identificador (`a-z`, de 3 a 30 caracteres), nombre, región y estado activo. Huamanga (Ayacucho) existe y está activa. Las sedes actuales pasan a Huamanga.
- FR-02 — El administrador crea una ciudad (`CIUDAD_DUPLICADA` si el identificador ya existe), la activa o la desactiva, y elige la ciudad al dar de alta un comercio o una sede (`CIUDAD_INVALIDA` si no existe). Una ciudad inactiva no se ofrece al comprador, aunque tenga sedes publicadas. Todo queda en la auditoría.
- FR-03 — La vitrina web muestra solo las sedes de la ciudad elegida. Con una sola ciudad activa, no aparece ningún selector. Con dos o más, aparece «Ciudad» y la elección queda en la dirección (`?ciudad=`). Una ciudad desconocida o inactiva vuelve a la ciudad inicial. La portada y el listado nombran la ciudad.
- FR-04 — `GET /api/v1/ciudades` lista las ciudades activas con su número de sedes publicadas, y `GET /api/v1/comercios?ciudad=` filtra por ciudad. La app ofrece el mismo selector cuando hay más de una ciudad.
- FR-05 — Las webs propias, el carrito, el seguimiento y el reparto no cambian: un pedido se hace a una sede, que ya tiene su ciudad.

Fuera de alcance: zonas horarias distintas de Lima, tarifas o planes por ciudad, dominios por ciudad y traducción.
