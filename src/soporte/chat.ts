import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { PurchaseError, texto } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";

export type CanalChat = "comprador_local" | "comprador_repartidor";
export type RolChat = "comprador" | "local" | "repartidor";

export const MENSAJES_RAPIDOS: Record<RolChat, string[]> = {
  comprador: ["Estoy en la puerta", "Por favor tocar el timbre", "¿Cuánto falta para llegar?"],
  local: ["Tu pedido está en preparación", "Tu pedido ya está listo para el repartidor", "Disculpa la demora, ya sale"],
  repartidor: ["Estoy en camino al local", "Ya recogí tu pedido, voy hacia ti", "Llegué a tu dirección, estoy afuera"],
};

const PATRON_TELEFONO = /(?:\+?51[\s-]?)?9\d{2}[\s-]?\d{3}[\s-]?\d{3}|\b\d{7,12}\b/;
const PATRON_ENLACE = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|pe|net|org|io|ly|me|gl)\b/i;
const PALABRAS_DIGITO: Record<string, string> = {
  cero: "0", uno: "1", dos: "2", tres: "3", cuatro: "4",
  cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9",
};

function contieneTelefonoOculto(msg: string): boolean {
  if (PATRON_TELEFONO.test(msg)) return true;
  // Permite precios en soles ("S/ 25.50") y horas ("12:30") antes de normalizar.
  const sinMontosNiHoras = msg
    .replace(/\bS\/\s*\d+(?:[.,]\d{1,2})?/gi, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ");
  const conDigitos = sinMontosNiHoras
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, w => PALABRAS_DIGITO[w] ?? w)
    .replace(/[\s.\-()_+]+/g, "");
  return /(?:51)?9\d{8}|\d{7,}/.test(conDigitos);
}

export function validarTextoChat(raw: unknown): string {
  const msg = texto(raw, "el mensaje", 400);
  if (!msg) throw new PurchaseError(400, "DATOS_INVALIDOS", "Escribe un mensaje.");
  if (contieneTelefonoOculto(msg)) {
    throw new PurchaseError(400, "MENSAJE_BLOQUEADO", "Por tu seguridad, no compartas números de teléfono en el chat.");
  }
  if (PATRON_ENLACE.test(msg)) {
    throw new PurchaseError(400, "MENSAJE_BLOQUEADO", "Por tu seguridad, no se permiten enlaces en el chat.");
  }
  return msg;
}

function digest(v: string) { return createHash("sha256").update(v).digest("hex"); }

