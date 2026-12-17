import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { auditar, enTransaccion, type Administrador } from "../admin/administracion";
import type { Personal } from "../gestion/modelo";
import { ErrorGestion } from "../gestion/sesion";
import { getPool } from "../lib/db";
import { comprobantesDePagos, crearComprobantePago, crearNotaCredito, enviarPendientes, type ComprobantePublico } from "../proveedores/comprobantes";
import { nombreProveedor, pasarelaSimuladaPermitida } from "../proveedores/proveedores";
import { ACOMPANAMIENTO_CENTIMOS, ACTIVACION_CENTIMOS, CUOTAS_PLAN, esPlan, TASAS_PLAN } from "../lib/planes";

// 022 · Planes y mensualidad. El administrador emite el estado de un mes cerrado (hora de Lima) y registra los pagos a mano.
const PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MEDIOS = ["efectivo", "yape", "plin", "transferencia"] as const; // «pasarela» solo lo registra el aviso de 024.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const hoyLima = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());

type FilaEstado = {
  id: string; comercio: string; nombre: string; periodo: string; plan: string; cuota: number; acompanamiento: number; comision: string;
  pedidos: number; cargos: number; total: string; emitido: Date; pagado: string;
};
type FilaPago = { id: string; estado: string; importe: number; medio: string; referencia: string; fecha: string; anulado: Date | null; motivo: string | null; registrado: string };

const SQL_ESTADOS = `SELECT s.id, s.merchant_id AS comercio, m.name AS nombre, s.period AS periodo, s.plan, s.fee_cents AS cuota,
    s.accompaniment_cents AS acompanamiento, s.commission_cents AS comision, s.marketplace_orders AS pedidos, s.charges_cents AS cargos,
    s.total_cents AS total, s.issued_at AS emitido,
    coalesce((SELECT sum(p.amount_cents) FROM statement_payments p WHERE p.statement_id=s.id AND p.voided_at IS NULL),0) AS pagado
  FROM statements s JOIN merchants m ON m.id=s.merchant_id`;

function presentar(f: FilaEstado, pagos: FilaPago[] = [], docs: ComprobantePublico[] = []) {
  const doc = (pago: string, nota: boolean) => docs.find(d => d.pago === pago && (d.tipo === "nota_credito") === nota) ?? null;
  const total = Number(f.total), pagado = Number(f.pagado), saldo = total - pagado;
  return {
    id: f.id, comercio: f.comercio, nombre: f.nombre, periodo: f.periodo, plan: f.plan, cuotaCentimos: f.cuota,
    acompanamientoCentimos: f.acompanamiento, comisionCentimos: Number(f.comision), pedidosVitrina: f.pedidos, cargosCentimos: f.cargos,
    totalCentimos: total, pagadoCentimos: pagado, saldoCentimos: saldo, situacion: saldo <= 0 ? "pagado" : pagado > 0 ? "parcial" : "pendiente",
    emitido: f.emitido,
    pagos: pagos.filter(p => p.estado === f.id).map(p => ({ id: p.id, importeCentimos: p.importe, medio: p.medio, referencia: p.referencia,
      fecha: p.fecha, anulado: p.anulado !== null, motivoAnulacion: p.motivo, registradoPor: p.registrado,
      comprobante: doc(p.id, false), notaCredito: doc(p.id, true) })),
  };
}

async function conPagos(db: PoolClient | ReturnType<typeof getPool>, filas: FilaEstado[]) {
  if (!filas.length) return [];
  const { rows } = await db.query<FilaPago>(`SELECT id, statement_id AS estado, amount_cents AS importe, method AS medio, reference AS referencia,
      to_char(paid_on,'YYYY-MM-DD') AS fecha, voided_at AS anulado, void_reason AS motivo, created_by AS registrado
    FROM statement_payments WHERE statement_id = ANY($1::uuid[]) ORDER BY created_at, id`, [filas.map(f => f.id)]);
  const docs = await comprobantesDePagos(db, rows.map(p => p.id));
  return filas.map(f => presentar(f, rows, docs));
}

async function comercioBloqueado(db: PoolClient, id: string) {
  const { rows: [m] } = await db.query<{ id: string; plan: string; accompaniment: boolean; alta: string }>(
    "SELECT id, plan, accompaniment, to_char(created_at AT TIME ZONE 'America/Lima','YYYY-MM') AS alta FROM merchants WHERE id=$1 FOR UPDATE", [id]);
  if (!m) throw new ErrorGestion(404, "Comercio no encontrado.");
  return m;
}

