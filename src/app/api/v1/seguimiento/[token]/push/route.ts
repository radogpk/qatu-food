import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";
import { ErrorGestion } from "../../../../../../gestion/sesion";
import { getPool } from "../../../../../../lib/db";
import { excedeLimite } from "../../../../../../lib/limite";
import { registrarDispositivo } from "../../../../../../proveedores/push";
import { suscribirPush } from "../../../../../../avisos/push-servidor";
import { PurchaseError } from "../../../../../../compra-servidor/validacion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cabeceras = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

// 024 · Registro de un dispositivo para recibir los avisos push (simulados) de este pedido.
export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const origen = request.headers.get("origin");
    if (origen && origen !== request.nextUrl.origin && origen !== request.nextUrl.protocol + "//" + request.headers.get("host"))
      throw new ErrorGestion(403, "Registra el dispositivo desde el seguimiento del pedido.");
    if (await excedeLimite(request, "push-dispositivo", 30, 10 * 60_000)) throw new ErrorGestion(429, "Demasiados registros. Espera unos minutos.");
    const { token } = await params;
    if (!/^[\w-]{20,128}$/.test(token)) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ErrorGestion(415, "Envía el registro como JSON.");
    const datos: unknown = await request.json().catch(() => null);
    const huella = createHash("sha256").update(token).digest("hex");
    // 030 · Suscripción Web Push o FCM del comprador para los cambios de estado de su pedido.
    if (datos && typeof datos === "object" && !Array.isArray(datos) && ("endpoint" in datos || "canal" in datos)) {
      if (Object.keys(datos).some(c => !["canal", "endpoint", "claves", "token", "plataforma"].includes(c))) throw new ErrorGestion(400, "Revisa los datos de la suscripción.");
      const { rows: [o] } = await getPool().query("SELECT id::text FROM orders WHERE tracking_hash=$1", [huella]);
      if (!o) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
      try { return Response.json(await suscribirPush(getPool(), { tipo: "pedido", id: o.id }, datos as Record<string, unknown>), { headers: cabeceras }); }
      catch (e) { if (e instanceof PurchaseError) throw new ErrorGestion(e.status, e.message, e.code); throw e; }
    }
    if (!datos || typeof datos !== "object" || Array.isArray(datos) || Object.keys(datos).some(c => !["dispositivo", "plataforma"].includes(c)))
      throw new ErrorGestion(400, "Revisa los datos del dispositivo.");
    return Response.json(await registrarDispositivo(getPool(), huella, datos as Record<string, unknown>), { headers: cabeceras });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    if (!conocido) console.error("Dispositivo no registrado", error instanceof Error ? error.name : "error");
    return Response.json(conocido ? { error: error.message, ...(error.codigo ? { code: error.codigo } : {}) } : { error: "No se pudo registrar el dispositivo." },
      { status: conocido ? error.status : 503, headers: cabeceras });
  }
}
