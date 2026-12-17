import type { NextRequest } from "next/server";
import { respond } from "../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../compra-servidor/validacion";
import { getPool } from "../../../../lib/db";
import { excedeLimite } from "../../../../lib/limite";
import { ensayoPublicoActivo } from "../../../../piloto/ensayo-publico";
import { obtenerConfigPiloto, registrarListaEspera } from "../../../../piloto/zona";

export const dynamic = "force-dynamic";

export async function GET() {
  return respond(async () => {
    const cfg = await obtenerConfigPiloto(getPool());
    return { activo: cfg.activo, poligono: cfg.poligono, ensayoPublico: ensayoPublicoActivo() };
  });
}

export async function POST(request: NextRequest) {
  if (await excedeLimite(request, "piloto-espera", 20, 10 * 60_000)) {
    return Response.json({ error: "Demasiadas solicitudes. Intenta en unos minutos.", code: "LIMITE" }, { status: 429 });
  }
  const body = object(await request.json().catch(() => null));
  return respond(async () => {
    if (!body.contacto || !body.direccion) {
      throw new PurchaseError(400, "DATOS_INVALIDOS", "Contacto y dirección son obligatorios.");
    }
    return registrarListaEspera(getPool(), {
      contacto: String(body.contacto),
      direccion: String(body.direccion),
      lat: typeof body.lat === "number" ? body.lat : null,
      lng: typeof body.lng === "number" ? body.lng : null,
      nota: typeof body.nota === "string" ? body.nota : "",
    });
  });
}
