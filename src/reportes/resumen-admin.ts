import type { Pool } from "pg";

/** 028 · Indicadores del día (hora de Lima) para la portada de /admin. Solo cifras agregadas, sin datos de compradores. */
export async function resumenAdmin(pool: Pool) {
  const hoy = "(now() AT TIME ZONE 'America/Lima')::date";
  const [pedidos, semana, comercios, reparto, envios, promo, libro] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status IN ('recibido','confirmado','en preparación','listo'))::int AS "enCurso",
        count(*) FILTER (WHERE status='recibido')::int AS "porAceptar",
        count(*) FILTER (WHERE status IN ('recogido','entregado'))::int AS cerrados,
        count(*) FILTER (WHERE status IN ('rechazado','cancelado'))::int AS cancelados,
        coalesce(sum(total_cents) FILTER (WHERE status NOT IN ('rechazado','cancelado')),0)::int AS "ventasCentimos",
        coalesce(sum((total_cents::bigint*rate_bps+5000)/10000) FILTER (WHERE status IN ('recogido','entregado')),0)::int AS "comisionCentimos"
      FROM orders WHERE (created_at AT TIME ZONE 'America/Lima')::date=${hoy}`),
    pool.query(`SELECT to_char(d,'YYYY-MM-DD') AS fecha, coalesce(sum(o.total_cents) FILTER (WHERE o.status NOT IN ('rechazado','cancelado')),0)::int AS "ventasCentimos",
        count(o.id) FILTER (WHERE o.status NOT IN ('rechazado','cancelado'))::int AS pedidos
      FROM generate_series(${hoy} - 6, ${hoy}, interval '1 day') AS d
      LEFT JOIN orders o ON (o.created_at AT TIME ZONE 'America/Lima')::date=d::date GROUP BY d ORDER BY d`),
    pool.query(`SELECT count(*) FILTER (WHERE published)::int AS publicados, count(*)::int AS total,
        (SELECT count(*)::int FROM branches) AS sedes FROM merchants`),
    pool.query(`SELECT count(*) FILTER (WHERE active)::int AS aliados, count(*) FILTER (WHERE active AND on_shift)::int AS "enTurno",
        (SELECT count(*)::int FROM delivery_trips WHERE state IN ('solicitado','aceptado','retirado')) AS "viajesEnCurso",
        (SELECT count(*)::int FROM delivery_trips WHERE state='entregado' AND (delivered_at AT TIME ZONE 'America/Lima')::date=${hoy}) AS "entregadosHoy"
      FROM delivery_carriers`),
    pool.query(`SELECT count(*) FILTER (WHERE (created_at AT TIME ZONE 'America/Lima')::date=${hoy})::int AS hoy,
        count(*) FILTER (WHERE state IN ('solicitado','aceptado','recogido'))::int AS "enCurso" FROM parcels`),
    pool.query(`SELECT coalesce(sum(promo_cents),0)::int AS centimos FROM delivery_trips
      WHERE promo_cents > 0 AND state NOT IN ('cancelado','rechazado') AND (created_at AT TIME ZONE 'America/Lima')::date=${hoy}`),
    pool.query(`SELECT count(*) FILTER (WHERE respuesta IS NULL)::int AS abiertas FROM complaints`),
  ]);
  return { pedidos: pedidos.rows[0], semana: semana.rows, comercios: comercios.rows[0], reparto: reparto.rows[0],
    envios: envios.rows[0], envioGratisHoyCentimos: promo.rows[0].centimos as number, reclamacionesAbiertas: libro.rows[0].abiertas as number };
}
