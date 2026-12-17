import type { NextRequest } from "next/server";
import { respond } from "../../../../../compra-servidor/http";
import { PurchaseError } from "../../../../../compra-servidor/validacion";
import { cotizarEnvio } from "../../../../../envios/envios";
import { getPool } from "../../../../../lib/db";
import { excedeLimite } from "../../../../../lib/limite";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return respond(async () => {
    if (await excedeLimite(request, "envios-cotizacion", 120, 60_000)) throw new PurchaseError(429, "LIMITE", "Demasiadas cotizaciones. Espera un minuto.");
    return cotizarEnvio(getPool(), await request.json().catch(() => null));
  });
}
