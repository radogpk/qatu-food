import type { NextRequest } from "next/server";
import { respond } from "../../../../../compra-servidor/http";
import { PurchaseError } from "../../../../../compra-servidor/validacion";
import { excedeLimite } from "../../../../../lib/limite";
import { buscarLugares } from "../../../../../mapa/rutas";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return respond(async () => {
    if (await excedeLimite(request, "mapa-buscar", 120, 60_000)) {
      throw new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiadas búsquedas de dirección. Espera un minuto.");
    }
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").slice(0, 80);
    const limite = Math.min(25, Math.max(1, Number(url.searchParams.get("limite") ?? 10) || 10));
    return { lugares: buscarLugares(q, limite) };
  });
}
