import { PREFIJO_REFERENCIA } from '../marca.ts';
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { PurchaseError, transaction } from "../compra-servidor/validacion.ts";
import { cotizarEntrega, reservarEntrega } from "./cotizacion.ts";
import { ofrecer } from "./asignacion.ts";
import { exigirEfectivoPermitido } from "./efectivo.ts";
import { estadoAtencionSede, type DiaHorario } from "../lib/horarios.ts";
import { calcularVuelto, esMedioPago, type MedioPago } from "../lib/pagos.ts";
import type { Personal } from "../gestion/modelo.ts";
import { ErrorGestion, requiereGestion } from "../gestion/sesion.ts";

function digest(valor: string): string {
  return createHash("sha256").update(valor).digest("hex");
}

function trackingExterno(branchId: string, attempt: string, requestHash: string, orderId: string): string {
  const llave = createHmac("sha256", `${attempt}:${branchId}`).update(requestHash).digest("base64url");
  return createHmac("sha256", llave).update("seguimiento:" + orderId).digest("base64url");
}

export async function despacharVentaExterna(
  pool: Pool,
  personal: Personal,
  datos: Record<string, unknown>,
) {
  requiereGestion(personal);
  const comprador = typeof datos.comprador === "string" ? datos.comprador.trim() : "";
  const contacto = typeof datos.contacto === "string" ? datos.contacto.trim() : "";
  const detalle = typeof datos.detalle === "string" ? datos.detalle.trim() : "";
  const intento = typeof datos.intento === "string" ? datos.intento.trim() : "";
  const totalProductos = datos.totalProductosCentimos;
  const medioRaw = datos.medioPago;
  const pagaConRaw = datos.pagaConCentimos;

  if (!comprador || comprador.length > 120) {
    throw new ErrorGestion(400, "Escribe el nombre del cliente (1 a 120 caracteres).");
  }
  if (!contacto || contacto.length > 160) {
    throw new ErrorGestion(400, "Escribe el teléfono o contacto del cliente.");
  }
  if (!detalle || detalle.length > 200) {
    throw new ErrorGestion(400, "Describe brevemente el pedido externo (1 a 200 caracteres).");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(intento)) {
    throw new ErrorGestion(400, "Identifica el intento de envío con un UUID válido.");
  }
  if (
    typeof totalProductos !== "number" ||
    !Number.isSafeInteger(totalProductos) ||
    totalProductos < 0 ||
    totalProductos > 2147483647
  ) {
    throw new ErrorGestion(400, "Indica un monto válido en céntimos para los productos.");
  }
  if (medioRaw !== undefined && medioRaw !== null && !esMedioPago(medioRaw)) {
    throw new ErrorGestion(400, "Elige un medio de pago válido (efectivo, yape o plin).");
  }

  const entregaEntrada = {
    zona: datos.zona,
    fecha: datos.fecha,
    franja: datos.franja,
    direccion: datos.direccion,
  };

  const requestHash = digest(
    JSON.stringify([
      comprador,
      contacto,
      typeof datos.zona === "string" ? datos.zona.trim() : "",
      typeof datos.fecha === "string" ? datos.fecha.trim() : "",
      typeof datos.franja === "string" ? datos.franja.trim() : "",
      typeof datos.direccion === "string" ? datos.direccion.trim() : "",
      detalle,
      totalProductos,
      medioRaw ?? null,
      pagaConRaw ?? null,
    ]),
  );

  try {
    return await transaction(pool, async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))", [personal.sede, intento]);

      const previo = await client.query<{
        id: string;
        reference: string;
        request_hash: string;
        total_cents: number;
        payment_method: MedioPago;
        cash_tendered_cents: number | null;
        fee_cents: number;
      }>(
        `SELECT o.id, o.reference, o.request_hash, o.total_cents, o.payment_method, o.cash_tendered_cents, t.fee_cents
         FROM orders o JOIN delivery_trips t ON t.order_id = o.id
         WHERE o.branch_id=$1 AND o.external_attempt=$2`,
        [personal.sede, intento],
      );
      if (previo.rows[0]) {
        const p = previo.rows[0];
        if (p.request_hash !== requestHash) {
          throw new ErrorGestion(409, "Este intento ya corresponde a otro despacho externo.", "INTENTO_REUTILIZADO");
        }
        const totalCentimos = p.total_cents + p.fee_cents;
        return {
          referencia: p.reference,
          trackingToken: trackingExterno(personal.sede, intento, requestHash, p.id),
          productosCentimos: p.total_cents,
          envioCentimos: p.fee_cents,
          totalCentimos,
          medioPago: p.payment_method,
          pagaConCentimos: p.cash_tendered_cents,
          vueltoCentimos: calcularVuelto(totalCentimos, p.cash_tendered_cents),
        };
      }

      const sedeRes = await client.query<{
        plan: string;
        address: string;
        payment_methods: MedioPago[];
        horarios: DiaHorario[] | null;
        pedidos_pausados: boolean;
        delivery_pausado: boolean;
        motivo_pausa: string;
      }>(
        `SELECT m.plan, b.address, b.payment_methods,
                b.schedule AS horarios, b.orders_paused AS pedidos_pausados,
                b.delivery_paused AS delivery_pausado, b.pause_reason AS motivo_pausa
         FROM branches b JOIN merchants m ON m.id=b.merchant_id
         WHERE b.id=$1 AND m.id=$2 AND m.published FOR SHARE OF b, m`,
        [personal.sede, personal.comercio],
      );
      const sede = sedeRes.rows[0];
      if (!sede) throw new ErrorGestion(404, "Sede no encontrada o sin publicación activa.");

      const atencion = estadoAtencionSede({
        horarios: sede.horarios,
        pedidosPausados: sede.pedidos_pausados,
        deliveryPausado: sede.delivery_pausado,
        motivoPausa: sede.motivo_pausa,
      });
      if (!atencion.abierta || atencion.deliveryPausado) {
        const codigo = atencion.pedidosPausados ? "SEDE_PAUSADA"
          : !atencion.abiertaPorHorario ? "SEDE_CERRADA" : "DELIVERY_PAUSADO";
        throw new ErrorGestion(409, atencion.mensaje || "La sede no tiene delivery habilitado en este momento.", codigo);
      }

      const medioPago: MedioPago = medioRaw != null
        ? (medioRaw as MedioPago)
        : (sede.payment_methods.includes("efectivo") ? "efectivo" : sede.payment_methods[0]);
      if (!sede.payment_methods.includes(medioPago)) {
        throw new ErrorGestion(409, "Este medio de pago no está habilitado para esta sede.", "MEDIO_NO_HABILITADO");
      }

      const cotizacion = await cotizarEntrega(client, personal.sede, entregaEntrada);
      if (!cotizacion) {
        throw new ErrorGestion(400, "Completa zona, fecha, franja y dirección para despachar el envío.");
      }

      const totalCentimos = totalProductos + cotizacion.envioCentimos;
      if (!Number.isSafeInteger(totalCentimos) || totalCentimos > 2147483647) {
        throw new ErrorGestion(400, "El monto total excede el límite permitido.");
      }

      let pagaConCentimos: number | null = null;
      if (pagaConRaw !== undefined && pagaConRaw !== null) {
        if (medioPago !== "efectivo") {
          throw new ErrorGestion(400, "El monto para vuelto aplica únicamente a pagos en efectivo.");
        }
        if (
          typeof pagaConRaw !== "number" ||
          !Number.isSafeInteger(pagaConRaw) ||
          pagaConRaw < totalCentimos ||
          pagaConRaw > 2147483647
        ) {
          throw new ErrorGestion(400, "El monto en efectivo debe cubrir el total del pedido y el envío.");
        }
        pagaConCentimos = pagaConRaw;
      }

      await reservarEntrega(client, personal.sede, cotizacion);
      await exigirEfectivoPermitido(client, cotizacion.carrierId, medioPago); // 030

      const id = randomUUID();
      const referencia = PREFIJO_REFERENCIA + "-" + randomBytes(8).toString("hex").toUpperCase();
      const tracking = trackingExterno(personal.sede, intento, requestHash, id);
      const cartHash = digest(`externo:${personal.sede}:${intento}`);

      await client.query(
        "INSERT INTO carts(token_hash, branch_id, origin) VALUES($1, $2, 'directo')",
        [cartHash, personal.sede],
      );
      await client.query(
        `INSERT INTO orders(
           id, reference, branch_id, origin, status, buyer_name, buyer_contact, total_cents,
           plan, rate_bps, cart_hash, attempt, request_hash, tracking_hash, pickup_address,
           payment_method, cash_tendered_cents, external_summary, external_attempt
         ) VALUES($1,$2,$3,'directo','confirmado',$4,$5,$6,$7,0,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          id,
          referencia,
          personal.sede,
          comprador,
          contacto,
          totalProductos,
          sede.plan,
          cartHash,
          intento,
          requestHash,
          digest(tracking),
          sede.address,
          medioPago,
          pagaConCentimos,
          detalle,
          intento,
        ],
      );
      await client.query("INSERT INTO order_events(order_id,status,actor) VALUES($1,'confirmado',$2)", [
        id,
        personal.login,
      ]);
      await client.query(
        `INSERT INTO delivery_trips(order_id,carrier_id,zone,slot,service_date,destination,state,fee_cents,carrier_cents,slot_start,dest_lat,dest_lng,distance_m,fee_detail)
        VALUES($1,$2,$3,$4,$5,$6,'solicitado',$7,$8,$9,$10,$11,$12,$13::jsonb)`,
        [
          id,
          cotizacion.carrierId,
          cotizacion.zona,
          cotizacion.franja,
          cotizacion.fecha,
          cotizacion.direccion,
          cotizacion.envioCentimos,
          cotizacion.operadorCentimos,
          cotizacion.inicio,
          cotizacion.punto?.lat ?? null,
          cotizacion.punto?.lng ?? null,
          cotizacion.distanciaM ?? null,
          cotizacion.desglose ? JSON.stringify(cotizacion.desglose) : null,
        ],
      );
      await client.query("INSERT INTO delivery_events(order_id,state,actor) VALUES($1,'solicitado',$2)", [
        id,
        personal.login,
      ]);
      await ofrecer(client, { tipo: "viaje", id }); // 029

      return {
        referencia,
        trackingToken: tracking,
        productosCentimos: totalProductos,
        envioCentimos: cotizacion.envioCentimos,
        totalCentimos,
        medioPago,
        pagaConCentimos,
        vueltoCentimos: calcularVuelto(totalCentimos, pagaConCentimos),
      };
    });
  } catch (error) {
    if (error instanceof PurchaseError) throw new ErrorGestion(error.status, error.message);
    throw error;
  }
}
