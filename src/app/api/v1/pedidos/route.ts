import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { confirmOrder, object, PurchaseError } from "../../../../compra-servidor/compras";
import { respond } from "../../../../compra-servidor/http";
import { asociarPedido, compradorActual } from "../../../../cuentas/comprador";
import { getPool } from "../../../../lib/db";
import { obtenerOCrearDispositivo, ponerCookieDispositivo } from "../../../../lib/dispositivo";
import { clienteIp, registrarFalloUsuario, verificarBloqueoFallosUsuario } from "../../../../lib/limite";
import { codigoInvitacionVigente, ensayoPublicoActivo } from "../../../../piloto/ensayo-publico";

function codigoInvitacionCoincide(recibido: string, esperado: string): boolean {
  const h1 = createHash("sha256").update(recibido.trim().toUpperCase(), "utf8").digest();
  const h2 = createHash("sha256").update(esperado.trim().toUpperCase(), "utf8").digest();
  return timingSafeEqual(h1, h2);
}

// 015: si hay sesión de comprador, el pedido queda en su historial; comprar como invitado sigue igual.
export async function POST(request: NextRequest) {
  const disp = obtenerOCrearDispositivo(request);
  const res = await respond(async () => {
    let entrada: unknown;
    try { entrada = await request.json(); }
    catch { throw new PurchaseError(400, "DATOS_INVALIDOS", "Se requiere un cuerpo JSON válido."); }
    const pool = getPool();
    const cuerpo = object(entrada);
    if (ensayoPublicoActivo()) {
      const ip = clienteIp(request);
      const bloqueoIp = ip ? await verificarBloqueoFallosUsuario("codigo-invitacion", `ip:${ip}`, 10) : false;
      const bloqueoDev = disp.id ? await verificarBloqueoFallosUsuario("codigo-invitacion", `dev:${disp.id}`, 10) : false;
      if (bloqueoIp || bloqueoDev) {
        throw new PurchaseError(429, "LIMITE_CODIGO_INVITACION", "Demasiados intentos de código de invitación. Espera unos minutos.");
      }
      const esperado = await codigoInvitacionVigente(pool);
      const recibido = typeof cuerpo.codigoInvitacion === "string" ? cuerpo.codigoInvitacion.trim() : "";
      if (!esperado || !recibido || !codigoInvitacionCoincide(recibido, esperado)) {
        if (ip) await registrarFalloUsuario("codigo-invitacion", `ip:${ip}`, 10, 10 * 60_000);
        if (disp.id) await registrarFalloUsuario("codigo-invitacion", `dev:${disp.id}`, 10, 10 * 60_000);
        throw new PurchaseError(403, "CODIGO_INVITACION_REQUERIDO", "Sitio en ensayo cerrado: ingresa un código de invitación válido para completar el pedido.");
      }
    }
    const comprador = await compradorActual(pool, request).catch(() => null);
    const pedido = await confirmOrder(pool, { ...cuerpo, dispositivo: disp.id }, comprador?.telefono);
    if (comprador && pedido?.reference) await asociarPedido(pool, comprador, pedido.reference);
    return pedido;
  });
  if (disp.esNuevo) ponerCookieDispositivo(res, request, disp.valorCookie);
  return res;
}
