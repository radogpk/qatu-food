import { randomBytes, randomUUID } from "node:crypto";
import { auditar, type Administrador } from "../admin/administracion";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { crearComprobantePago, enviarPendientes } from "./comprobantes";
import { exigirPasarelaSimulada, firmaValida, firmar } from "./proveedores";

// 024 · Pago en línea de la mensualidad con una pasarela simulada. La pasarela avisa con un cuerpo firmado (HMAC-SHA256);
// el aviso es idempotente y solo registra el pago si el importe coincide con el saldo del estado de cuenta.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIGENCIA_MS = 30 * 60_000;
const SISTEMA: Administrador = { id: "pasarela", login: "pasarela" } as Administrador;
const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

async function saldoDe(db: Pick<ReturnType<typeof getPool>, "query">, estado: string) {
  const { rows: [s] } = await db.query<{ total: string; pagado: string }>(
    `SELECT s.total_cents AS total,
       coalesce((SELECT sum(p.amount_cents) FROM statement_payments p WHERE p.statement_id=s.id AND p.voided_at IS NULL),0) AS pagado
     FROM statements s WHERE s.id=$1`, [estado]);
  return s ? Number(s.total) - Number(s.pagado) : null;
}

/** El dueño inicia el pago en línea del saldo de un estado de cuenta de su comercio. */
export async function crearIntencion(personal: Personal, datos: Record<string, unknown>) {
  if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño paga la mensualidad.");
  exigirPasarelaSimulada();
  const estado = datos.estado;
  if (typeof estado !== "string" || !UUID.test(estado)) throw new ErrorGestion(404, "Estado de cuenta no encontrado.");
  const pool = getPool();
  const { rows: [s] } = await pool.query<{ merchant_id: string }>("SELECT merchant_id FROM statements WHERE id=$1", [estado]);
  if (!s || s.merchant_id !== personal.comercio) throw new ErrorGestion(404, "Estado de cuenta no encontrado.");
  const saldo = await saldoDe(pool, estado);
  if (!saldo || saldo <= 0) throw new ErrorGestion(409, "Este estado de cuenta ya está pagado.", "SIN_SALDO");
  const id = randomUUID();
  await pool.query(`INSERT INTO payment_intents(id,statement_id,merchant_id,amount_cents,created_by,expires_at)
    VALUES($1,$2,$3,$4,$5, now() + make_interval(secs => $6))`, [id, estado, s.merchant_id, saldo, "dueno:" + personal.login, VIGENCIA_MS / 1000]);
  return { intencion: id, importeCentimos: saldo, url: `/pasarela-simulada/${id}` };
}

/** Datos que muestra la página de la pasarela simulada. */
export async function verIntencion(id: string) {
  if (!UUID.test(id)) return null;
  const { rows: [i] } = await getPool().query<{ importe: number; estado: string; vence: Date; comercio: string; periodo: string }>(
    `SELECT pi.amount_cents AS importe, pi.state AS estado, pi.expires_at AS vence, m.name AS comercio, s.period AS periodo
     FROM payment_intents pi JOIN merchants m ON m.id=pi.merchant_id JOIN statements s ON s.id=pi.statement_id WHERE pi.id=$1`, [id]);
  if (!i) return null;
  return { ...i, vencida: i.estado === "creada" && i.vence.getTime() < Date.now() };
}

/** Botones de la pasarela simulada: arma el aviso firmado y lo procesa como lo haría el aviso HTTP. */
export async function decidirSimulado(id: string, decision: unknown) {
  exigirPasarelaSimulada();
  if (decision !== "aprobar" && decision !== "rechazar") throw new ErrorGestion(400, "Elige aprobar o rechazar.");
  const intencion = await verIntencion(id);
  if (!intencion) throw new ErrorGestion(404, "Intención de pago no encontrada.");
  const cuerpo = JSON.stringify({ intencion: id, estado: decision === "aprobar" ? "aprobado" : "rechazado",
    importeCentimos: intencion.importe, operacion: "SIM-" + randomBytes(6).toString("hex").toUpperCase() });
  return procesarNotificacion(cuerpo, firmar(cuerpo));
}

type Aviso = { intencion: string; estado: "aprobado" | "rechazado"; importeCentimos: number; operacion: string };
function leerAviso(cuerpo: string): Aviso {
  let d: unknown;
  try { d = JSON.parse(cuerpo); } catch { throw new ErrorGestion(400, "Aviso ilegible."); }
  const a = d as Record<string, unknown>;
  if (!a || typeof a !== "object" || typeof a.intencion !== "string" || !UUID.test(a.intencion) || (a.estado !== "aprobado" && a.estado !== "rechazado")
    || !Number.isInteger(a.importeCentimos) || typeof a.operacion !== "string" || !/^[A-Z0-9-]{4,40}$/.test(a.operacion))
    throw new ErrorGestion(400, "Aviso incompleto.");
  return a as unknown as Aviso;
}

