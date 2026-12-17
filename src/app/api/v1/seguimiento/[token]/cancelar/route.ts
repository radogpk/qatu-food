import type { NextRequest } from "next/server";
import { respond } from "../../../../../../compra-servidor/http";
import { PurchaseError } from "../../../../../../compra-servidor/validacion";
import { getPool } from "../../../../../../lib/db";
import { excedeLimite } from "../../../../../../lib/limite";
import { cancelarPedidoPorComprador } from "../../../../../../soporte/cancelaciones";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ token: string }> };

export async function POST(request: NextRequest, { params }: Contexto) {
  if (await excedeLimite(request, "seguimiento-cancelar", 10, 10 * 60_000)) {
    return respond(() => Promise.reject(new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiados intentos. Espera unos minutos.")));
  }
  const { token } = await params;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  return respond(() => cancelarPedidoPorComprador(getPool(), token, body?.motivo));
}