/** Activa o retira el acompañamiento mensual de un comercio. */
export async function cambiarAcompanamiento(admin: Administrador, comercio: string, datos: Record<string, unknown>) {
  if (typeof datos.activo !== "boolean") throw new ErrorGestion(400, "Indica si el acompañamiento queda activo.");
  const activo = datos.activo;
  return enTransaccion(async db => {
    const m = await comercioBloqueado(db, comercio);
    if (m.accompaniment !== activo) {
      await db.query("UPDATE merchants SET accompaniment=$2 WHERE id=$1", [comercio, activo]);
      await auditar(db, admin, activo ? "activar_acompanamiento" : "retirar_acompanamiento", "comercio", comercio, comercio,
        { acompanamiento: m.accompaniment }, { acompanamiento: activo });
    }
    return { comercio, acompanamiento: activo };
  });
}

/** Registra la activación delegada (S/ 149, una sola vez por comercio). Se factura en el siguiente estado emitido. */
export async function registrarActivacion(admin: Administrador, comercio: string) {
  return enTransaccion(async db => {
    await comercioBloqueado(db, comercio);
    const id = randomUUID();
    const { rowCount } = await db.query(`INSERT INTO merchant_charges(id,merchant_id,kind,amount_cents,created_by)
      VALUES($1,$2,'activacion',$3,$4) ON CONFLICT (merchant_id, kind) DO NOTHING`, [id, comercio, ACTIVACION_CENTIMOS, admin.login]);
    if (!rowCount) throw new ErrorGestion(409, "La activación de este comercio ya está registrada.", "ACTIVACION_YA_REGISTRADA");
    await auditar(db, admin, "registrar_activacion", "comercio", comercio, comercio, null, { importeCentimos: ACTIVACION_CENTIMOS });
    return { id, importeCentimos: ACTIVACION_CENTIMOS };
  });
}

