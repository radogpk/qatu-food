import type { NextRequest } from "next/server";
import { ErrorGestion, personalActual } from "../../../../../gestion/sesion";
import { getPool } from "../../../../../lib/db";
import { catalogoEnsayo, cotizar, solicitar, turno, operar, ErrorEnsayo } from "../../../../../ensayo-delivery/laboratorio";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ ruta: string[] }> };
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });

async function payload(request: NextRequest): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new ErrorEnsayo(415, "Envía datos JSON.");
  }
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) throw new ErrorEnsayo(403, "Origen no permitido.");
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ErrorEnsayo(400,"Datos inválidos.");
  return input;
}
async function dispatch(request: NextRequest, context: Context) {
  try {
    const { ruta } = await context.params;
    const [resource, reference] = ruta;
    const pool = getPool();
    if (request.method === "GET" && ruta.length === 1) {
      if (resource === "catalogo") return json(await catalogoEnsayo(pool));
      if (resource === "turno") return json(await turno(pool,await personalActual(request)));
    }
    if (request.method === "POST") {
      if (resource === "cotizar" && ruta.length === 1) return json(await cotizar(pool,await payload(request)));
      if (resource === "solicitar" && ruta.length === 1) return json(await solicitar(pool,await payload(request)));
      if (resource === "turno" && ruta.length === 2) return json(await operar(pool,await personalActual(request),reference,await payload(request)));
    }
    return json({ error: "Ruta de ensayo inexistente." }, 404);
  } catch (error) {
    if (error instanceof ErrorEnsayo || error instanceof ErrorGestion) return json({ error: error.message }, error.status);
    console.error("No se pudo atender el ensayo de reparto.",error instanceof Error ? error.name : "");
    return json({ error: "No se pudo completar la operación de ensayo." }, 503);
  }
}
export const GET = dispatch;
export const POST = dispatch;
