import { getPool } from "../lib/db";
import { MEDIOS_PAGO, type MedioPago } from "../lib/pagos";
import { acciones, permiteDestino, reconoceEstado, type Estado, type PedidoTurno, type Personal, type Resumen } from "./modelo";
import { ErrorGestion, requiereGestion } from "./sesion";
import { confirmarAlCobrar } from "../pagos/confirmacion";
import { revertirUsoSaldoPedido } from "../soporte/saldo";
import { sumarSelloAlEntregar } from "../marketing/fidelizacion";
import { liberarPresupuestosPedido } from "../marketing/promociones";
import { premiarReferidoAlEntregar, revertirReferidoPorDevolucion } from "../marketing/referidos";
import { barrerOfertas, retirarOfertas } from "../despacho/asignacion";
import { evaluarSaturacionSeguro } from "../tiempos/saturacion";

export async function pedidos(personal: Personal, referencia?: string): Promise<PedidoTurno[]> {
  // 029 · Las ofertas vencidas pasan al siguiente repartidor también mientras el local mira su tablero.
  await barrerOfertas(getPool()).catch(() => undefined);
  // Para cocina, la consulta solo proyecta datos de preparación.
  const privado = personal.rol === "cocina" ? "" : `,
    t.unassigned_since AS "sinRepartidorDesde", (SELECT r.name FROM delivery_riders r WHERE r.id=t.rider_id) AS repartidor,
    CASE WHEN t.rider_id IS NULL AND t.state='solicitado' THEN t.released_at END AS "soltadoEn",
    o.origin AS origen, (o.total_cents::bigint+coalesce(t.fee_cents,0))::float8 AS "totalCentimos", o.buyer_name AS comprador, o.buyer_contact AS contacto,
    o.payment_method AS "medioPago", o.cash_tendered_cents AS "pagaConCentimos", o.payment_state AS "estadoPago",
    (SELECT json_build_object('id',p.id,'codigo',p.operation_code,'captura',p.capture IS NOT NULL,'fecha',p.created_at)
      FROM payment_proofs p WHERE p.order_id=o.id AND p.decision IS NULL) AS comprobante,
    CASE WHEN o.cash_tendered_cents IS NULL THEN NULL ELSE (o.cash_tendered_cents - (o.total_cents + coalesce(t.fee_cents,0)))::int END AS "vueltoCentimos",
    CASE WHEN o.status = 'recogido' THEN 'pagado en local' WHEN o.status='entregado' THEN 'contraentrega' WHEN o.status IN ('cancelado', 'rechazado')
      THEN 'sin cobro' ELSE 'pendiente' END AS pago,
    CASE WHEN t.state='entregado' THEN ((o.total_cents::bigint*o.rate_bps+5000)/10000)::int
      ELSE COALESCE((SELECT l.amount_cents FROM ledger l WHERE l.order_id = o.id AND l.kind = 'comision'), 0) END AS "comisionCentimos",
    (SELECT COALESCE(json_agg(json_build_object('estado',e.status,'actor',e.actor,'motivo',e.reason,'fecha',e.created_at)
      ORDER BY e.id), '[]'::json) FROM order_events e WHERE e.order_id = o.id) AS historial`;
  const { rows } = await getPool().query<PedidoTurno>(`
    SELECT o.reference AS referencia, o.status AS estado, o.created_at AS fecha, o.branch_id AS sede,
      CASE WHEN t.order_id IS NULL THEN 'recojo' ELSE 'delivery' END AS modo, t.state AS "estadoReparto",
      CASE WHEN o.external_summary <> ''
        THEN json_build_array(json_build_object('nombre',o.external_summary,'cantidad',1))
        ELSE (SELECT COALESCE(json_agg(json_build_object('nombre',i.name,'cantidad',i.quantity) ORDER BY i.line_key),
         '[]'::json) FROM order_items i WHERE i.order_id = o.id)
      END AS productos
      ${privado}
    FROM orders o LEFT JOIN delivery_trips t ON t.order_id=o.id WHERE o.branch_id = $1 AND ($2::text IS NULL OR o.reference = $2)
    ORDER BY o.created_at DESC, o.reference`, [personal.sede, referencia ?? null]);
  if (referencia && !rows[0]) throw new ErrorGestion(404, "Pedido no encontrado en tu sede.");
  return rows;
}

