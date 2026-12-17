import type { Pool, PoolClient } from "pg";
import { encolarTrabajo } from "../cola/cola.ts";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ofrecer } from "../despacho/asignacion.ts";
import { obtenerRequestIdActual } from "../lib/apagado.ts";
import { registrarErrorSaturacion } from "../lib/metricas.ts";
import { registrarEvento } from "../lib/registro.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { calcularRuta } from "../mapa/rutas.ts";
import { calcularPreparacionMin, calcularRangoEta } from "./calculos.ts";

export async function estadoOperativoSede(db: Pool | PoolClient, branchId: string) {
  const { rows: [b] } = await db.query<{
    id: string; name: string; prepMinutes: number; capacityActive: number; slotCapacity: number;
    busyExtraMinutes: number; busyUntil: string | null; autoBusyExtraMinutes: number;
    paused: boolean; pausedUntil: string | null; pauseKind: string | null; pauseReason: string;
    consecutiveExpired: number;
  }>(
    `SELECT b.id, b.name, m.prep_minutes AS "prepMinutes", b.capacity_active AS "capacityActive",
            b.slot_capacity AS "slotCapacity", b.busy_extra_minutes AS "busyExtraMinutes",
            b.busy_until AS "busyUntil", b.auto_busy_extra_minutes AS "autoBusyExtraMinutes",
            b.orders_paused AS paused, b.paused_until AS "pausedUntil",
            b.pause_kind AS "pauseKind", coalesce(b.pause_reason, '') AS "pauseReason",
            b.consecutive_expired AS "consecutiveExpired"
       FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1`,
    [branchId],
  );
  if (!b) throw new PurchaseError(404, "SEDE_DESCONOCIDA", "Sede no encontrada.");
  const { rows: [cnt] } = await db.query<{ activos: number }>(
    "SELECT count(*)::int AS activos FROM orders WHERE branch_id=$1 AND status IN ('recibido','confirmado','en preparación','listo')",
    [branchId],
  );
  const { rows: historial } = await db.query(
    `SELECT id, kind AS tipo, extra_minutes AS "minutosExtra", reason AS motivo, actor,
            until_at AS "hastaEn", created_at AS "creadoEn"
       FROM branch_status_events WHERE branch_id=$1 ORDER BY created_at DESC LIMIT 20`,
    [branchId],
  );
  const prepEfectivoMin = calcularPreparacionMin({
    basePrepMin: b.prepMinutes,
    busyExtraMin: b.busyExtraMinutes,
    autoBusyExtraMin: b.autoBusyExtraMinutes,
  });
  return {
    ...b,
    activosSinRecoger: cnt?.activos ?? 0,
    altaDemanda: b.busyExtraMinutes + b.autoBusyExtraMinutes > 0,
    prepEfectivoMin,
    historial,
  };
}

export async function activarModoOcupado(
  pool: Pool,
  branchId: string,
  actor: string,
  extraMin: 0 | 10 | 20 | 30,
  duracionMin?: 30 | 60 | 90 | null,
) {
  if (![0, 10, 20, 30].includes(extraMin)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El tiempo extra debe ser 0, 10, 20 o 30 minutos.");
  }
  const ahora = ahoraLima();
  const hasta = extraMin > 0 && duracionMin ? new Date(ahora.getTime() + duracionMin * 60_000) : null;
  await pool.query(
    "UPDATE branches SET busy_extra_minutes=$2, busy_until=$3 WHERE id=$1",
    [branchId, extraMin, hasta ? hasta.toISOString() : null],
  );
  await pool.query(
    `INSERT INTO branch_status_events(branch_id, kind, extra_minutes, reason, actor, until_at, created_at)
     VALUES($1, $2, $3, $4, $5, $6, $7)`,
    [
      branchId,
      extraMin > 0 ? "ocupado_manual" : "ocupado_fin",
      extraMin,
      extraMin > 0 ? `Modo ocupado +${extraMin} min` : "Modo ocupado desactivado",
      actor,
      hasta ? hasta.toISOString() : null,
      ahora.toISOString(),
    ],
  );
  return estadoOperativoSede(pool, branchId);
}

