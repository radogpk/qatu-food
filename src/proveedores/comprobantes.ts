import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { nombreProveedor, proveedorComprobantes, type ProveedorComprobantes } from "./proveedores";

// 024 · Comprobantes de AYP a sus comercios por los pagos de mensualidad. El documento nace «pendiente» dentro de la
// transacción del pago (correlativo sin huecos) y se envía al proveedor después de confirmar.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function siguiente(db: PoolClient, serie: string) {
  const { rows: [s] } = await db.query<{ n: number }>(
    "UPDATE invoice_series SET last_number = last_number + 1 WHERE series=$1 RETURNING last_number AS n", [serie]);
  return s.n;
}

/** Crea el comprobante pendiente de un pago. Factura si el comercio tiene RUC; boleta si no. */
export async function crearComprobantePago(db: PoolClient, pago: string, comercio: string, importe: number) {
  const proveedor = nombreProveedor("comprobantes");
  const { rows: [m] } = await db.query<{ ruc: string | null; nombre: string }>(
    "SELECT ruc, coalesce(legal_name, name) AS nombre FROM merchants WHERE id=$1", [comercio]);
  const factura = !!m.ruc;
  const serie = factura ? "F001" : "B001";
  const id = randomUUID();
  await db.query(`INSERT INTO invoices(id,kind,series,number,merchant_id,payment_id,amount_cents,customer_doc,customer_name,provider)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [id, factura ? "factura" : "boleta", serie, await siguiente(db, serie), comercio, pago, importe, m.ruc, m.nombre, proveedor]);
  return id;
}

/** Al anular un pago: nota de crédito que remite a su comprobante. Sin comprobante previo, no hay nada que anular. */
export async function crearNotaCredito(db: PoolClient, pago: string) {
  const { rows: [c] } = await db.query<{ id: string; series: string; merchant_id: string; amount_cents: number; customer_doc: string | null; customer_name: string }>(
    "SELECT id, series, merchant_id, amount_cents, customer_doc, customer_name FROM invoices WHERE payment_id=$1 AND kind<>'nota_credito'", [pago]);
  if (!c) return null;
  const proveedor = nombreProveedor("comprobantes");
  const serie = c.series === "F001" ? "FC01" : "BC01";
  const id = randomUUID();
  await db.query(`INSERT INTO invoices(id,kind,series,number,merchant_id,payment_id,amount_cents,customer_doc,customer_name,refers_to,provider)
    VALUES($1,'nota_credito',$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
  [id, serie, await siguiente(db, serie), c.merchant_id, pago, c.amount_cents, c.customer_doc, c.customer_name, c.id, proveedor]);
  return id;
}

/** Envía al proveedor un comprobante pendiente. Una falla lo deja pendiente, con el error anotado, para reintentar. */
export async function enviarComprobante(id: string, proveedor?: ProveedorComprobantes) {
  const db = await getPool().connect();
  try {
    await db.query("BEGIN");
    const { rows: [c] } = await db.query<{ kind: "factura" | "boleta" | "nota_credito"; series: string; number: number; amount_cents: number;
      customer_doc: string | null; customer_name: string; state: string; ref: string | null }>(
      `SELECT i.kind, i.series, i.number, i.amount_cents, i.customer_doc, i.customer_name, i.state,
         (SELECT r.series || '-' || lpad(r.number::text, 8, '0') FROM invoices r WHERE r.id=i.refers_to) AS ref
       FROM invoices i WHERE i.id=$1 FOR UPDATE`, [id]);
    if (!c) throw new ErrorGestion(404, "Comprobante no encontrado.");
    if (c.state === "aceptado") { await db.query("COMMIT"); return { id, estado: "aceptado" as const }; }
    if (!proveedor && nombreProveedor("comprobantes") === "manual") {
      await db.query("COMMIT");
      return { id, estado: "pendiente" as const };
    }
    try {
      const respuesta = await (proveedor ?? proveedorComprobantes()).enviar({ serie: c.series, numero: c.number, tipo: c.kind,
        importeCentimos: c.amount_cents, documentoCliente: c.customer_doc, nombreCliente: c.customer_name, referencia: c.ref });
      await db.query(`UPDATE invoices SET state='aceptado', accepted_at=now(), provider_code=$2, provider_hash=$3, attempts=attempts+1, last_error=NULL
        WHERE id=$1`, [id, respuesta.codigo, respuesta.huella]);
      await db.query("COMMIT");
      return { id, estado: "aceptado" as const };
    } catch (error) {
      const mensaje = error instanceof ErrorGestion ? error.codigo ?? error.message : error instanceof Error ? error.message : "Error del proveedor";
      await db.query("UPDATE invoices SET attempts=attempts+1, last_error=$2 WHERE id=$1", [id, mensaje.slice(0, 200)]);
      await db.query("COMMIT");
      return { id, estado: "pendiente" as const, error: mensaje };
    }
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
}

/** Envía los pendientes indicados sin propagar la falla del proveedor: el pago ya quedó registrado. */
export async function enviarPendientes(ids: (string | null)[], proveedor?: ProveedorComprobantes) {
  const resultados = [];
  for (const id of ids) if (id) {
    try { resultados.push(await enviarComprobante(id, proveedor)); }
    catch (error) { resultados.push({ id, estado: "pendiente" as const, error: error instanceof Error ? error.message : "error" }); }
  }
  return resultados;
}

/** Reintento manual desde administración, auditado. */
export async function reintentarComprobante(admin: Administrador, id: string, proveedor?: ProveedorComprobantes) {
  if (!UUID.test(id)) throw new ErrorGestion(404, "Comprobante no encontrado.");
  const resultado = await enviarComprobante(id, proveedor);
  await enTransaccion(async db => {
    const { rows: [c] } = await db.query<{ merchant_id: string }>("SELECT merchant_id FROM invoices WHERE id=$1", [id]);
    await auditar(db, admin, "reintentar_comprobante", "comprobante", id, c?.merchant_id ?? null, null, { estado: resultado.estado });
  });
  if (resultado.estado !== "aceptado") throw new ErrorGestion(503, "El proveedor no aceptó el comprobante. Sigue pendiente.", "COMPROBANTE_PENDIENTE");
  return resultado;
}

export async function registrarComprobanteManual(admin: Administrador, id: string, numeroComprobante: string) {
  if (!UUID.test(id)) throw new ErrorGestion(404, "Comprobante no encontrado.");
  const numero = (numeroComprobante ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,40}$/.test(numero)) {
    throw new ErrorGestion(400, "Escribe un número de comprobante válido (ej. E001-000123).", "DATOS_INVALIDOS");
  }
  return enTransaccion(async db => {
    const { rows: [c] } = await db.query<{ id: string; merchant_id: string }>(
      "SELECT id, merchant_id FROM invoices WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!c) throw new ErrorGestion(404, "Comprobante no encontrado.");
    await db.query(
      "UPDATE invoices SET state='aceptado', accepted_at=now(), provider='manual', provider_code=$2, last_error=NULL WHERE id=$1",
      [id, numero],
    );
    await auditar(db, admin, "registrar_comprobante_manual", "comprobante", id, c.merchant_id, null, { numero });
    return { id, estado: "aceptado" as const, numeroManual: numero };
  });
}

export type ComprobantePublico = { id: string; pago: string; tipo: string; numero: string; numeroManual?: string | null; estado: string; importeCentimos: number;
  remiteA: string | null; simulado: boolean; error: string | null };

/** Comprobantes de un conjunto de pagos, para los estados de cuenta. */
export async function comprobantesDePagos(db: PoolClient | ReturnType<typeof getPool>, pagos: string[]): Promise<ComprobantePublico[]> {
  if (!pagos.length) return [];
  const { rows } = await db.query<{ id: string; pago: string; tipo: string; numero: string; estado: string; importe: number; remite: string | null; proveedor: string; codigo: string | null; error: string | null }>(
    `SELECT i.id, i.payment_id AS pago, i.kind AS tipo, i.series || '-' || lpad(i.number::text, 8, '0') AS numero, i.state AS estado,
       i.amount_cents AS importe, i.provider AS proveedor, i.provider_code AS codigo, i.last_error AS error,
       (SELECT r.series || '-' || lpad(r.number::text, 8, '0') FROM invoices r WHERE r.id=i.refers_to) AS remite
     FROM invoices i WHERE i.payment_id = ANY($1::uuid[]) ORDER BY i.created_at, i.series, i.number`, [pagos]);
  return rows.map(r => ({ id: r.id, pago: r.pago, tipo: r.tipo, numero: r.numero,
    numeroManual: r.proveedor === "manual" ? r.codigo : null,
    estado: r.estado, importeCentimos: r.importe,
    remiteA: r.remite, simulado: r.proveedor === "simulado", error: r.error }));
}