export async function aplicarEstado(personal: Personal, referencia: string, datos: Record<string, unknown>) {
  const destino = datos.estado;
  if (!reconoceEstado(destino)) throw new ErrorGestion(400, "Elige un estado válido.");
  if (!permiteDestino(personal.rol, destino)) throw new ErrorGestion(403, "Tu rol no puede realizar esta acción.");
  const necesitaMotivo = destino === "cancelado" || destino === "rechazado";
  const motivo = typeof datos.motivo === "string" ? datos.motivo.trim() : "";
  if (necesitaMotivo && (!motivo || motivo.length > 300)) throw new ErrorGestion(400, "Registra el motivo en un máximo de 300 caracteres.");
  if (destino === "recogido" && datos.cobroConfirmado !== true) throw new ErrorGestion(400, "Confirma que recibiste el pago y entregaste el pedido.");

  let debeEvaluarSaturacion = false;
  const cliente = await getPool().connect();
  try {
    await cliente.query("BEGIN");
    const { rows } = await cliente.query(`SELECT id, status, origin, total_cents, rate_bps, buyer_contact, wallet_cents FROM orders
      WHERE branch_id = $1 AND reference = $2 FOR UPDATE`, [personal.sede, referencia]);
    const pedido = rows[0];
    if (!pedido) throw new ErrorGestion(404, "Pedido no encontrado en tu sede.");
    const viaje = (await cliente.query("SELECT state FROM delivery_trips WHERE order_id=$1 FOR UPDATE",[pedido.id])).rows[0];
    if (viaje && destino === "recogido") throw new ErrorGestion(409,"Este pedido se cobra por contraentrega. El aliado registra la entrega.");
    if (viaje && necesitaMotivo && ["retirado","entregado"].includes(viaje.state)) {
      throw new ErrorGestion(409,"El aliado ya retiró el pedido. Registra la incidencia desde su turno.");
    }
    if (!acciones(pedido.status as Estado, personal.rol).includes(destino)) {
      const previo = await cliente.query("SELECT 1 FROM order_events WHERE order_id=$1 AND status=$2", [pedido.id, destino]);
      if (!previo.rowCount) throw new ErrorGestion(409, "El pedido ya no admite ese cambio. Actualiza la bandeja.");
    } else {
      const extraPrep = destino === "confirmado" && [0, 5, 10, 15].includes(Number(datos.extraPrepMinutes ?? 0))
        ? Number(datos.extraPrepMinutes ?? 0) : 0;
      await cliente.query(
        `UPDATE orders SET status=$2, accept_deadline_at=NULL,
            extra_prep_minutes = CASE WHEN $2='confirmado' THEN $3 ELSE extra_prep_minutes END,
            accepted_at = CASE WHEN $2='confirmado' THEN coalesce(accepted_at, clock_timestamp()) ELSE accepted_at END,
            ready_at = CASE WHEN $2='listo' THEN coalesce(ready_at, clock_timestamp()) ELSE ready_at END,
            eta_min_at = CASE WHEN $2='confirmado' AND $3 > 0 AND eta_min_at IS NOT NULL THEN eta_min_at + make_interval(mins => $3) ELSE eta_min_at END,
            eta_max_at = CASE WHEN $2='confirmado' AND $3 > 0 AND eta_max_at IS NOT NULL THEN eta_max_at + make_interval(mins => $3) ELSE eta_max_at END
          WHERE id=$1`,
        [pedido.id, destino, extraPrep],
      );
      if (destino === "confirmado") {
        await cliente.query("UPDATE branches SET consecutive_expired=0 WHERE id=$1", [personal.sede]);
      }
      await cliente.query("INSERT INTO order_events (order_id,status,actor,reason) VALUES ($1,$2,$3,$4)",
        [pedido.id, destino, personal.login, necesitaMotivo ? motivo : null]);
      if (necesitaMotivo && Number(pedido.wallet_cents) > 0) {
        await revertirUsoSaldoPedido(cliente, {
          contacto: pedido.buyer_contact,
          orderId: pedido.id,
          intento: "reverso-comercio:" + pedido.id,
          nota: `Reverso por pedido ${destino} (${referencia})`,
          actor: personal.login,
        });
      }
      if (necesitaMotivo) {
        await liberarPresupuestosPedido(cliente, pedido.id, 1);
      }
      if (viaje && necesitaMotivo) {
        await cliente.query("UPDATE delivery_trips SET state='cancelado' WHERE order_id=$1",[pedido.id]);
        await retirarOfertas(cliente,{tipo:"viaje",id:pedido.id},"Pedido cancelado por el local");
        await cliente.query("INSERT INTO delivery_events(order_id,state,actor,reason) VALUES($1,'cancelado',$2,$3)",
          [pedido.id,personal.login,motivo]);
      }
      if (["rechazado", "cancelado", "recogido"].includes(destino)) {
        debeEvaluarSaturacion = true;
      }
      if (necesitaMotivo) {
        await revertirReferidoPorDevolucion(cliente, pedido.id, motivo || `Pedido ${destino}`);
      }
      if (destino === "recogido") {
        await cliente.query("INSERT INTO ledger(order_id,kind,amount_cents) VALUES ($1,'pago',$2)", [pedido.id, pedido.total_cents]);
        await confirmarAlCobrar(cliente, pedido.id, personal.login);
        if (pedido.origin === "marketplace") {
          const comision = (BigInt(pedido.total_cents) * BigInt(pedido.rate_bps) + BigInt(5000)) / BigInt(10000);
          await cliente.query("INSERT INTO ledger(order_id,kind,amount_cents) VALUES ($1,'comision',$2)", [pedido.id, comision.toString()]);
        }
        await premiarReferidoAlEntregar(cliente, pedido.id);
        await sumarSelloAlEntregar(cliente, {
          branchId: personal.sede,
          contacto: pedido.buyer_contact,
          totalProductosCentimos: Number(pedido.total_cents),
          usoCanjeSello: Number(pedido.stamp_discount_cents ?? 0) > 0,
        });
      }
    }
    await cliente.query("COMMIT");
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  } finally {
    cliente.release();
  }
  if (debeEvaluarSaturacion) {
    await evaluarSaturacionSeguro(getPool(), personal.sede);
  }
  return (await pedidos(personal, referencia))[0];
}

