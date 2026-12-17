import type { NextRequest } from "next/server";
import { respond } from "../../../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../../../compra-servidor/validacion";
import { getPool } from "../../../../../../../lib/db";
import { excedeLimite } from "../../../../../../../lib/limite";
import { reportarIncidencia } from "../../../../../../../soporte/soporte";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ token: string }> };

export async function POST(request: NextRequest, { params }: Contexto) {
  if (await excedeLimite(request, "envios-soporte", 6, 10 * 60_000)) {
    return respond(() => Promise.reject(new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiados reportes en poco tiempo. Espera unos minutos.")));
  }
  const { token } = await params;
  const datos = object(await request.json().catch(() => null));
  return respond(() => reportarIncidencia(getPool(), {
    tipo: "envio",
    token,
    motivo: String(datos.motivo ?? ""),
    descripcion: datos.descripcion,
    formaDevolucion: datos.formaDevolucion as "saldo_qatu" | "devolucion_yape" | "devolucion_plin" | undefined,
    fotos: Array.isArray(datos.fotos) ? datos.fotos.map(String) : undefined,
  }));
}
