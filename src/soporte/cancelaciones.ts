import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError, texto, transaction } from "../compra-servidor/validacion.ts";
import { retirarOfertas } from "../despacho/asignacion.ts";
import { liberarPresupuestosPedido } from "../marketing/promociones.ts";
import { revertirReferidoPorDevolucion } from "../marketing/referidos.ts";
import { registrarVencidoSede } from "../tiempos/saturacion.ts";
import { revertirUsoSaldoPedido } from "./saldo.ts";

function digest(v: string) { return createHash("sha256").update(v).digest("hex"); }

async function ejecutarCancelacion(client: PoolClient, orderId: string, actor: "comprador" | "sistema_timeout" | "soporte", motivo: string) {
  const { rows: [o] } = await client.query<{
    id: string; reference: string; branch_id: string; status: string; buyer_contact: string; wallet_cents: number;
  }>("SELECT id, reference, branch_id, status, buyer_contact, wallet_cents FROM orders WHERE id=$1 FOR UPDATE", [orderId]);
  if (!o) throw new PurchaseError(404, "PEDIDO_DESCONOCIDO", "No se encontró el pedido.");
  if (actor === "comprador" && o.status !== "recibido" && o.status !== "programado") {
    throw new PurchaseError(409, "NO_CANCELABLE", "El local ya aceptó tu pedido. Usa «¿Problema con tu pedido?» para pedir ayuda a soporte.");
  }
  if (["cancelado", "rechazado", "entregado", "recogido"].includes(o.status)) {
    return { referencia: o.reference, estado: o.status, yaCerrado: true };
  }
  await client.query(
    "UPDATE orders SET status='cancelado', cancelled_by=$2, cancel_reason=$3, accept_deadline_at=NULL WHERE id=$1",
    [o.id, actor, motivo],
  );
  await client.query("INSERT INTO order_events(order_id, status, actor) VALUES($1, 'cancelado', $2)", [o.id, actor]);
  await client.query(
    "UPDATE delivery_trips SET state='cancelado' WHERE order_id=$1 AND state IN ('solicitado','aceptado')",
    [o.id],
  );
  await retirarOfertas(client, { tipo: "viaje", id: o.id }, motivo);
  if (o.wallet_cents > 0) {
    await revertirUsoSaldoPedido(client, {
      contacto: o.buyer_contact,
      orderId: o.id,
      intento: "reverso-cancel:" + o.id,
      nota: "Reverso por cancelación de pedido " + o.reference,
      actor,
    });
  }
  await liberarPresupuestosPedido(client, o.id, 1);
  await revertirReferidoPorDevolucion(client, o.id, motivo);
  if (actor === "sistema_timeout") {
    await registrarVencidoSede(client, o.branch_id);
  }
  return { referencia: o.reference, estado: "cancelado", yaCerrado: false };
}

/** 032 · El comprador cancela gratis hasta que el local acepta (status='recibido'). */
export async function cancelarPedidoPorComprador(pool: Pool, trackingToken: string, motivoRaw?: unknown) {
  const motivo = motivoRaw == null || motivoRaw === "" ? "Cancelado por el comprador" : texto(motivoRaw, "el motivo", 200);
  return transaction(pool, async client => {
    const { rows: [o] } = await client.query<{ id: string }>("SELECT id FROM orders WHERE tracking_hash=$1", [digest(trackingToken)]);
    if (!o) throw new PurchaseError(404, "PEDIDO_DESCONOCIDO", "No se encontró este pedido.");
    return ejecutarCancelacion(client, o.id, "comprador", motivo);
  });
}

/** 032 · Cancela automáticamente pedidos en estado 'recibido' cuyo plazo de aceptación venció (5 min por defecto). */
export async function vencerPedidosSinRespuesta(pool: Pool): Promise<{ cancelados: string[] }> {
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM orders WHERE status='recibido' AND accept_deadline_at IS NOT NULL AND accept_deadline_at < clock_timestamp() LIMIT 20",
  );
  const cancelados: string[] = [];
  for (const row of rows) {
    const res = await transaction(pool, client =>
      ejecutarCancelacion(client, row.id, "sistema_timeout", "El local no respondió dentro del plazo de aceptación"));
    if (!res.yaCerrado) cancelados.push(res.referencia);
  }
  return { cancelados };
}
