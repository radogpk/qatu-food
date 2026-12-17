import type { NextRequest } from "next/server";
import { respond } from "../../../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../../../compra-servidor/validacion";
import { getPool } from "../../../../../../../lib/db";
import { excedeLimite } from "../../../../../../../lib/limite";
import { enviarMensajeChat, listarMensajesChat, MENSAJES_RAPIDOS, resolverObjetivoChat } from "../../../../../../../soporte/chat";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Contexto) {
  const { token } = await params;
  return respond(async () => {
    const obj = await resolverObjetivoChat(getPool(), { tipo: "envio", token, canal: "comprador_repartidor", rol: "comprador" });
    const mensajes = await listarMensajesChat(getPool(), "envio", obj.id, "comprador_repartidor");
    return { abierto: obj.abierto, canal: "comprador_repartidor", mensajes, rapidos: MENSAJES_RAPIDOS.comprador };
  });
}

export async function POST(request: NextRequest, { params }: Contexto) {
  if (await excedeLimite(request, "envios-chat", 30, 60_000)) {
    return respond(() => Promise.reject(new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiados mensajes seguidos. Espera un momento.")));
  }
  const { token } = await params;
  const datos = object(await request.json().catch(() => null));
  return respond(async () => {
    const obj = await resolverObjetivoChat(getPool(), { tipo: "envio", token, canal: "comprador_repartidor", rol: "comprador" });
    return enviarMensajeChat(getPool(), { targetType: "envio", id: obj.id, abierto: obj.abierto, canal: "comprador_repartidor", rol: "comprador", body: datos.mensaje });
  });
}
