import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { fechaLimaStr, horaLimaStr } from "../tiempos/calculos.ts";

type Base = Pool | PoolClient;

export type Promocion = {
  id: string;
  nombre: string;
  pagador: "local" | "plataforma" | "cofinanciada";
  branchId: string | null;
  porcentajeLocal: number;
  tipo: "porcentaje" | "dos_por_uno" | "envio_gratis";
  descuentoPct: number;
  minimoCentimos: number;
  productIds: string[];
  iniciaEn: string;
  terminaEn: string;
  horaInicio: number | null;
  horaFin: number | null;
  activo: boolean;
};

export type ResultadoPromoCarrito = {
  promoId: string;
  nombre: string;
  pagador: "local" | "plataforma" | "cofinanciada";
  tipo: "porcentaje" | "dos_por_uno" | "envio_gratis";
  descuentoProductosCentimos: number;
  descuentoEnvioCentimos: number;
  localCentimos: number;
  plataformaCentimos: number;
};

export function mesActualLima(ahora = ahoraLima()): string {
  return fechaLimaStr(ahora).slice(0, 7);
}

export async function estadoPresupuestoMensual(db: Base, ahora = ahoraLima()) {
  const mes = mesActualLima(ahora);
  await db.query(
    "INSERT INTO marketing_budgets(month, cap_cents, spent_cents) VALUES($1, 500000, 0) ON CONFLICT (month) DO NOTHING",
    [mes],
  );
  const { rows: [b] } = await db.query<{
    month: string; cap_cents: number; spent_cents: number; alert_80_sent_at: string | null; cutoff_100_sent_at: string | null;
  }>("SELECT month, cap_cents, spent_cents, alert_80_sent_at::text, cutoff_100_sent_at::text FROM marketing_budgets WHERE month=$1", [mes]);
  const topeCentimos = b?.cap_cents ?? 500000;
  const gastadoCentimos = b?.spent_cents ?? 0;
  const porcentaje = topeCentimos > 0 ? Math.min(100, Math.round((gastadoCentimos * 100) / topeCentimos)) : 100;
  return {
    mes,
    topeCentimos,
    gastadoCentimos,
    disponibleCentimos: Math.max(0, topeCentimos - gastadoCentimos),
    porcentaje,
    alerta80: topeCentimos === 0 || gastadoCentimos >= Math.floor(topeCentimos * 0.8),
    cortado100: gastadoCentimos >= topeCentimos,
    alerta80En: b?.alert_80_sent_at ?? null,
    corte100En: b?.cutoff_100_sent_at ?? null,
  };
}

export async function actualizarPresupuestoAdmin(db: Base, params: { mes?: string; topeCentimos: number; ahora?: Date }) {
  const mes = params.mes?.trim() || mesActualLima(params.ahora ?? ahoraLima());
  if (!/^\d{4}-\d{2}$/.test(mes) || !Number.isInteger(params.topeCentimos) || params.topeCentimos < 0) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Mes o tope mensual inválido.");
  }
  await db.query(
    `INSERT INTO marketing_budgets(month, cap_cents, spent_cents, updated_at)
     VALUES($1, $2, 0, now())
     ON CONFLICT (month) DO UPDATE SET cap_cents=$2, updated_at=now()`,
    [mes, params.topeCentimos],
  );
  return estadoPresupuestoMensual(db, params.ahora ?? ahoraLima());
}

/**
 * Registra gasto promocional de la plataforma con bloqueo asesor por mes para impedir superar el tope bajo concurrencia.
 */
