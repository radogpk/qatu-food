import type { NextRequest } from "next/server";
import { respond } from "../../../../../../compra-servidor/http";
import { object, PurchaseError } from "../../../../../../compra-servidor/validacion";
import { getPool } from "../../../../../../lib/db";
import { excedeLimite } from "../../../../../../lib/limite";
import { enviarMensajeChat, listarMensajesChat, MENSAJES_RAPIDOS, resolverObjetivoChat, type CanalChat } from "../../../../../../soporte/chat";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ token: string }> };

function leerCanal(url: string): CanalChat {
  const c = new URL(url).searchParams.get("canal");
  return c === "comprador_local" ? "comprador_local" : "comprador_repartidor";
}

export async function GET(request: Request, { params }: Contexto) {
  const { token } = await params;
  const canal = leerCanal(request.url);
  return respond(async () => {
    const obj = await resolverObjetivoChat(getPool(), { tipo: "pedido", token, canal, rol: "comprador" });
    const mensajes = await listarMensajesChat(getPool(), "pedido", obj.id, canal);
    return { abierto: obj.abierto, canal, mensajes, rapidos: MENSAJES_RAPIDOS.comprador };
  });
}

export async function POST(request: NextRequest, { params }: Contexto) {
  if (await excedeLimite(request, "seguimiento-chat", 30, 60_000)) {
    return respond(() => Promise.reject(new PurchaseError(429, "LIMITE_EXCEDIDO", "Demasiados mensajes seguidos. Espera un momento.")));
  }
  const { token } = await params;
  const datos = object(await request.json().catch(() => null));
  const canal: CanalChat = datos.canal === "comprador_local" ? "comprador_local" : "comprador_repartidor";
  return respond(async () => {
    const obj = await resolverObjetivoChat(getPool(), { tipo: "pedido", token, canal, rol: "comprador" });
    return enviarMensajeChat(getPool(), { targetType: "pedido", id: obj.id, abierto: obj.abierto, canal, rol: "comprador", body: datos.mensaje });
  });
}