/** Emite el estado de cuenta de un mes ya cerrado. Repetirlo devuelve el mismo estado sin duplicar cargos. */
export async function emitirEstado(admin: Administrador, datos: Record<string, unknown>) {
  const comercio = typeof datos.comercio === "string" ? datos.comercio : "";
  const periodo = typeof datos.periodo === "string" ? datos.periodo : "";
  if (!PERIODO.test(periodo)) throw new ErrorGestion(400, "Indica el mes como AAAA-MM.", "PERIODO_INVALIDO");
  if (periodo >= hoyLima().slice(0, 7)) throw new ErrorGestion(409, "Solo se emite el estado de un mes ya terminado.", "MES_ABIERTO");
  return enTransaccion(async db => {
    const m = await comercioBloqueado(db, comercio);
    if (periodo < m.alta) throw new ErrorGestion(409, "El comercio aún no estaba en la plataforma ese mes.", "ANTES_DEL_ALTA");
    const previo = await db.query<FilaEstado>(SQL_ESTADOS + " WHERE s.merchant_id=$1 AND s.period=$2", [comercio, periodo]);
    if (previo.rows[0]) return { nuevo: false, estado: (await conPagos(db, previo.rows))[0] };
    // Planes vigentes en algún momento del mes: el que regía al empezar y cada uno al que se cambió dentro del mes.
    // Se cobra la mayor cuota, para que un cambio justo antes de emitir no rebaje la mensualidad.
    const { rows: vigentes } = await db.query<{ plan: string }>(`WITH limites AS (
        SELECT (($2 || '-01')::date::timestamp AT TIME ZONE 'America/Lima') AS desde,
               ((($2 || '-01')::date + interval '1 month')::timestamp AT TIME ZONE 'America/Lima') AS hasta)
      SELECT coalesce(
          (SELECT p.plan_after FROM plan_changes p, limites l WHERE p.merchant_id=$1 AND p.changed_at < l.desde ORDER BY p.changed_at DESC, p.id DESC LIMIT 1),
          (SELECT p.plan_before FROM plan_changes p, limites l WHERE p.merchant_id=$1 AND p.changed_at >= l.desde ORDER BY p.changed_at, p.id LIMIT 1),
          $3) AS plan
      UNION
      SELECT p.plan_after FROM plan_changes p, limites l WHERE p.merchant_id=$1 AND p.changed_at >= l.desde AND p.changed_at < l.hasta`,
    [comercio, periodo, m.plan]);
    const planes = vigentes.map(v => v.plan).filter(esPlan);
    if (!planes.length) throw new ErrorGestion(409, "El comercio tiene un plan fuera del tarifario.", "PLAN_INVALIDO");
    const plan = planes.reduce((a, b) => (CUOTAS_PLAN[b] > CUOTAS_PLAN[a] ? b : a));
    // Misma regla que el reporte 019: ventas de vitrina cerradas en el mes, con la tasa congelada en cada pedido.
    const { rows: [v] } = await db.query<{ pedidos: string; comision: string }>(`WITH cierre AS (
        SELECT e.order_id, min(e.created_at) AS cerrado_en FROM order_events e WHERE e.status IN ('recogido','entregado') GROUP BY e.order_id)
      SELECT count(*) AS pedidos, coalesce(sum(round(o.total_cents::numeric * o.rate_bps / 10000)),0)::bigint AS comision
      FROM orders o JOIN cierre c ON c.order_id=o.id JOIN branches b ON b.id=o.branch_id
      WHERE b.merchant_id=$1 AND o.status IN ('recogido','entregado') AND o.origin='marketplace' AND o.external_attempt IS NULL
        AND (c.cerrado_en AT TIME ZONE 'America/Lima')::date >= ($2 || '-01')::date
        AND (c.cerrado_en AT TIME ZONE 'America/Lima')::date < (($2 || '-01')::date + interval '1 month')`, [comercio, periodo]);
    const id = randomUUID();
    const cuota = CUOTAS_PLAN[plan], acompanamiento = m.accompaniment ? ACOMPANAMIENTO_CENTIMOS : 0, comision = Number(v.comision);
    // Los cargos únicos se toman al emitir; la fila del estado se crea antes para poder enlazarlos.
    const { rows: [c] } = await db.query<{ cargos: string }>(
      "SELECT coalesce(sum(amount_cents),0) AS cargos FROM merchant_charges WHERE merchant_id=$1 AND statement_id IS NULL", [comercio]);
    const cargos = Number(c.cargos);
    await db.query(`INSERT INTO statements(id,merchant_id,period,plan,fee_cents,accompaniment_cents,commission_cents,marketplace_orders,charges_cents,total_cents,issued_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, comercio, periodo, plan, cuota, acompanamiento, comision, Number(v.pedidos), cargos, cuota + acompanamiento + comision + cargos, admin.login]);
    await db.query("UPDATE merchant_charges SET statement_id=$2 WHERE merchant_id=$1 AND statement_id IS NULL", [comercio, id]);
    await auditar(db, admin, "emitir_estado", "estado_cuenta", id, comercio, null,
      { periodo, plan, planesDelMes: planes, tasaPuntos: TASAS_PLAN[plan], totalCentimos: cuota + acompanamiento + comision + cargos });
    const { rows } = await db.query<FilaEstado>(SQL_ESTADOS + " WHERE s.id=$1", [id]);
    return { nuevo: true, estado: (await conPagos(db, rows))[0] };
  });
}

/** Estados de cuenta para la administración, con filtro opcional por comercio y mes. */
export async function estadosAdmin(parametros: URLSearchParams) {
  const comercio = parametros.get("comercio") || null, periodo = parametros.get("periodo") || null;
  if (periodo && !PERIODO.test(periodo)) throw new ErrorGestion(400, "Indica el mes como AAAA-MM.", "PERIODO_INVALIDO");
  const { rows } = await getPool().query<FilaEstado>(SQL_ESTADOS +
    " WHERE ($1::text IS NULL OR s.merchant_id=$1) AND ($2::text IS NULL OR s.period=$2) ORDER BY s.period DESC, m.name LIMIT 200", [comercio, periodo]);
  return {
    estados: await conPagos(getPool(), rows),
    comprobantesManual: nombreProveedor("comprobantes") === "manual",
  };
}

/** Registra un pago recibido; nunca por encima del saldo. */
export async function registrarPago(admin: Administrador, estado: string, datos: Record<string, unknown>) {
  if (!UUID.test(estado)) throw new ErrorGestion(404, "Estado de cuenta no encontrado.");
  const importe = datos.importeCentimos, medio = datos.medio, fecha = datos.fecha;
  const referencia = typeof datos.referencia === "string" ? datos.referencia.trim() : "";
  if (!Number.isInteger(importe) || (importe as number) < 1 || (importe as number) > 10_000_000) throw new ErrorGestion(400, "Escribe un importe válido.", "IMPORTE_INVALIDO");
  if (typeof medio !== "string" || !(MEDIOS as readonly string[]).includes(medio)) throw new ErrorGestion(400, "Elige el medio de pago.");
  if (referencia.length < 1 || referencia.length > 60) throw new ErrorGestion(400, "Escribe la referencia del pago (hasta 60 caracteres).");
  if (typeof fecha !== "string" || !FECHA.test(fecha) || Number.isNaN(Date.parse(fecha + "T00:00:00Z")) || fecha > hoyLima())
    throw new ErrorGestion(400, "Indica la fecha del pago, sin pasar de hoy.", "FECHA_INVALIDA");
  const { estado: idEstado, comprobante } = await enTransaccion(async db => {
    const { rows: [s] } = await db.query<{ merchant_id: string; total: string }>(
      "SELECT merchant_id, total_cents AS total FROM statements WHERE id=$1 FOR UPDATE", [estado]);
    if (!s) throw new ErrorGestion(404, "Estado de cuenta no encontrado.");
    const { rows: [p] } = await db.query<{ pagado: string }>(
      "SELECT coalesce(sum(amount_cents),0) AS pagado FROM statement_payments WHERE statement_id=$1 AND voided_at IS NULL", [estado]);
    const saldo = Number(s.total) - Number(p.pagado);
    if ((importe as number) > saldo) throw new ErrorGestion(409, `El pago supera el saldo de S/ ${(saldo / 100).toFixed(2)}.`, "PAGO_EXCEDE_SALDO");
    const id = randomUUID();
    await db.query(`INSERT INTO statement_payments(id,statement_id,amount_cents,method,reference,paid_on,created_by) VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [id, estado, importe, medio, referencia, fecha, admin.login]);
    await auditar(db, admin, "registrar_pago", "pago", id, s.merchant_id, null, { estado, importeCentimos: importe, medio, referencia, fecha });
    return { estado, comprobante: await crearComprobantePago(db, id, s.merchant_id, importe as number) };
  });
  await enviarPendientes([comprobante]);
  return estadoPorId(idEstado);
}