export async function resumen(personal: Personal): Promise<Resumen> {
  requiereGestion(personal);
  const { rows } = await getPool().query<{ medio: MedioPago; pago: string; comision: string; cantidad: string }>(`
    SELECT o.payment_method AS medio,
           COALESCE(SUM(l.amount_cents) FILTER (WHERE l.kind='pago'),0) AS pago,
           COALESCE(SUM(l.amount_cents) FILTER (WHERE l.kind='comision'),0) AS comision,
           COUNT(*) FILTER (WHERE l.kind='pago') AS cantidad
    FROM orders o JOIN ledger l ON l.order_id=o.id WHERE o.branch_id=$1
    GROUP BY o.payment_method`, [personal.sede]);
  const porMedio = Object.fromEntries(
    MEDIOS_PAGO.map(m => [m, { cantidad: 0, pagadoCentimos: 0 }]),
  ) as Resumen["porMedio"];
  let pagadoLocalCentimos = 0;
  let comisionCentimos = 0;
  let pedidosCobrados = 0;
  for (const fila of rows) {
    const pago = Number(fila.pago);
    const cantidad = Number(fila.cantidad);
    pagadoLocalCentimos += pago;
    comisionCentimos += Number(fila.comision);
    pedidosCobrados += cantidad;
    if (Object.hasOwn(porMedio, fila.medio)) {
      porMedio[fila.medio] = { cantidad, pagadoCentimos: pago };
    }
  }
  // 014: pagos digitales de la sede según su confirmación (pedidos no cancelados ni rechazados).
  const { rows: digitales } = await getPool().query<{ estado: string; cantidad: string; centimos: string }>(`
    SELECT o.payment_state AS estado, count(*) AS cantidad, COALESCE(sum(o.total_cents::bigint + COALESCE(t.fee_cents,0)),0) AS centimos
    FROM orders o LEFT JOIN delivery_trips t ON t.order_id=o.id
    WHERE o.branch_id=$1 AND o.payment_state IS NOT NULL AND o.status NOT IN ('rechazado','cancelado')
    GROUP BY o.payment_state`, [personal.sede]);
  const pagosDigitales = Object.fromEntries(["por_pagar", "por_confirmar", "confirmado", "rechazado"].map(e => {
    const fila = digitales.find(d => d.estado === e);
    return [e, { cantidad: Number(fila?.cantidad ?? 0), centimos: Number(fila?.centimos ?? 0) }];
  })) as Resumen["pagosDigitales"];
  return { pagadoLocalCentimos, comisionCentimos, pedidosCobrados, porMedio, pagosDigitales };
}