/** Aviso de la pasarela. Firma inválida: 401. Repetido: devuelve el resultado ya registrado sin cambiar nada. */
export async function procesarNotificacion(cuerpo: string, firma: string | null) {
  // Mientras solo exista el proveedor simulado, el aviso sigue la misma regla que su pasarela.
  exigirPasarelaSimulada();
  if (!firmaValida(cuerpo, firma)) throw new ErrorGestion(401, "Firma del aviso inválida.", "FIRMA_INVALIDA");
  const aviso = leerAviso(cuerpo);
  const db = await getPool().connect();
  let comprobante: string | null = null;
  let resultado: { intencion: string; estado: string; pago?: string };
  try {
    await db.query("BEGIN");
    const { rows: [i] } = await db.query<{ estado: string; importe: number; vence: Date; statement_id: string; merchant_id: string; operacion: string | null; pago: string | null }>(
      `SELECT state AS estado, amount_cents AS importe, expires_at AS vence, statement_id, merchant_id, provider_operation AS operacion, payment_id AS pago
       FROM payment_intents WHERE id=$1 FOR UPDATE`, [aviso.intencion]);
    if (!i) throw new ErrorGestion(404, "Intención de pago no encontrada.");
    if (i.estado !== "creada") {
      await db.query("COMMIT");
      if (i.estado === "vencida") throw new ErrorGestion(409, "La intención de pago venció.", "INTENCION_VENCIDA");
      return { intencion: aviso.intencion, estado: i.estado, ...(i.pago ? { pago: i.pago } : {}), repetido: true };
    }
    if (i.vence.getTime() < Date.now()) {
      await db.query("UPDATE payment_intents SET state='vencida', resolved_at=now() WHERE id=$1", [aviso.intencion]);
      await db.query("COMMIT");
      throw new ErrorGestion(409, "La intención de pago venció.", "INTENCION_VENCIDA");
    }
    if (aviso.importeCentimos !== i.importe) throw new ErrorGestion(400, "El importe del aviso no coincide con la intención.", "IMPORTE_DISTINTO");
    if (aviso.estado === "rechazado") {
      await db.query("UPDATE payment_intents SET state='rechazada', resolved_at=now(), provider_operation=$2 WHERE id=$1", [aviso.intencion, aviso.operacion]);
      resultado = { intencion: aviso.intencion, estado: "rechazada" };
    } else {
      await db.query("SELECT 1 FROM statements WHERE id=$1 FOR UPDATE", [i.statement_id]);
      const saldo = await saldoDe(db, i.statement_id);
      if (saldo !== i.importe) {
        await db.query("UPDATE payment_intents SET state='conflicto', resolved_at=now(), provider_operation=$2 WHERE id=$1", [aviso.intencion, aviso.operacion]);
        await auditar(db, SISTEMA, "pago_en_conflicto", "intencion_pago", aviso.intencion, i.merchant_id, null,
          { importeCentimos: i.importe, saldoCentimos: saldo, operacion: aviso.operacion }, "El saldo cambió antes del aviso; devolver el cobro.");
        resultado = { intencion: aviso.intencion, estado: "conflicto" };
      } else {
        const pago = randomUUID();
        await db.query(`INSERT INTO statement_payments(id,statement_id,amount_cents,method,reference,paid_on,created_by) VALUES($1,$2,$3,'pasarela',$4,$5,'pasarela')`,
          [pago, i.statement_id, i.importe, aviso.operacion, hoyLima()]);
        comprobante = await crearComprobantePago(db, pago, i.merchant_id, i.importe);
        await db.query("UPDATE payment_intents SET state='aprobada', resolved_at=now(), payment_id=$2, provider_operation=$3 WHERE id=$1",
          [aviso.intencion, pago, aviso.operacion]);
        await auditar(db, SISTEMA, "registrar_pago", "pago", pago, i.merchant_id, null,
          { estado: i.statement_id, importeCentimos: i.importe, medio: "pasarela", referencia: aviso.operacion, intencion: aviso.intencion });
        resultado = { intencion: aviso.intencion, estado: "aprobada", pago };
      }
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
  if (comprobante) await enviarPendientes([comprobante]);
  return resultado;
}

/** Intenciones recientes para administración; las de `conflicto` primero. */
export async function intencionesAdmin() {
  const { rows } = await getPool().query(`SELECT pi.id, m.name AS comercio, s.period AS periodo, pi.amount_cents AS "importeCentimos", pi.state AS estado,
      pi.provider_operation AS operacion, pi.created_at AS creada, pi.resolved_at AS resuelta
    FROM payment_intents pi JOIN merchants m ON m.id=pi.merchant_id JOIN statements s ON s.id=pi.statement_id
    ORDER BY (pi.state='conflicto') DESC, pi.created_at DESC LIMIT 50`);
  return { intenciones: rows };
}
