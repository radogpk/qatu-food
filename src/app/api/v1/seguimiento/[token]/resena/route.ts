import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";
import { ErrorGestion } from "../../../../../../gestion/sesion";
import { getPool } from "../../../../../../lib/db";
import { excedeLimite } from "../../../../../../lib/limite";
import { calificarPedido } from "../../../../../../resenas/resenas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cabeceras = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

// 018 · El comprador califica su pedido cerrado desde el enlace privado del seguimiento.
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const origen = request.headers.get("origin");
    if (origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "Califica tu pedido desde su página de seguimiento.");
    if (await excedeLimite(request, "resena-pedido", 20, 10 * 60_000)) throw new ErrorGestion(429, "Se enviaron muchas reseñas. Espera unos minutos.");
    const { token } = await params;
    if (!/^[\w-]{20,128}$/.test(token)) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ErrorGestion(415, "Envía la reseña como JSON.");
    const datos: unknown = await request.json().catch(() => null);
    if (!datos || typeof datos !== "object" || Array.isArray(datos) || Object.keys(datos).some(c => !["comida", "reparto", "comentario"].includes(c)))
      throw new ErrorGestion(400, "Revisa los datos de la reseña.");
    const huella = createHash("sha256").update(token).digest("hex");
    return Response.json(await calificarPedido(getPool(), huella, datos as Record<string, unknown>), { headers: cabeceras });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    if (!conocido) console.error("Reseña no registrada", error instanceof Error ? error.name : "error");
    return Response.json(conocido ? (error.codigo ? { error: error.message, code: error.codigo } : { error: error.message })
      : { error: "No se pudo guardar la reseña. Vuelve a intentarlo." }, { status: conocido ? error.status : 503, headers: cabeceras });
  }
}