export async function registrarGastoPresupuesto(
  client: PoolClient,
  params: {
    fuente: "envio_gratis" | "cupon" | "cofinanciada" | "promo_plataforma" | "referido" | "ajuste";
    centimos: number;
    orderId?: string | null;
    intento: string;
    exigirCupo?: boolean;
    ahora?: Date;
  },
): Promise<{ aplicado: boolean; agotado: boolean; alerta80: boolean }> {
  if (params.centimos <= 0) return { aplicado: true, agotado: false, alerta80: false };
  const ahora = params.ahora ?? ahoraLima();
  const mes = mesActualLima(ahora);
  await client.query("SELECT pg_advisory_xact_lock(hashtext('mkt_budget:' || $1))", [mes]);
  await client.query(
    "INSERT INTO marketing_budgets(month, cap_cents, spent_cents) VALUES($1, 500000, 0) ON CONFLICT (month) DO NOTHING",
    [mes],
  );

  const previo = await client.query("SELECT 1 FROM marketing_budget_ledger WHERE attempt=$1", [params.intento]);
  if (previo.rowCount) {
    const est = await estadoPresupuestoMensual(client, ahora);
    return { aplicado: true, agotado: est.cortado100, alerta80: est.alerta80 };
  }

  const { rows: [b] } = await client.query<{ cap_cents: number; spent_cents: number }>(
    "SELECT cap_cents, spent_cents FROM marketing_budgets WHERE month=$1",
    [mes],
  );
  const cap = b?.cap_cents ?? 0;
  const spent = b?.spent_cents ?? 0;
  if (params.exigirCupo && spent + params.centimos > cap) {
    return { aplicado: false, agotado: true, alerta80: true };
  }

  await client.query(
    `INSERT INTO marketing_budget_ledger(month, source, order_id, amount_cents, attempt, created_at)
     VALUES($1, $2, $3, $4, $5, $6)`,
    [mes, params.fuente, params.orderId ?? null, params.centimos, params.intento, ahora.toISOString()],
  );
  const nuevoSpent = spent + params.centimos;
  const alerta80 = cap === 0 || nuevoSpent >= Math.floor(cap * 0.8);
  const agotado = nuevoSpent >= cap;

  await client.query(
    `UPDATE marketing_budgets
        SET spent_cents = $2,
            alert_80_sent_at = CASE WHEN $3 AND alert_80_sent_at IS NULL THEN $5::timestamptz ELSE alert_80_sent_at END,
            cutoff_100_sent_at = CASE WHEN $4 AND cutoff_100_sent_at IS NULL THEN $5::timestamptz ELSE cutoff_100_sent_at END,
            updated_at = $5::timestamptz
      WHERE month = $1`,
    [mes, nuevoSpent, alerta80, agotado, ahora.toISOString()],
  );
  return { aplicado: true, agotado, alerta80 };
}

/**
 * 035 A3 · Libera de forma idempotente el presupuesto mensual cuando un pedido se cancela, rechaza, vence o devuelve.
 * Recalcula alerta 80% y corte 100% en el mes del gasto original.
 */
export async function liberarGastoPresupuesto(
  client: PoolClient,
  params: {
    fuente: "envio_gratis" | "cupon" | "cofinanciada" | "promo_plataforma" | "referido";
    orderId: string;
    centimos?: number;
    ahora?: Date;
  },
): Promise<{ liberado: boolean; montoLiberado: number }> {
  const { rows: [orig] } = await client.query<{ month: string; amount_cents: number }>(
    `SELECT month, amount_cents FROM marketing_budget_ledger
      WHERE order_id=$1 AND source=$2 AND amount_cents > 0
      ORDER BY created_at ASC LIMIT 1`,
    [params.orderId, params.fuente],
  );
  if (!orig) return { liberado: false, montoLiberado: 0 };

  const intento = `liberar:${params.fuente}:${params.orderId}`;
  await client.query("SELECT pg_advisory_xact_lock(hashtext('mkt_budget:' || $1))", [orig.month]);

  const dup = await client.query("SELECT 1 FROM marketing_budget_ledger WHERE attempt=$1", [intento]);
  if (dup.rowCount) return { liberado: false, montoLiberado: 0 };

  const montoLiberar = params.centimos != null
    ? Math.min(orig.amount_cents, Math.max(0, Math.round(params.centimos)))
    : orig.amount_cents;
  if (montoLiberar <= 0) return { liberado: false, montoLiberado: 0 };

  const ahora = (params.ahora ?? ahoraLima()).toISOString();
  await client.query(
    `INSERT INTO marketing_budget_ledger(month, source, order_id, amount_cents, attempt, created_at)
     VALUES($1, $2, $3, $4, $5, $6)`,
    [orig.month, params.fuente, params.orderId, -montoLiberar, intento, ahora],
  );

  await client.query(
    `UPDATE marketing_budgets
        SET spent_cents = GREATEST(0, spent_cents - $2),
            cutoff_100_sent_at = CASE WHEN GREATEST(0, spent_cents - $2) < cap_cents THEN NULL ELSE cutoff_100_sent_at END,
            alert_80_sent_at = CASE WHEN GREATEST(0, spent_cents - $2) < floor(cap_cents * 0.8) THEN NULL ELSE alert_80_sent_at END,
            updated_at = $3::timestamptz
      WHERE month = $1`,
    [orig.month, montoLiberar, ahora],
  );
  return { liberado: true, montoLiberado: montoLiberar };
}

