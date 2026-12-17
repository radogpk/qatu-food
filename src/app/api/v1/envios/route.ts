import type { NextRequest } from "next/server";
import { respond } from "../../../../compra-servidor/http";
import { PurchaseError } from "../../../../compra-servidor/validacion";
import { condicionesEnvio, solicitarEnvio } from "../../../../envios/envios";
import { getPool } from "../../../../lib/db";
import { excedeLimite } from "../../../../lib/limite";

export const dynamic = "force-dynamic";

// 027 · Envíos punto a punto: condiciones públicas (tarifas provisionales, tamaños, prohibidos) y solicitud.
export async function GET() {
  return respond(() => condicionesEnvio(getPool()));
}
export async function POST(request: NextRequest) {
  return respond(async () => {
    if (await excedeLimite(request, "envios-solicitud", 20, 60_000)) throw new PurchaseError(429, "LIMITE", "Demasiadas solicitudes. Espera un minuto.");
    const datos = await request.json().catch(() => null);
    return solicitarEnvio(getPool(), datos);
  });
}