export async function resolverObjetivoChat(pool: Pool, params: {
  tipo: "pedido" | "envio";
  token?: string;
  referencia?: string;
  canal: CanalChat;
  rol: RolChat;
  branchId?: string;
  carrierId?: string;
}) {
  if (params.tipo === "pedido") {
    const cond = params.rol === "comprador"
      ? "o.tracking_hash=$1"
      : "o.reference=$1";
    const val = params.rol === "comprador" ? digest(params.token ?? "") : (params.referencia ?? "");
    const { rows: [o] } = await pool.query<{
      id: string; status: string; branchId: string; tripState: string | null; carrierId: string | null; deliveredAt: string | null;
    }>(`SELECT o.id, o.status, o.branch_id AS "branchId", t.state AS "tripState", t.carrier_id AS "carrierId", t.delivered_at AS "deliveredAt"
        FROM orders o LEFT JOIN delivery_trips t ON t.order_id=o.id WHERE ${cond}`, [val]);
    if (!o) throw new PurchaseError(404, "PEDIDO_DESCONOCIDO", "No se encontró el pedido.");
    if (params.rol === "local" && params.branchId && o.branchId !== params.branchId) {
      throw new PurchaseError(403, "ACCESO_DENEGADO", "Este pedido no pertenece a tu sede.");
    }
    if (params.rol === "repartidor" && params.carrierId && o.carrierId !== params.carrierId) {
      throw new PurchaseError(403, "ACCESO_DENEGADO", "Este viaje no pertenece a tu operador.");
    }
    let abierto = false;
    if (params.canal === "comprador_local") {
      abierto = !["entregado", "recogido", "cancelado", "rechazado"].includes(o.status);
    } else {
      const enCurso = o.tripState === "aceptado" || o.tripState === "retirado";
      const postEntrega = o.tripState === "entregado" && o.deliveredAt != null
        && (ahoraLima().getTime() - new Date(o.deliveredAt).getTime()) <= 60 * 60 * 1000;
      abierto = enCurso || postEntrega;
    }
    return { targetType: "pedido" as const, id: o.id, abierto, branchId: o.branchId, carrierId: o.carrierId };
  }

  // Envío
  const cond = params.rol === "comprador" ? "tracking_hash=$1" : "reference=$1";
  const val = params.rol === "comprador" ? (params.token ? digest(params.token) : "") : (params.referencia ?? "");
  const { rows: [p] } = await pool.query<{ id: string; state: string; carrierId: string; deliveredAt: string | null }>(
    `SELECT id, state, carrier_id AS "carrierId", delivered_at AS "deliveredAt" FROM parcels WHERE ${cond}`, [val]);
  if (!p) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró el envío.");
  if (params.rol === "repartidor" && params.carrierId && p.carrierId !== params.carrierId) {
    throw new PurchaseError(403, "ACCESO_DENEGADO", "Este envío no pertenece a tu operador.");
  }
  if (params.canal !== "comprador_repartidor") {
    throw new PurchaseError(400, "CANAL_INVALIDO", "En Envíos el chat es solo entre remitente y repartidor.");
  }
  const enCurso = p.state === "aceptado" || p.state === "recogido";
  const postEntrega = p.state === "entregado" && p.deliveredAt != null
    && (ahoraLima().getTime() - new Date(p.deliveredAt).getTime()) <= 60 * 60 * 1000;
  return { targetType: "envio" as const, id: p.id, abierto: enCurso || postEntrega, branchId: null, carrierId: p.carrierId };
}

export async function listarMensajesChat(pool: Pool, targetType: "pedido" | "envio", id: string, canal: CanalChat) {
  const col = targetType === "pedido" ? "order_id" : "parcel_id";
  const { rows } = await pool.query(
    `SELECT id, sender_role AS "emisor", body AS "mensaje", anonymized AS "anonimizado", created_at AS "creadoEn"
       FROM order_chat_messages WHERE target_type=$1 AND ${col}=$2 AND channel=$3 ORDER BY created_at ASC, id ASC LIMIT 100`,
    [targetType, id, canal]);
  return rows;
}

export async function enviarMensajeChat(pool: Pool, params: {
  targetType: "pedido" | "envio";
  id: string;
  abierto: boolean;
  canal: CanalChat;
  rol: RolChat;
  body: unknown;
}) {
  if (!params.abierto) {
    throw new PurchaseError(409, "CHAT_CERRADO", "El chat de este pedido ya cerró según el plazo establecido.");
  }
  if (params.canal === "comprador_local" && params.rol === "repartidor") {
    throw new PurchaseError(403, "ACCESO_DENEGADO", "No participas en este canal.");
  }
  if (params.canal === "comprador_repartidor" && params.rol === "local") {
    throw new PurchaseError(403, "ACCESO_DENEGADO", "No participas en este canal.");
  }
  const limpio = validarTextoChat(params.body);
  const col = params.targetType === "pedido" ? "order_id" : "parcel_id";
  const { rows: [msg] } = await pool.query(
    `INSERT INTO order_chat_messages(target_type, ${col}, channel, sender_role, body)
     VALUES($1, $2, $3, $4, $5)
     RETURNING id, sender_role AS "emisor", body AS "mensaje", created_at AS "creadoEn"`,
    [params.targetType, params.id, params.canal, params.rol, limpio]);
  return msg;
}

/** Anonimiza mensajes de chat con más de `retentionDays` (90 días por defecto). */
export async function depurarChatAntiguo(pool: Pool) {
  const { rows: [r] } = await pool.query<{ dias: number }>("SELECT chat_retention_days AS dias FROM support_rules WHERE id=1");
  const dias = r?.dias ?? 90;
  const { rowCount } = await pool.query(
    `UPDATE order_chat_messages SET body='[Mensaje anonimizado por retención]', anonymized=true
      WHERE NOT anonymized AND created_at < now() - make_interval(days => $1)`, [dias]);
  return { anonimizados: rowCount ?? 0 };
}
