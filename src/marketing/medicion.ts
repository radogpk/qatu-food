import type { Pool, PoolClient } from "pg";
import { ahoraLima } from "../lib/reloj.ts";
import { fechaLimaStr } from "../tiempos/calculos.ts";

type Base = Pool | PoolClient;

export type TipoEntidadMedicion = "banner" | "coleccion" | "promo" | "envio_promo";
export type EventoMedicion = "impresion" | "toque" | "canje";

/**
 * Registra métricas agregadas por día sin guardar datos personales (ni teléfono, ni nombre, ni dirección).
 */
export async function registrarEventoMarketing(db: Base, params: {
  tipo: TipoEntidadMedicion;
  id: string;
  branchId?: string | null;
  evento: EventoMedicion;
  descuentoCentimos?: number;
  ahora?: Date;
}) {
  const day = fechaLimaStr(params.ahora ?? ahoraLima());
  const branchId = params.branchId ?? "";
  const imp = params.evento === "impresion" ? 1 : 0;
  const tap = params.evento === "toque" ? 1 : 0;
  const red = params.evento === "canje" ? 1 : 0;
  const desc = Math.max(0, Math.round(params.descuentoCentimos ?? 0));

  await db.query(
    `INSERT INTO marketing_metrics_daily(day, entity_type, entity_id, branch_id, impressions, taps, redemptions, attributed_orders, discount_cents)
     VALUES($1::date, $2, $3, $4, $5, $6, $7, $7, $8)
     ON CONFLICT (day, entity_type, entity_id, branch_id) DO UPDATE SET
       impressions = marketing_metrics_daily.impressions + EXCLUDED.impressions,
       taps = marketing_metrics_daily.taps + EXCLUDED.taps,
       redemptions = marketing_metrics_daily.redemptions + EXCLUDED.redemptions,
       attributed_orders = marketing_metrics_daily.attributed_orders + EXCLUDED.attributed_orders,
       discount_cents = marketing_metrics_daily.discount_cents + EXCLUDED.discount_cents`,
    [day, params.tipo, params.id, branchId, imp, tap, red, desc],
  );
}

export async function consultarMetricasMarketing(db: Base, params?: { branchId?: string; dias?: number; ahora?: Date }) {
  const dias = Math.max(1, Math.min(90, params?.dias ?? 30));
  const hasta = fechaLimaStr(params?.ahora ?? ahoraLima());
  const desde = fechaLimaStr(new Date((params?.ahora ?? ahoraLima()).getTime() - (dias - 1) * 86_400_000));

  const filtroSede = params?.branchId ? "AND branch_id = $3" : "";
  const args = params?.branchId ? [desde, hasta, params.branchId] : [desde, hasta];

  const { rows } = await db.query<{
    tipo: TipoEntidadMedicion;
    entidadId: string;
    branchId: string;
    impresiones: number;
    toques: number;
    canjes: number;
    pedidosAtribuidos: number;
    descuentoCentimos: number;
  }>(
    `SELECT entity_type AS tipo, entity_id AS "entidadId", branch_id AS "branchId",
            sum(impressions)::int AS impresiones,
            sum(taps)::int AS toques,
            sum(redemptions)::int AS canjes,
            sum(attributed_orders)::int AS "pedidosAtribuidos",
            sum(discount_cents)::int AS "descuentoCentimos"
       FROM marketing_metrics_daily
      WHERE day BETWEEN $1::date AND $2::date ${filtroSede}
      GROUP BY entity_type, entity_id, branch_id
      ORDER BY canjes DESC, toques DESC, impresiones DESC`,
    args,
  );

  const resumen = rows.reduce(
    (acc, r) => ({
      impresiones: acc.impresiones + r.impresiones,
      toques: acc.toques + r.toques,
      canjes: acc.canjes + r.canjes,
      pedidosAtribuidos: acc.pedidosAtribuidos + r.pedidosAtribuidos,
      descuentoCentimos: acc.descuentoCentimos + r.descuentoCentimos,
    }),
    { impresiones: 0, toques: 0, canjes: 0, pedidosAtribuidos: 0, descuentoCentimos: 0 },
  );

  return {
    desde,
    hasta,
    ...resumen,
    costoPorPedidoCentimos: resumen.pedidosAtribuidos > 0 ? Math.round(resumen.descuentoCentimos / resumen.pedidosAtribuidos) : 0,
    entidades: rows.map(r => ({
      ...r,
      costoPorPedidoCentimos: r.pedidosAtribuidos > 0 ? Math.round(r.descuentoCentimos / r.pedidosAtribuidos) : 0,
    })),
  };
}