export async function pausarSedeConDuracion(
  pool: Pool,
  branchId: string,
  actor: string,
  datos: { pausar: boolean; duracionMin?: number | "dia"; motivo?: string; kind?: "manual" | "saturacion" | "sin_respuesta" },
) {
  const ahora = ahoraLima();
  if (!datos.pausar) {
    await pool.query(
      "UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, pause_reason='', consecutive_expired=0 WHERE id=$1",
      [branchId],
    );
    await pool.query(
      "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'reanudado', 'Sede reanudada', $2, $3)",
      [branchId, actor, ahora.toISOString()],
    );
    return estadoOperativoSede(pool, branchId);
  }

  let hasta: Date;
  if (datos.duracionMin === "dia" || datos.duracionMin == null) {
    const fin = new Date(ahora);
    fin.setHours(23, 59, 0, 0);
    hasta = fin.getTime() > ahora.getTime() ? fin : new Date(ahora.getTime() + 60 * 60_000);
  } else {
    const mins = Math.max(5, Math.min(720, Math.round(Number(datos.duracionMin))));
    hasta = new Date(ahora.getTime() + mins * 60_000);
  }
  const kind = datos.kind ?? "manual";
  const motivo = (datos.motivo ?? "").trim().slice(0, 160) || "Cerrado temporalmente";
  await pool.query(
    "UPDATE branches SET orders_paused=true, paused_until=$2, pause_kind=$3, pause_reason=$4 WHERE id=$1",
    [branchId, hasta.toISOString(), kind, motivo],
  );
  await pool.query(
    `INSERT INTO branch_status_events(branch_id, kind, reason, actor, until_at, created_at)
     VALUES($1, $2, $3, $4, $5, $6)`,
    [
      branchId,
      kind === "saturacion" ? "pausa_saturacion" : kind === "sin_respuesta" ? "pausa_sin_respuesta" : "pausa_manual",
      motivo,
      actor,
      hasta.toISOString(),
      ahora.toISOString(),
    ],
  );
  return estadoOperativoSede(pool, branchId);
}

export async function actualizarCapacidadSede(
  pool: Pool,
  branchId: string,
  datos: { capacityActive?: number; slotCapacity?: number },
) {
  const cap = datos.capacityActive == null ? null : Math.round(Number(datos.capacityActive));
  const slot = datos.slotCapacity == null ? null : Math.round(Number(datos.slotCapacity));
  if (cap != null && (!Number.isInteger(cap) || cap < 1 || cap > 100)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "La capacidad activa debe estar entre 1 y 100.");
  }
  if (slot != null && (!Number.isInteger(slot) || slot < 1 || slot > 50)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El límite por franja debe estar entre 1 y 50.");
  }
  await pool.query(
    "UPDATE branches SET capacity_active=coalesce($2, capacity_active), slot_capacity=coalesce($3, slot_capacity) WHERE id=$1",
    [branchId, cap, slot],
  );
  return estadoOperativoSede(pool, branchId);
}

export async function listarFechasEspeciales(db: Pool | PoolClient, branchId: string) {
  const { rows } = await db.query(
    `SELECT id, special_date::text AS fecha, closed AS cerrado, open_time::text AS apertura,
            close_time::text AS cierre, label AS etiqueta
       FROM branch_special_dates WHERE branch_id=$1 ORDER BY special_date ASC`,
    [branchId],
  );
  return rows.map(r => ({
    ...r,
    apertura: r.apertura ? r.apertura.slice(0, 5) : null,
    cierre: r.cierre ? r.cierre.slice(0, 5) : null,
  }));
}

