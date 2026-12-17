import type { Pool, PoolClient } from "pg";
import { estadoPresupuestoMensual } from "../marketing/promociones.ts";

// 027 · Envío gratis como promoción de la plataforma. Qatu Food paga el envío (total o hasta un tope por pedido):
// el comprador paga menos, el aliado cobra su tarifa completa y el comercio no cambia. Opcional: zona, fechas,
// pedido mínimo (productos, después del cupón) y presupuesto total.

type Base = Pool | PoolClient;
export type PromocionAplicada = { id: string; nombre: string; centimos: number };
export const ESTADOS_SIN_COSTO = "('cancelado','rechazado')";

/**
 * Promoción que corresponde a una entrega. Con `bloquear`, toma la fila de la promoción para que dos confirmaciones
 * simultáneas no superen el presupuesto (se usa dentro de la transacción que crea el viaje).
 */
export async function promocionAplicable(base: Base, d: { zona: string; fecha: string; productosCentimos: number; envioCentimos: number },
  bloquear = false): Promise<PromocionAplicada | null> {
  if (d.envioCentimos <= 0) return null;
  const pres = await estadoPresupuestoMensual(base);
  if (pres.cortado100) return null;
  const { rows } = await base.query(`SELECT id::text, name AS nombre, max_per_order_cents AS tope, budget_cents AS presupuesto
      FROM delivery_promotions
     WHERE active AND $1::date BETWEEN starts_on AND ends_on AND (zone IS NULL OR zone=$2) AND min_order_cents <= $3
     ORDER BY (zone IS NULL), id ${bloquear ? "FOR UPDATE" : ""}`, [d.fecha, d.zona, d.productosCentimos]);
  for (const p of rows as { id: string; nombre: string; tope: number | null; presupuesto: number | null }[]) {
    let centimos = Math.min(d.envioCentimos, p.tope ?? d.envioCentimos);
    if (p.presupuesto !== null) {
      const { rows: [u] } = await base.query(`SELECT coalesce(sum(promo_cents),0)::int AS usado FROM delivery_trips
        WHERE promo_id=$1 AND state NOT IN ${ESTADOS_SIN_COSTO}`, [p.id]);
      centimos = Math.min(centimos, p.presupuesto - u.usado);
    }
    if (centimos > 0) return { id: p.id, nombre: p.nombre, centimos };
  }
  return null;
}

/** Promociones vigentes hoy, para la portada (sin presupuesto ni uso). */
export async function promocionesVigentes(base: Base) {
  const pres = await estadoPresupuestoMensual(base);
  if (pres.cortado100) return [];
  const { rows } = await base.query(`SELECT id::text, name AS nombre, zone AS zona, to_char(ends_on,'YYYY-MM-DD') AS hasta,
      min_order_cents AS "minimoCentimos", max_per_order_cents AS "topeCentimos"
    FROM delivery_promotions WHERE active AND (now() AT TIME ZONE 'America/Lima')::date BETWEEN starts_on AND ends_on
      AND (budget_cents IS NULL OR budget_cents > (SELECT coalesce(sum(promo_cents),0) FROM delivery_trips t
        WHERE t.promo_id=delivery_promotions.id AND t.state NOT IN ${ESTADOS_SIN_COSTO}))
    ORDER BY ends_on, id LIMIT 5`);
  return rows as { id: string; nombre: string; zona: string | null; hasta: string; minimoCentimos: number; topeCentimos: number | null }[];
}