/**
 * Libera todos los gastos promocionales de plataforma asociados a un pedido (promo, envío gratis y referido).
 */
export async function liberarPresupuestosPedido(
  client: PoolClient,
  orderId: string,
  proporcion = 1,
  ahora = ahoraLima(),
) {
  const { rows: origs } = await client.query<{
    source: "envio_gratis" | "cupon" | "cofinanciada" | "promo_plataforma" | "referido";
    amount_cents: number;
  }>(
    `SELECT source, amount_cents FROM marketing_budget_ledger
      WHERE order_id=$1 AND amount_cents > 0`,
    [orderId],
  );
  let total = 0;
  for (const row of origs) {
    const monto = proporcion >= 1 ? row.amount_cents : Math.round(row.amount_cents * proporcion);
    const r = await liberarGastoPresupuesto(client, { fuente: row.source, orderId, centimos: monto, ahora });
    total += r.montoLiberado;
  }
  return { totalLiberado: total };
}

function dentroDeHorario(horaActual: number, inicio: number | null, fin: number | null): boolean {
  if (inicio == null || fin == null) return true;
  if (inicio <= fin) return horaActual >= inicio && horaActual < fin;
  return horaActual >= inicio || horaActual < fin;
}

export async function listarPromocionesVigentes(
  db: Base,
  params?: { branchId?: string | null; ahora?: Date; incluirPlataformaSiAgotado?: boolean },
): Promise<Promocion[]> {
  const ahora = params?.ahora ?? ahoraLima();
  const presupuesto = await estadoPresupuestoMensual(db, ahora);
  const ocultarPlataforma = !params?.incluirPlataformaSiAgotado && presupuesto.cortado100;
  const horaActual = Number(horaLimaStr(ahora).split(":")[0]);

  const { rows } = await db.query<{
    id: string;
    nombre: string;
    pagador: Promocion["pagador"];
    branchId: string | null;
    porcentajeLocal: number;
    tipo: Promocion["tipo"];
    descuentoPct: number;
    minimoCentimos: number;
    productIds: string[];
    iniciaEn: string;
    terminaEn: string;
    horaInicio: number | null;
    horaFin: number | null;
    activo: boolean;
  }>(
    `SELECT id, name AS nombre, payer AS pagador, branch_id AS "branchId", local_share_pct AS "porcentajeLocal",
            kind AS tipo, discount_pct AS "descuentoPct", min_order_cents AS "minimoCentimos",
            product_ids AS "productIds", starts_at::text AS "iniciaEn", ends_at::text AS "terminaEn",
            start_hour AS "horaInicio", end_hour AS "horaFin", active AS activo
       FROM marketing_promotions
      WHERE active = true
        AND starts_at <= $1::timestamptz
        AND ends_at >= $1::timestamptz
        AND ($2::text IS NULL OR branch_id IS NULL OR branch_id = $2)
        AND ($3::boolean = false OR payer = 'local')
      ORDER BY created_at DESC`,
    [ahora.toISOString(), params?.branchId ?? null, ocultarPlataforma],
  );

  return rows.filter(r => dentroDeHorario(horaActual, r.horaInicio, r.horaFin));
}