export async function guardarFechaEspecial(
  pool: Pool,
  branchId: string,
  datos: { fecha: string; cerrado: boolean; apertura?: string; cierre?: string; etiqueta?: string },
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha ?? "")) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica una fecha válida (YYYY-MM-DD).");
  }
  const cerrado = Boolean(datos.cerrado);
  const apertura = cerrado ? null : (datos.apertura ?? "09:00");
  const cierre = cerrado ? null : (datos.cierre ?? "22:00");
  if (!cerrado && (!/^\d{2}:\d{2}$/.test(apertura ?? "") || !/^\d{2}:\d{2}$/.test(cierre ?? "") || apertura! >= cierre!)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Indica horas de apertura y cierre válidas.");
  }
  await pool.query(
    `INSERT INTO branch_special_dates(branch_id, special_date, closed, open_time, close_time, label)
     VALUES($1, $2::date, $3, $4::time, $5::time, $6)
     ON CONFLICT (branch_id, special_date) DO UPDATE
       SET closed=EXCLUDED.closed, open_time=EXCLUDED.open_time, close_time=EXCLUDED.close_time, label=EXCLUDED.label`,
    [branchId, datos.fecha, cerrado, apertura, cierre, (datos.etiqueta ?? "").trim().slice(0, 80)],
  );
  return listarFechasEspeciales(pool, branchId);
}

export async function eliminarFechaEspecial(pool: Pool, branchId: string, id: string) {
  await pool.query("DELETE FROM branch_special_dates WHERE branch_id=$1 AND id=$2", [branchId, id]);
  return listarFechasEspeciales(pool, branchId);
}

export async function evaluarSaturacionSede(db: Pool | PoolClient, branchId: string, ahora = ahoraLima()) {
  const { rows: [b] } = await db.query<{
    capacity_active: number; auto_busy_extra_minutes: number; orders_paused: boolean; pause_kind: string | null;
  }>(
    "SELECT capacity_active, auto_busy_extra_minutes, orders_paused, pause_kind FROM branches WHERE id=$1",
    [branchId],
  );
  if (!b) return;
  const { rows: [cnt] } = await db.query<{ activos: number }>(
    "SELECT count(*)::int AS activos FROM orders WHERE branch_id=$1 AND status IN ('recibido','confirmado','en preparación','listo')",
    [branchId],
  );
  const activos = cnt?.activos ?? 0;
  const umbral150 = Math.ceil(b.capacity_active * 1.5);

  if (activos >= umbral150) {
    if (!b.orders_paused || b.pause_kind !== "saturacion") {
      const hasta = new Date(ahora.getTime() + 15 * 60_000);
      const upd = await db.query(
        "UPDATE branches SET orders_paused=true, paused_until=$2, pause_kind='saturacion', pause_reason='Saturación en cocina (pausa automática 15 min)', auto_busy_extra_minutes=10 WHERE id=$1 AND (NOT orders_paused OR pause_kind <> 'saturacion')",
        [branchId, hasta.toISOString()],
      );
      if ((upd.rowCount ?? 0) > 0) {
        await db.query(
          "INSERT INTO branch_status_events(branch_id, kind, extra_minutes, reason, actor, until_at, created_at) VALUES($1, 'pausa_saturacion', 10, 'Capacidad al 150%', 'sistema', $2, $3)",
          [branchId, hasta.toISOString(), ahora.toISOString()],
        );
      }
    }
  } else if (activos >= b.capacity_active) {
    if (b.auto_busy_extra_minutes === 0) {
      const upd = await db.query("UPDATE branches SET auto_busy_extra_minutes=10 WHERE id=$1 AND auto_busy_extra_minutes=0", [branchId]);
      if ((upd.rowCount ?? 0) > 0) {
        await db.query(
          "INSERT INTO branch_status_events(branch_id, kind, extra_minutes, reason, actor, created_at) VALUES($1, 'saturacion_extra', 10, 'Capacidad al 100%', 'sistema', $2)",
          [branchId, ahora.toISOString()],
        );
      }
    }
    if (b.orders_paused && b.pause_kind === "saturacion") {
      const upd = await db.query(
        "UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, pause_reason='' WHERE id=$1 AND orders_paused AND pause_kind='saturacion'",
        [branchId],
      );
      if ((upd.rowCount ?? 0) > 0) {
        await db.query(
          "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'reanudado', 'Bajó del 150% de capacidad', 'sistema', $2)",
          [branchId, ahora.toISOString()],
        );
      }
    }
  } else {
    if (b.auto_busy_extra_minutes > 0) {
      const upd = await db.query("UPDATE branches SET auto_busy_extra_minutes=0 WHERE id=$1 AND auto_busy_extra_minutes > 0", [branchId]);
      if ((upd.rowCount ?? 0) > 0) {
        await db.query(
          "INSERT INTO branch_status_events(branch_id, kind, extra_minutes, reason, actor, created_at) VALUES($1, 'saturacion_fin', 0, 'Carga normalizada', 'sistema', $2)",
          [branchId, ahora.toISOString()],
        );
      }
    }
    if (b.orders_paused && b.pause_kind === "saturacion") {
      const upd = await db.query(
        "UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, pause_reason='' WHERE id=$1 AND orders_paused AND pause_kind='saturacion'",
        [branchId],
      );
      if ((upd.rowCount ?? 0) > 0) {
        await db.query(
          "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'reanudado', 'Carga normalizada', 'sistema', $2)",
          [branchId, ahora.toISOString()],
        );
      }
    }
  }
}

