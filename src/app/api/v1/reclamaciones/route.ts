import { NextResponse, type NextRequest } from "next/server";
import { ErrorGestion } from "../../../../gestion/sesion";
import { getPool } from "../../../../lib/db";
import { excedeLimite } from "../../../../lib/limite";
import { proveedores, registrarReclamacion } from "../../../../reclamaciones/libro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (valor: unknown, status = 200) => NextResponse.json(valor, { status, headers: { "Cache-Control": "private, no-store" } });

function fallo(error: unknown) {
  if (error instanceof ErrorGestion) return json(error.codigo ? { error: error.message, code: error.codigo } : { error: error.message }, error.status);
  console.error("Libro de Reclamaciones no disponible", error instanceof Error ? error.name : "error");
  return json({ error: "No se pudo registrar la hoja. Vuelve a intentarlo; tus datos siguen en el formulario." }, 503);
}

export async function GET() {
  try { return json(await proveedores(getPool())); } catch (error) { return fallo(error); }
}

export async function POST(request: NextRequest) {
  try {
    if (await excedeLimite(request, "reclamaciones", 10, 10 * 60_000)) throw new ErrorGestion(429, "Se registraron muchas hojas desde esta conexión. Espera unos minutos.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ErrorGestion(415, "Envía los datos como JSON.");
    const datos: unknown = await request.json().catch(() => null);
    if (!datos || typeof datos !== "object" || Array.isArray(datos)) throw new ErrorGestion(400, "Revisa los datos enviados.");
    return json(await registrarReclamacion(getPool(), datos as Record<string, unknown>));
  } catch (error) { return fallo(error); }
}
