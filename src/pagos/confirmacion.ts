// 014 · Confirmación de pagos con Yape o Plin. El comprador paga directo a la billetera del comercio;
// AYP solo guarda la constancia (código de operación o captura) y la decisión del comercio. No mueve dinero.
import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion, requiereGestion } from "../gestion/sesion";
import { normalizarImagen } from "../lib/imagenes";

export type EstadoPago = "por_pagar" | "por_confirmar" | "confirmado" | "rechazado";
export const ETIQUETA_ESTADO_PAGO: Record<EstadoPago, string> = {
  por_pagar: "Pago por enviar", por_confirmar: "Pago por confirmar", confirmado: "Pago confirmado", rechazado: "Pago rechazado",
};
const huella = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function transaccion<T>(pool: Pool, tarea: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const r = await tarea(db);
    await db.query("COMMIT");
    return r;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
}

/** Constancia enviada desde la página de seguimiento: código de operación, captura o ambos. */
export async function registrarComprobante(pool: Pool, tokenHash: string, datos: { intento: unknown; codigo: unknown; captura: Buffer | null }) {
  const intento = typeof datos.intento === "string" ? datos.intento : "";
  if (!UUID.test(intento)) throw new ErrorGestion(400, "Falta el identificador del envío.");
  const codigoTexto = typeof datos.codigo === "string" ? datos.codigo.replace(/[\s-]/g, "") : "";
  if (codigoTexto && !/^\d{4,20}$/.test(codigoTexto)) throw new ErrorGestion(400, "El código de operación tiene solo números (de 4 a 20).");
  const codigo = codigoTexto || null;
  if (!codigo && !datos.captura) throw new ErrorGestion(400, "Escribe el código de operación o adjunta la captura del pago.");
  const captura = datos.captura ? await normalizarImagen(datos.captura, 1600, "captura") : null;
  const solicitud = huella(JSON.stringify([codigo, captura ? huella(captura) : null]));

  return transaccion(pool, async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('comprobante'), hashtext($1))", [intento]);
    const previo = (await db.query("SELECT p.request_hash, o.reference FROM payment_proofs p JOIN orders o ON o.id=p.order_id WHERE p.attempt=$1", [intento])).rows[0];
    const { rows: [pedido] } = await db.query(`SELECT id, reference, branch_id, status, payment_method, payment_state FROM orders
      WHERE tracking_hash=$1 FOR UPDATE`, [tokenHash]);
    if (!pedido) throw new ErrorGestion(404, "No se encontró este acceso al pedido.");
    if (previo) {
      if (previo.request_hash !== solicitud || previo.reference !== pedido.reference) throw new ErrorGestion(409, "Este envío ya se registró con otros datos.", "INTENTO_REUTILIZADO");
      return { referencia: pedido.reference, estadoPago: pedido.payment_state as EstadoPago, repetido: true };
    }
    if (pedido.payment_state === null) throw new ErrorGestion(409, "Este pedido se paga en efectivo.", "SIN_PAGO_DIGITAL");
    if (["rechazado", "cancelado"].includes(pedido.status)) throw new ErrorGestion(409, "El pedido fue cancelado; no envíes ningún pago.", "PEDIDO_CERRADO");
    if (pedido.payment_state === "confirmado") throw new ErrorGestion(409, "El comercio ya confirmó tu pago.", "YA_CONFIRMADO");
    if (pedido.payment_state === "por_confirmar") throw new ErrorGestion(409, "Tu constancia anterior está en revisión.", "COMPROBANTE_PENDIENTE");
    if (codigo) {
      const repetido = (await db.query(`SELECT o.reference FROM payment_proofs p JOIN orders o ON o.id=p.order_id
        WHERE p.branch_id=$1 AND p.operation_code=$2 AND p.order_id<>$3 AND p.decision IS DISTINCT FROM 'rechazado' LIMIT 1`,
      [pedido.branch_id, codigo, pedido.id])).rows[0];
      if (repetido) throw new ErrorGestion(409, "Ese código de operación ya se registró para otro pedido. Revisa el número.", "CODIGO_REPETIDO");
    }
    await db.query(`INSERT INTO payment_proofs(id,order_id,branch_id,operation_code,capture,attempt,request_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), pedido.id, pedido.branch_id, codigo, captura, intento, solicitud]);
    await db.query("UPDATE orders SET payment_state='por_confirmar' WHERE id=$1", [pedido.id]);
    return { referencia: pedido.reference, estadoPago: "por_confirmar" as EstadoPago, repetido: false };
  });
}

/** El dueño o el encargado confirma el pago (con o sin constancia) o rechaza la constancia pendiente. */
export async function decidirPago(pool: Pool, personal: Personal, referencia: string, datos: Record<string, unknown>) {
  requiereGestion(personal);
  const decision = datos.decision;
  if (decision !== "confirmado" && decision !== "rechazado") throw new ErrorGestion(400, "Indica si confirmas o rechazas el pago.");
  const motivo = typeof datos.motivo === "string" ? datos.motivo.trim() : "";
  if (decision === "rechazado" && (motivo.length < 3 || motivo.length > 300)) throw new ErrorGestion(400, "Indica al comprador por qué no se confirma (3 a 300 caracteres).");
  return transaccion(pool, async db => {
    const { rows: [pedido] } = await db.query(`SELECT id, status, payment_state FROM orders WHERE branch_id=$1 AND reference=$2 FOR UPDATE`,
      [personal.sede, referencia]);
    if (!pedido) throw new ErrorGestion(404, "Pedido no encontrado en tu sede.");
    if (pedido.payment_state === null) throw new ErrorGestion(409, "Este pedido se paga en efectivo.", "SIN_PAGO_DIGITAL");
    if (pedido.payment_state === "confirmado") throw new ErrorGestion(409, "El pago ya está confirmado.", "YA_CONFIRMADO");
    if (["rechazado", "cancelado"].includes(pedido.status)) throw new ErrorGestion(409, "El pedido está cerrado sin cobro.", "PEDIDO_CERRADO");
    if (decision === "rechazado" && pedido.payment_state !== "por_confirmar") throw new ErrorGestion(409, "No hay una constancia por revisar.", "SIN_COMPROBANTE");
    await db.query(`UPDATE payment_proofs SET decision=$2, reason=$3, decided_by=$4, decided_at=now() WHERE order_id=$1 AND decision IS NULL`,
      [pedido.id, decision, decision === "rechazado" ? motivo : null, personal.login]);
    if (decision === "confirmado") {
      await db.query("UPDATE orders SET payment_state='confirmado', payment_confirmed_at=clock_timestamp(), payment_confirmed_by=$2 WHERE id=$1", [pedido.id, personal.login]);
    } else {
      await db.query("UPDATE orders SET payment_state='rechazado' WHERE id=$1", [pedido.id]);
    }
    return { referencia, estadoPago: decision as EstadoPago };
  });
}

/** Al registrar el cobro en el local o en la puerta, el pago digital pendiente queda confirmado por quien cobró. */
export async function confirmarAlCobrar(db: PoolClient, orderId: string, actor: string) {
  await db.query(`UPDATE payment_proofs SET decision='confirmado', decided_by=$2, decided_at=now() WHERE order_id=$1 AND decision IS NULL`, [orderId, actor]);
  await db.query(`UPDATE orders SET payment_state='confirmado', payment_confirmed_at=clock_timestamp(), payment_confirmed_by=$2
    WHERE id=$1 AND payment_state IS NOT NULL AND payment_state<>'confirmado'`, [orderId, actor]);
}

/** Captura de un comprobante, solo para la gestión de la sede del pedido. */
export async function capturaComprobante(pool: Pool, personal: Personal, id: string) {
  requiereGestion(personal);
  if (!UUID.test(id)) return null;
  const { rows } = await pool.query<{ capture: Buffer | null }>("SELECT capture FROM payment_proofs WHERE id=$1 AND branch_id=$2", [id, personal.sede]);
  return rows[0]?.capture ?? null;
}

/** Datos públicos del pago digital para la página de seguimiento. */
export async function pagoPublico(pool: Pool, tokenHash: string) {
  const { rows: [p] } = await pool.query(`SELECT o.payment_state AS "estadoPago", b.wallet_phone AS celular, b.wallet_holder AS titular,
      (SELECT reason FROM payment_proofs pp WHERE pp.order_id=o.id AND pp.decision='rechazado' ORDER BY pp.decided_at DESC LIMIT 1) AS "motivoRechazo",
      (SELECT operation_code FROM payment_proofs pp WHERE pp.order_id=o.id ORDER BY pp.created_at DESC LIMIT 1) AS "ultimoCodigo"
    FROM orders o JOIN branches b ON b.id=o.branch_id WHERE o.tracking_hash=$1`, [tokenHash]);
  if (!p || p.estadoPago === null) return null;
  return {
    estado: p.estadoPago as EstadoPago,
    billetera: p.celular ? { celular: p.celular as string, titular: p.titular as string | null } : null,
    motivoRechazo: p.estadoPago === "rechazado" ? p.motivoRechazo as string | null : null,
    ultimoCodigo: p.ultimoCodigo as string | null,
  };
}