export async function evaluarSaturacionSeguro(
  pool: Pool,
  branchId: string,
  evaluador: (db: Pool | PoolClient, id: string) => Promise<void> = evaluarSaturacionSede,
) {
  try {
    await evaluador(pool, branchId);
  } catch (error) {
    registrarErrorSaturacion();
    registrarEvento("warn", {
      evento: "saturacion_error",
      requestId: obtenerRequestIdActual(),
      detalle: { sede: branchId, error: error instanceof Error ? error.name : "error" },
    });
    const ventana = Math.floor(Date.now() / 15_000);
    await encolarTrabajo(pool, {
      tipo: "evaluar_saturacion",
      payload: { branchId },
      claveIdempotencia: `saturacion:${branchId}:${ventana}`,
    }).catch(() => {});
  }
}

export async function registrarVencidoSede(db: Pool | PoolClient, branchId: string, ahora = ahoraLima()) {
  const { rows: [b] } = await db.query<{ consecutive_expired: number }>(
    "UPDATE branches SET consecutive_expired = consecutive_expired + 1 WHERE id=$1 RETURNING consecutive_expired",
    [branchId],
  );
  if ((b?.consecutive_expired ?? 0) >= 2) {
    const hasta = new Date(ahora.getTime() + 30 * 60_000);
    await db.query(
      "UPDATE branches SET orders_paused=true, paused_until=$2, pause_kind='sin_respuesta', pause_reason='Pausa automática de 30 min por 2 pedidos vencidos seguidos', consecutive_expired=0 WHERE id=$1",
      [branchId, hasta.toISOString()],
    );
    await db.query(
      "INSERT INTO branch_status_events(branch_id, kind, reason, actor, until_at, created_at) VALUES($1, 'pausa_sin_respuesta', '2 pedidos vencidos seguidos', 'sistema', $2, $3)",
      [branchId, hasta.toISOString(), ahora.toISOString()],
    );
  }
}

