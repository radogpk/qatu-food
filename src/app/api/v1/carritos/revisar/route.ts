import type { NextRequest } from "next/server";
import { object, PurchaseError, reviewCart } from "../../../../../compra-servidor/compras";
import { respond } from "../../../../../compra-servidor/http";
import { getPool } from "../../../../../lib/db";
import { obtenerOCrearDispositivo, ponerCookieDispositivo } from "../../../../../lib/dispositivo";
import { excedeLimite } from "../../../../../lib/limite";
import { compradorActual } from "../../../../../cuentas/comprador";

// Los intentos con cupón se limitan por dirección para que no se puedan adivinar códigos en serie.
export async function POST(request: NextRequest) {
  const disp = obtenerOCrearDispositivo(request);
  const res = await respond(async () => {
    let input: unknown;
    try { input = await request.json(); }
    catch { throw new PurchaseError(400, "DATOS_INVALIDOS", "Se requiere un cuerpo JSON válido."); }
    const body = object(input);
    if (body.cupon != null && body.cupon !== "" && await excedeLimite(request, "cupon-revision", 20, 60_000))
      throw new PurchaseError(429, "DEMASIADOS_INTENTOS", "Demasiados intentos con cupones. Espera un minuto.");
    const pool = getPool();
    const necesitaSesion = body.usarSaldo === true || (typeof body.codigoReferido === "string" && body.codigoReferido.trim().length > 0);
    const comprador = necesitaSesion ? await compradorActual(pool, request).catch(() => null) : null;
    return reviewCart(pool, { ...body, dispositivo: disp.id }, comprador?.telefono);
  });
  if (disp.esNuevo) ponerCookieDispositivo(res, request, disp.valorCookie);
  return res;
}
