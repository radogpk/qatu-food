import { createHash } from "node:crypto";
import { trackOrder } from "../../../../../compra-servidor/compras";
import { respond } from "../../../../../compra-servidor/http";
import { getPool } from "../../../../../lib/db";
import { pagoPublico } from "../../../../../pagos/confirmacion";
import { enVivoPublico } from "../../../../../despacho/posicion";
import { resenaDelPedido } from "../../../../../resenas/resenas";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return respond(async () => {
    const pedido = await trackOrder(getPool(), token);
    // 014: estado del pago con Yape o Plin y billetera del comercio, si corresponde.
    const hash = createHash("sha256").update(token).digest("hex");
    const pago = await pagoPublico(getPool(), hash);
    // 017: último punto del repartidor mientras el pedido está en camino.
    const enVivo = pedido.modo === "delivery" ? await enVivoPublico(getPool(), hash) : null;
    // 018: reseña existente o posibilidad de calificar el pedido cerrado.
    const resena = await resenaDelPedido(getPool(), hash);
    return { ...pedido, ...(pago ? { pago } : {}), ...(enVivo ? { enVivo } : {}), ...(resena ?? {}) };
  });
}