export async function liberarProgramadosYEstado(pool: Pool, ahora = ahoraLima()): Promise<{
  liberados: string[];
  alertasRetraso: string[];
}> {
  const nowIso = ahora.toISOString();

  // 1. Liberación atómica de pedidos programados: sin duplicados aunque corran dos barridos a la vez.
  const client = await pool.connect();
  const liberados: string[] = [];
  try {
    await client.query("BEGIN");
    const { rows: rel } = await client.query<{
      id: string; reference: string; branchId: string; prevEtaMinAt: string | null; prevEtaMaxAt: string | null;
    }>(
      `UPDATE orders
          SET status = 'recibido',
              accept_deadline_at = $1::timestamptz + make_interval(mins => coalesce((SELECT merchant_accept_minutes FROM support_rules WHERE id=1), 5))
        WHERE status = 'programado' AND release_at IS NOT NULL AND release_at <= $1::timestamptz
        RETURNING id, reference, branch_id AS "branchId", eta_min_at AS "prevEtaMinAt", eta_max_at AS "prevEtaMaxAt"`,
      [nowIso],
    );
    for (const o of rel) {
      liberados.push(o.reference);
      await client.query("INSERT INTO order_events(order_id, status, actor) VALUES($1, 'recibido', 'programado_liberado')", [o.id]);

      const { rows: [bInfo] } = await client.query<{
        lat: number | null; lng: number | null; prepBase: number; busyExtra: number; autoBusyExtra: number;
      }>(
        `SELECT b.lat::float8 AS lat, b.lng::float8 AS lng, m.prep_minutes AS "prepBase",
                b.busy_extra_minutes AS "busyExtra", b.auto_busy_extra_minutes AS "autoBusyExtra"
           FROM branches b JOIN merchants m ON m.id=b.merchant_id WHERE b.id=$1`,
        [o.branchId],
      );
      const { rows: prodsPrep } = await client.query<{ prep_minutes: number | null }>(
        `SELECT p.prep_minutes FROM order_items oi
           LEFT JOIN products p ON p.id=oi.product_id AND p.branch_id=oi.branch_id
          WHERE oi.order_id=$1`,
        [o.id],
      );
      const { rows: [trip] } = await client.query<{
        id: string; destLat: number | null; destLng: number | null; distanceM: number | null;
      }>(
        "SELECT order_id AS id, dest_lat::float8 AS \"destLat\", dest_lng::float8 AS \"destLng\", distance_m AS \"distanceM\" FROM delivery_trips WHERE order_id=$1",
        [o.id],
      );
      const prepMin = calcularPreparacionMin({
        basePrepMin: bInfo?.prepBase ?? 20,
        productPreps: prodsPrep.map(p => p.prep_minutes),
        busyExtraMin: bInfo?.busyExtra ?? 0,
        autoBusyExtraMin: bInfo?.autoBusyExtra ?? 0,
      });
      const rutaMin = trip?.destLat != null && trip?.destLng != null && bInfo?.lat != null && bInfo?.lng != null
        ? calcularRuta({ lat: bInfo.lat, lng: bInfo.lng }, { lat: trip.destLat, lng: trip.destLng }).duracionMin
        : trip?.distanceM
          ? Math.max(1, Math.round((trip.distanceM * 1.3) / 350))
          : 0;
      const nuevoRango = calcularRangoEta({ prepMin, rutaLocalClienteMin: rutaMin, ahora });
      await client.query(
        "UPDATE orders SET eta_min_at=$2::timestamptz, eta_max_at=$3::timestamptz WHERE id=$1",
        [o.id, nuevoRango.etaMinAt.toISOString(), nuevoRango.etaMaxAt.toISOString()],
      );
      if (o.prevEtaMaxAt) {
        const diffMs = nuevoRango.etaMaxAt.getTime() - new Date(o.prevEtaMaxAt).getTime();
        if (diffMs > 15 * 60_000) {
          const extraMin = Math.round(diffMs / 60_000);
          const mensaje = `Tu horario estimado se actualizó (+${extraMin} min por alta demanda). Nuevo rango: ${nuevoRango.rangoTexto}.`;
          await client.query(
            "UPDATE order_events SET reason=$2 WHERE order_id=$1 AND status='recibido'",
            [o.id, mensaje],
          );
          await client.query(
            "SELECT push_encolar('pedido', $1, 'estado_pedido', $2, $3, '/pedido', false, 1800, $4)",
            [o.id, `Horario actualizado ${o.reference}`, mensaje, `eta_prog:${o.id}`],
          );
        }
      }
      if (trip) await ofrecer(client, { tipo: "viaje", id: o.id });
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  // 2. Levantar modo ocupado vencido y pausas vencidas.
  const { rows: busies } = await pool.query<{ id: string }>(
    "UPDATE branches SET busy_extra_minutes=0, busy_until=NULL WHERE busy_until IS NOT NULL AND busy_until <= $1::timestamptz RETURNING id",
    [nowIso],
  );
  for (const b of busies) {
    await pool.query(
      "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'ocupado_fin', 'Tiempo de modo ocupado vencido', 'sistema', $2)",
      [b.id, nowIso],
    );
  }
  const { rows: pausas } = await pool.query<{ id: string }>(
    "UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, pause_reason='' WHERE orders_paused=true AND paused_until IS NOT NULL AND paused_until <= $1::timestamptz RETURNING id",
    [nowIso],
  );
  for (const b of pausas) {
    await pool.query(
      "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'reanudado', 'Pausa vencida', 'sistema', $2)",
      [b.id, nowIso],
    );
  }

  // 3. Re-evaluar saturación en sedes activas.
  const { rows: sedesEval } = await pool.query<{ id: string }>(
    `SELECT DISTINCT id FROM branches
      WHERE auto_busy_extra_minutes > 0 OR pause_kind = 'saturacion'
         OR id IN (SELECT DISTINCT branch_id FROM orders WHERE status IN ('recibido','confirmado','en preparación','listo'))`,
  );
  for (const s of sedesEval) {
    await evaluarSaturacionSede(pool, s.id, ahora);
  }

  // 4. Alertas por retraso (+15 min sobre eta_max_at).
  const { rows: retrasados } = await pool.query<{ id: string; reference: string; branchId: string }>(
    `UPDATE orders
        SET delay_alerted_at = $1::timestamptz
      WHERE status IN ('recibido','confirmado','en preparación','listo','recogido')
        AND eta_max_at IS NOT NULL AND eta_max_at + interval '15 minutes' <= $1::timestamptz
        AND delay_alerted_at IS NULL
      RETURNING id, reference, branch_id AS "branchId"`,
    [nowIso],
  );
  for (const r of retrasados) {
    await pool.query(
      "INSERT INTO branch_status_events(branch_id, kind, reason, actor, created_at) VALUES($1, 'alerta_retraso', $2, 'sistema', $3)",
      [r.branchId, `Pedido ${r.reference} supera en +15 min el rango estimado`, nowIso],
    );
  }

  return { liberados, alertasRetraso: retrasados.map(r => r.reference) };
}

export async function metricasTiemposSede(db: Pool | PoolClient, branchId?: string, ahora = ahoraLima()) {
  const desde = new Date(ahora.getTime() - 7 * 86_400_000).toISOString();
  const filtro = branchId ? "AND o.branch_id=$2" : "";
  const args = branchId ? [desde, branchId] : [desde];
  const { rows: [m] } = await db.query<{
    prepDeclaradoMin: number; prepRealMin: number; totalPedidos: number; aceptados: number; vencidos: number;
  }>(
    `SELECT
        coalesce(round(avg(m.prep_minutes))::int, 20) AS "prepDeclaradoMin",
        coalesce(round(avg(extract(epoch FROM (o.ready_at - o.accepted_at))/60) FILTER (WHERE o.accepted_at IS NOT NULL AND o.ready_at IS NOT NULL))::int, 0) AS "prepRealMin",
        count(o.id)::int AS "totalPedidos",
        count(o.id) FILTER (WHERE o.accepted_at IS NOT NULL OR o.status IN ('confirmado','en preparación','listo','recogido','entregado'))::int AS aceptados,
        count(o.id) FILTER (WHERE o.cancelled_by='sistema_timeout')::int AS vencidos
       FROM branches b
       JOIN merchants m ON m.id=b.merchant_id
       LEFT JOIN orders o ON o.branch_id=b.id AND o.created_at >= $1::timestamptz ${filtro}
      ${branchId ? "WHERE b.id=$2" : ""}`,
    args,
  );
  const { rows: [p] } = await db.query<{ eventosPausa: number }>(
    `SELECT count(*) FILTER (WHERE kind IN ('pausa_manual','pausa_saturacion','pausa_sin_respuesta'))::int AS "eventosPausa"
       FROM branch_status_events WHERE created_at >= $1::timestamptz ${branchId ? "AND branch_id=$2" : ""}`,
    args,
  );
  const total = m?.totalPedidos ?? 0;
  const aceptados = m?.aceptados ?? 0;
  return {
    prepDeclaradoMin: m?.prepDeclaradoMin ?? 20,
    prepRealMin: m?.prepRealMin ?? 0,
    totalPedidos: total,
    aceptados,
    porcentajeAceptacion: total > 0 ? Math.round((aceptados / total) * 100) : 100,
    vencidos: m?.vencidos ?? 0,
    minutosEnPausa: (p?.eventosPausa ?? 0) * 15,
  };
}
