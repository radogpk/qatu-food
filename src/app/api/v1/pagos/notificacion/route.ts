import type { NextRequest } from "next/server";
import { ErrorGestion } from "../../../../../gestion/sesion";
import { excedeLimite } from "../../../../../lib/limite";
import { procesarNotificacion } from "../../../../../proveedores/pasarela";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const cabeceras = { "Cache-Control": "no-store" };

// 024 · Aviso de la pasarela de pagos (simulada). El cuerpo crudo se verifica con HMAC-SHA256 en `x-ayp-firma`.
export async function POST(request: NextRequest) {
  try {
    if (await excedeLimite(request, "aviso-pasarela", 120, 60_000)) throw new ErrorGestion(429, "Demasiados avisos.");
    if (Number(request.headers.get("content-length")) > 4096) throw new ErrorGestion(413, "Aviso demasiado grande.");
    const cuerpo = await request.text();
    if (cuerpo.length > 4096) throw new ErrorGestion(413, "Aviso demasiado grande.");
    return Response.json(await procesarNotificacion(cuerpo, request.headers.get("x-ayp-firma")), { headers: cabeceras });
  } catch (error) {
    const conocido = error instanceof ErrorGestion;
    if (!conocido) console.error("Aviso de pasarela no procesado", error instanceof Error ? error.name : "error");
    return Response.json(conocido ? { error: error.message, ...(error.codigo ? { code: error.codigo } : {}) } : { error: "No se pudo procesar el aviso." },
      { status: conocido ? error.status : 503, headers: cabeceras });
  }
}