async function estadoPorId(id: string) {
  const pool = getPool();
  const { rows } = await pool.query<FilaEstado>(SQL_ESTADOS + " WHERE s.id=$1", [id]);
  return (await conPagos(pool, rows))[0];
}

/** Anula un pago mal registrado, con motivo. El saldo vuelve a abrirse. */
export async function anularPago(admin: Administrador, pago: string, datos: Record<string, unknown>) {
  if (!UUID.test(pago)) throw new ErrorGestion(404, "Pago no encontrado.");
  if (typeof datos.motivo !== "string" || datos.motivo.trim().length < 5 || datos.motivo.trim().length > 200)
    throw new ErrorGestion(400, "Escribe el motivo de 5 a 200 caracteres.");
  const motivo = datos.motivo.trim();
  const { estado: idEstado, nota } = await enTransaccion(async db => {
    const { rows: [p] } = await db.query<{ estado: string; merchant_id: string; importe: number; anulado: Date | null }>(
      `SELECT p.statement_id AS estado, s.merchant_id, p.amount_cents AS importe, p.voided_at AS anulado
       FROM statement_payments p JOIN statements s ON s.id=p.statement_id WHERE p.id=$1 FOR UPDATE OF p`, [pago]);
    if (!p) throw new ErrorGestion(404, "Pago no encontrado.");
    if (p.anulado) throw new ErrorGestion(409, "El pago ya estaba anulado.", "PAGO_ANULADO");
    await db.query("UPDATE statement_payments SET voided_at=now(), voided_by=$2, void_reason=$3 WHERE id=$1", [pago, admin.login, motivo]);
    await auditar(db, admin, "anular_pago", "pago", pago, p.merchant_id, { importeCentimos: p.importe }, { anulado: true }, motivo);
    return { estado: p.estado, nota: await crearNotaCredito(db, pago) };
  });
  await enviarPendientes([nota]);
  return estadoPorId(idEstado);
}

/** Plan y estados de cuenta del propio comercio. Solo el dueño. */
export async function planComercio(personal: Personal) {
  if (personal.rol !== "dueno") throw new ErrorGestion(403, "Solo el dueño ve el plan y los estados de cuenta.");
  const pool = getPool();
  const { rows: [m] } = await pool.query<{ plan: string; tasa: number; acompanamiento: boolean }>(
    "SELECT plan, rate_bps AS tasa, accompaniment AS acompanamiento FROM merchants WHERE id=$1", [personal.comercio]);
  if (!m) throw new ErrorGestion(404, "Comercio no encontrado.");
  const { rows } = await pool.query<FilaEstado>(SQL_ESTADOS + " WHERE s.merchant_id=$1 ORDER BY s.period DESC LIMIT 24", [personal.comercio]);
  return {
    plan: m.plan, tasaPuntos: m.tasa, cuotaCentimos: esPlan(m.plan) ? CUOTAS_PLAN[m.plan] : null,
    acompanamiento: m.acompanamiento, acompanamientoCentimos: ACOMPANAMIENTO_CENTIMOS,
    pagosEnLinea: pasarelaSimuladaPermitida(),
    estados: (await conPagos(pool, rows)).map(({ pagos, ...e }) => ({ ...e, pagos: pagos.filter(p => !p.anulado).map(({ registradoPor: _r, comprobante, ...p }) =>
      ({ ...p, comprobante: comprobante && { numero: comprobante.numero, numeroManual: comprobante.numeroManual ?? null, tipo: comprobante.tipo, estado: comprobante.estado, simulado: comprobante.simulado } })) })),
  };
}