export async function evaluarPromocionesCarrito(
  db: Base,
  params: {
    branchId: string;
    items: Array<{ productId: string; quantity: number; unitCents: number }>;
    envioCentimos: number;
    ahora?: Date;
  },
): Promise<ResultadoPromoCarrito | null> {
  const ahora = params.ahora ?? ahoraLima();
  const promos = await listarPromocionesVigentes(db, { branchId: params.branchId, ahora });
  if (!promos.length) return null;

  const bruto = params.items.reduce((s, it) => s + it.unitCents * it.quantity, 0);
  let mejor: ResultadoPromoCarrito | null = null;

  for (const p of promos) {
    if (bruto < p.minimoCentimos) continue;
    let descProd = 0;
    let descEnvio = 0;
    const setIds = new Set(Array.isArray(p.productIds) ? p.productIds : []);

    if (p.tipo === "porcentaje") {
      const base = params.items
        .filter(it => !setIds.size || setIds.has(it.productId))
        .reduce((s, it) => s + it.unitCents * it.quantity, 0);
      descProd = Math.min(bruto, Math.round((base * p.descuentoPct) / 100));
    } else if (p.tipo === "dos_por_uno") {
      descProd = params.items
        .filter(it => (!setIds.size || setIds.has(it.productId)) && it.quantity >= 2)
        .reduce((s, it) => s + Math.floor(it.quantity / 2) * it.unitCents, 0);
      descProd = Math.min(bruto, descProd);
    } else if (p.tipo === "envio_gratis") {
      descEnvio = Math.max(0, params.envioCentimos);
    }

    const totalDesc = descProd + descEnvio;
    if (totalDesc <= 0) continue;

    const mejorTotal = mejor ? mejor.descuentoProductosCentimos + mejor.descuentoEnvioCentimos : 0;
    if (totalDesc > mejorTotal) {
      const pctLocal = p.pagador === "local" ? 100 : p.pagador === "plataforma" ? 0 : p.porcentajeLocal;
      const localCentimos = Math.round((totalDesc * pctLocal) / 100);
      const plataformaCentimos = totalDesc - localCentimos;
      mejor = {
        promoId: p.id,
        nombre: p.nombre,
        pagador: p.pagador,
        tipo: p.tipo,
        descuentoProductosCentimos: descProd,
        descuentoEnvioCentimos: descEnvio,
        localCentimos,
        plataformaCentimos,
      };
    }
  }
  return mejor;
}

export async function listarPromocionesPorSede(db: Base, branchId: string) {
  const { rows } = await db.query(
    `SELECT id, name AS nombre, payer AS pagador, branch_id AS "branchId", local_share_pct AS "porcentajeLocal",
            kind AS tipo, discount_pct AS "descuentoPct", min_order_cents AS "minimoCentimos",
            product_ids AS "productIds", starts_at AS "iniciaEn", ends_at AS "terminaEn",
            start_hour AS "horaInicio", end_hour AS "horaFin", active AS activo
       FROM marketing_promotions
      WHERE branch_id=$1
      ORDER BY created_at DESC`,
    [branchId],
  );
  return rows;
}

export async function listarPromocionesAdmin(db: Base) {
  const { rows } = await db.query(
    `SELECT p.id, p.name AS nombre, p.payer AS pagador, p.branch_id AS "branchId",
            m.name AS "nombreComercio", p.local_share_pct AS "porcentajeLocal",
            p.kind AS tipo, p.discount_pct AS "descuentoPct", p.min_order_cents AS "minimoCentimos",
            p.product_ids AS "productIds", p.starts_at AS "iniciaEn", p.ends_at AS "terminaEn",
            p.start_hour AS "horaInicio", p.end_hour AS "horaFin", p.active AS activo
       FROM marketing_promotions p
       LEFT JOIN branches b ON b.id=p.branch_id
       LEFT JOIN merchants m ON m.id=b.merchant_id
      ORDER BY p.created_at DESC`,
  );
  return rows;
}

export async function guardarPromocion(
  db: Base,
  datos: Record<string, unknown>,
  sedeLocalId?: string | null,
) {
  const id = typeof datos.id === "string" && datos.id.trim() ? datos.id.trim() : null;
  if (id && sedeLocalId) {
    const { rows: [ex] } = await db.query<{ branch_id: string | null; payer: string }>(
      "SELECT branch_id, payer FROM marketing_promotions WHERE id=$1",
      [id],
    );
    if (!ex) throw new PurchaseError(404, "NO_ENCONTRADO", "Promoción no encontrada.");
    if (ex.branch_id !== sedeLocalId || ex.payer !== "local") {
      throw new PurchaseError(403, "SIN_PERMISO", "No puedes editar promociones de otro local o de la plataforma.");
    }
  }

  const pagador = sedeLocalId
    ? "local"
    : ["local", "plataforma", "cofinanciada"].includes(String(datos.pagador ?? ""))
      ? (String(datos.pagador) as Promocion["pagador"])
      : "plataforma";

  if (sedeLocalId && datos.branchId && String(datos.branchId) !== sedeLocalId) {
    throw new PurchaseError(403, "SIN_PERMISO", "No puedes crear promociones para otra sede.");
  }

  const branchId = sedeLocalId
    ? sedeLocalId
    : typeof datos.branchId === "string" && datos.branchId.trim()
      ? datos.branchId.trim()
      : null;

  if ((pagador === "local" || pagador === "cofinanciada") && !branchId) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige una sede para la promoción.");
  }

  const porcentajeLocal = pagador === "local"
    ? 100
    : pagador === "plataforma"
      ? 0
      : Math.max(1, Math.min(99, Math.round(Number(datos.porcentajeLocal ?? 50) || 50)));

  const nombre = String(datos.nombre ?? "").trim().slice(0, 90);
  const tipo = ["porcentaje", "dos_por_uno", "envio_gratis"].includes(String(datos.tipo ?? ""))
    ? (String(datos.tipo) as Promocion["tipo"])
    : "porcentaje";
  const descuentoPct = tipo === "porcentaje"
    ? Math.max(5, Math.min(50, Math.round(Number(datos.descuentoPct ?? 10) || 10)))
    : 0;
  const minimoCentimos = Math.max(0, Math.round(Number(datos.minimoCentimos ?? 0) || 0));
  const productIds = Array.isArray(datos.productIds)
    ? datos.productIds.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    : [];
  const iniciaEn = new Date(String(datos.iniciaEn ?? ""));
  const terminaEn = new Date(String(datos.terminaEn ?? ""));
  const horaInicio = datos.horaInicio !== undefined && datos.horaInicio !== null && datos.horaInicio !== ""
    ? Math.max(0, Math.min(23, Math.round(Number(datos.horaInicio))))
    : null;
  const horaFin = datos.horaFin !== undefined && datos.horaFin !== null && datos.horaFin !== ""
    ? Math.max(0, Math.min(23, Math.round(Number(datos.horaFin))))
    : null;
  const activo = datos.activo !== false;

  if (!nombre) throw new PurchaseError(400, "DATOS_INVALIDOS", "Nombre de promoción obligatorio.");
  if (Number.isNaN(iniciaEn.getTime()) || Number.isNaN(terminaEn.getTime()) || terminaEn <= iniciaEn) {
    throw new PurchaseError(400, "FECHAS_INVALIDAS", "Las fechas de la promoción no son válidas.");
  }

  if (id) {
    const { rows: [u] } = await db.query<{ id: string }>(
      `UPDATE marketing_promotions
          SET name=$2, payer=$3, branch_id=$4, local_share_pct=$5, kind=$6, discount_pct=$7,
              min_order_cents=$8, product_ids=$9::jsonb, starts_at=$10::timestamptz, ends_at=$11::timestamptz,
              start_hour=$12, end_hour=$13, active=$14
        WHERE id=$1 RETURNING id`,
      [id, nombre, pagador, branchId, porcentajeLocal, tipo, descuentoPct, minimoCentimos, JSON.stringify(productIds), iniciaEn.toISOString(), terminaEn.toISOString(), horaInicio, horaFin, activo],
    );
    return { id: u.id };
  }

  const { rows: [c] } = await db.query<{ id: string }>(
    `INSERT INTO marketing_promotions(name, payer, branch_id, local_share_pct, kind, discount_pct, min_order_cents, product_ids, starts_at, ends_at, start_hour, end_hour, active)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::timestamptz,$10::timestamptz,$11,$12,$13)
     RETURNING id`,
    [nombre, pagador, branchId, porcentajeLocal, tipo, descuentoPct, minimoCentimos, JSON.stringify(productIds), iniciaEn.toISOString(), terminaEn.toISOString(), horaInicio, horaFin, activo],
  );
  return { id: c.id };
}
