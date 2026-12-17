import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError, texto, transaction } from "../compra-servidor/validacion.ts";
import { diaLima } from "../lib/dias-habiles.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { abonarSaldo, normalizarCelular } from "./saldo.ts";
import { liberarPresupuestosPedido } from "../marketing/promociones.ts";
import { revertirReferidoPorDevolucion } from "../marketing/referidos.ts";

export const MOTIVOS_PEDIDO = [
  { clave: "falta_producto", nombre: "Falta un producto" },
  { clave: "producto_equivocado", nombre: "Producto equivocado" },
  { clave: "danado", nombre: "Llegó dañado o derramado" },
  { clave: "mal_estado", nombre: "Llegó frío o en mal estado" },
  { clave: "no_llego", nombre: "No llegó" },
  { clave: "demora_excesiva", nombre: "Demora excesiva" },
  { clave: "cobro_incorrecto", nombre: "Cobro incorrecto o vuelto mal dado" },
  { clave: "problema_repartidor", nombre: "Problema con el repartidor" },
  { clave: "otro", nombre: "Otro" },
] as const;

export const MOTIVOS_ENVIO = [
  { clave: "paquete_danado", nombre: "Paquete dañado" },
  { clave: "no_recogido", nombre: "No recogido" },
  { clave: "no_entregado", nombre: "No entregado" },
  { clave: "demora_excesiva", nombre: "Demora excesiva" },
  { clave: "cobro_incorrecto", nombre: "Cobro incorrecto o vuelto mal dado" },
  { clave: "problema_repartidor", nombre: "Problema con el repartidor" },
  { clave: "otro", nombre: "Otro" },
] as const;

export const MOTIVOS_CON_FOTO = new Set(["danado", "mal_estado", "producto_equivocado", "paquete_danado"]);
const MOTIVOS_AUTO = new Set(["falta_producto", "producto_equivocado", "danado", "mal_estado"]);

function digest(v: string) { return createHash("sha256").update(v).digest("hex"); }

async function procesarFotoWebP(base64: string): Promise<{ buf: Buffer; sha256: string }> {
  const limpio = base64.replace(/^data:image\/[a-z0-9+.-]+;base64,/i, "");
  const crudo = Buffer.from(limpio, "base64");
  if (!crudo.length || crudo.length > 3 * 1024 * 1024) {
    throw new PurchaseError(400, "FOTO_INVALIDA", "Cada foto de evidencia debe pesar hasta 3 MB.");
  }
  const { default: sharp } = await import("sharp");
  // Re-codifica a WebP sin metadatos EXIF de ubicación ni cámara.
  const buf = await sharp(crudo).rotate().resize(1200, 1200, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  return { buf, sha256: createHash("sha256").update(buf).digest("hex") };
}

export async function leerReglasSoporte(db: Pool | PoolClient) {
  const { rows: [r] } = await db.query<{
    autoLimitCents: number; autoMax30d: number; reportWindowHours: number;
    merchantAcceptMinutes: number; slaFirstResponseMinutes: number; chatRetentionDays: number;
  }>(`SELECT auto_limit_cents AS "autoLimitCents", auto_max_30d AS "autoMax30d",
      report_window_hours AS "reportWindowHours", merchant_accept_minutes AS "merchantAcceptMinutes",
      sla_first_response_minutes AS "slaFirstResponseMinutes", chat_retention_days AS "chatRetentionDays"
      FROM support_rules WHERE id=1`);
  return r;
}

export async function actualizarReglasSoporte(pool: Pool, actor: string, datos: Record<string, unknown>) {
  const autoLimitCents = Number(datos.autoLimitCents ?? 6000);
  const autoMax30d = Number(datos.autoMax30d ?? 3);
  const reportWindowHours = Number(datos.reportWindowHours ?? 48);
  const merchantAcceptMinutes = Number(datos.merchantAcceptMinutes ?? 5);
  const slaFirstResponseMinutes = Number(datos.slaFirstResponseMinutes ?? 15);
  const chatRetentionDays = Number(datos.chatRetentionDays ?? 90);
  if (!Number.isInteger(autoLimitCents) || autoLimitCents < 0 || autoLimitCents > 50000
    || !Number.isInteger(autoMax30d) || autoMax30d < 0 || autoMax30d > 20
    || !Number.isInteger(reportWindowHours) || reportWindowHours < 1 || reportWindowHours > 720
    || !Number.isInteger(merchantAcceptMinutes) || merchantAcceptMinutes < 1 || merchantAcceptMinutes > 60
    || !Number.isInteger(slaFirstResponseMinutes) || slaFirstResponseMinutes < 1 || slaFirstResponseMinutes > 240
    || !Number.isInteger(chatRetentionDays) || chatRetentionDays < 7 || chatRetentionDays > 365) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Revisa los límites de las reglas de soporte.");
  }
  await pool.query(
    `UPDATE support_rules SET auto_limit_cents=$1, auto_max_30d=$2, report_window_hours=$3,
       merchant_accept_minutes=$4, sla_first_response_minutes=$5, chat_retention_days=$6,
       updated_by=$7, updated_at=now() WHERE id=1`,
    [autoLimitCents, autoMax30d, reportWindowHours, merchantAcceptMinutes, slaFirstResponseMinutes, chatRetentionDays, actor],
  );
  return leerReglasSoporte(pool);
}

/** 032 · El comprador reporta un problema con su pedido o Envío dentro de las 48 h posteriores al cierre. */
export async function reportarIncidencia(pool: Pool, datos: {
  tipo: "pedido" | "envio";
  token: string;
  motivo: string;
  descripcion?: unknown;
  itemsAfectados?: { productId: string; quantity: number }[];
  formaDevolucion?: "saldo_qatu" | "devolucion_yape" | "devolucion_plin";
  fotos?: string[];
}) {
  const validos = datos.tipo === "pedido" ? MOTIVOS_PEDIDO : MOTIVOS_ENVIO;
  if (!validos.some(m => m.clave === datos.motivo)) {
    throw new PurchaseError(400, "MOTIVO_INVALIDO", "Elige un motivo válido.");
  }
  const forma = datos.formaDevolucion ?? "saldo_qatu";
  if (!["saldo_qatu", "devolucion_yape", "devolucion_plin"].includes(forma)) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "Elige saldo Qatu o devolución por Yape o Plin.");
  }
  const desc = datos.descripcion == null || datos.descripcion === "" ? "" : texto(datos.descripcion, "la descripción", 1000);
  const fotosRaw = Array.isArray(datos.fotos) ? datos.fotos : [];
  if (fotosRaw.length > 3) throw new PurchaseError(400, "DATOS_INVALIDOS", "Puedes subir hasta 3 fotos de evidencia.");
  if (MOTIVOS_CON_FOTO.has(datos.motivo) && fotosRaw.length === 0) {
    throw new PurchaseError(400, "FOTO_REQUERIDA", "Sube al menos una foto de evidencia para este motivo.");
  }
  const fotosProcesadas = await Promise.all(fotosRaw.map(f => procesarFotoWebP(String(f))));

  return transaction(pool, async client => {
    const reglas = await leerReglasSoporte(client);
    const ahora = ahoraLima();

    let orderId: string | null = null;
    let parcelId: string | null = null;
    let branchId: string | null = null;
    let carrierId: string | null = null;
    let buyerName = "";
    let buyerContact = "";
    let requestedCents = 0;
    let affectedJson: unknown[] = [];
    let tripPickedUp = false;

    if (datos.tipo === "pedido") {
      const { rows: [o] } = await client.query<{
        id: string; branchId: string; status: string; buyerName: string; buyerContact: string;
        totalCents: number; walletCents: number; carrierId: string | null; tripState: string | null;
        feeCents: number; closedAt: string | null; etaMaxAt: string | null;
      }>(`SELECT o.id, o.branch_id AS "branchId", o.status, o.buyer_name AS "buyerName", o.buyer_contact AS "buyerContact",
          o.total_cents AS "totalCents", o.wallet_cents AS "walletCents",
          t.carrier_id AS "carrierId", t.state AS "tripState", coalesce(t.fee_cents,0) AS "feeCents",
          coalesce(t.delivered_at, o.created_at) AS "closedAt", o.eta_max_at AS "etaMaxAt"
          FROM orders o LEFT JOIN delivery_trips t ON t.order_id=o.id WHERE o.tracking_hash=$1`, [digest(datos.token)]);
      if (!o) throw new PurchaseError(404, "PEDIDO_DESCONOCIDO", "No se encontró el pedido.");
      const retrasoGrave = o.etaMaxAt != null && (ahora.getTime() - new Date(o.etaMaxAt).getTime()) >= 20 * 60_000;
      if (!["entregado", "recogido", "cancelado", "rechazado"].includes(o.status) && o.tripState !== "incidencia" && !retrasoGrave) {
        throw new PurchaseError(409, "PEDIDO_EN_CURSO", "Aún está en curso. Si supera en 20 min el rango estimado podrás reportar la demora.");
      }
      if (["entregado", "recogido", "cancelado", "rechazado"].includes(o.status) && o.closedAt) {
        const horas = (ahora.getTime() - new Date(o.closedAt).getTime()) / 3_600_000;
        if (horas > reglas.reportWindowHours) {
          throw new PurchaseError(409, "PLAZO_VENCIDO", `El plazo para reportar incidencias es de ${reglas.reportWindowHours} horas tras el cierre.`);
        }
      }
      orderId = o.id;
      branchId = o.branchId;
      carrierId = o.carrierId;
      buyerName = o.buyerName;
      buyerContact = o.buyerContact;
      tripPickedUp = o.tripState === "retirado" || o.tripState === "entregado";

      if (MOTIVOS_AUTO.has(datos.motivo)) {
        const { rows: items } = await client.query<{ product_id: string; name: string; quantity: number; unit_cents: number }>(
          "SELECT product_id, name, quantity, unit_cents FROM order_items WHERE order_id=$1", [o.id]);
        const elegidos = Array.isArray(datos.itemsAfectados) && datos.itemsAfectados.length
          ? datos.itemsAfectados
          : items.slice(0, 1).map(i => ({ productId: i.product_id, quantity: 1 }));
        for (const el of elegidos) {
          const item = items.find(i => i.product_id === el.productId);
          if (!item) throw new PurchaseError(400, "DATOS_INVALIDOS", "Producto afectado no encontrado en el pedido.");
          const qty = Math.min(item.quantity, Math.max(1, Number(el.quantity) || 1));
          requestedCents += item.unit_cents * qty;
          affectedJson.push({ productId: item.product_id, name: item.name, quantity: qty, unitCents: item.unit_cents });
        }
      } else if (datos.motivo === "no_llego") {
        requestedCents = o.totalCents + o.feeCents + o.walletCents;
      }
    } else {
      const { rows: [p] } = await client.query<{
        id: string; carrierId: string; senderName: string; senderContact: string; feeCents: number; closedAt: string | null;
      }>(`SELECT id, carrier_id AS "carrierId", sender_name AS "senderName", sender_contact AS "senderContact",
          fee_cents AS "feeCents", coalesce(delivered_at, closed_at, created_at) AS "closedAt"
          FROM parcels WHERE tracking_hash=$1`, [digest(datos.token)]);
      if (!p) throw new PurchaseError(404, "ENVIO_DESCONOCIDO", "No se encontró el envío.");
      if (p.closedAt && (ahora.getTime() - new Date(p.closedAt).getTime()) / 3_600_000 > reglas.reportWindowHours) {
        throw new PurchaseError(409, "PLAZO_VENCIDO", `El plazo para reportar incidencias es de ${reglas.reportWindowHours} horas.`);
      }
      parcelId = p.id;
      carrierId = p.carrierId;
      buyerName = p.senderName;
      buyerContact = p.senderContact;
      requestedCents = p.feeCents;
      tripPickedUp = true;
    }

    const buyerPhone = normalizarCelular(buyerContact);
    const { rows: [{ conteo }] } = await client.query<{ conteo: number }>(
      `SELECT count(*)::int AS conteo FROM support_cases
        WHERE buyer_phone=$1 AND auto_resolved AND created_at > now() - interval '30 days'`, [buyerPhone]);

    const autoElegible = MOTIVOS_AUTO.has(datos.motivo)
      && forma === "saldo_qatu"
      && requestedCents > 0
      && requestedCents <= reglas.autoLimitCents
      && conteo < reglas.autoMax30d;

    const responsable = datos.motivo === "danado" && tripPickedUp
      ? "operador"
      : (datos.motivo === "no_llego" || datos.motivo === "paquete_danado" || datos.motivo === "no_recogido" || datos.motivo === "no_entregado")
        ? "operador"
        : MOTIVOS_AUTO.has(datos.motivo) ? "comercio" : "plataforma";

    const ref = "SOP-" + randomBytes(4).toString("hex").toUpperCase();
    const prioridad = datos.motivo === "no_llego" || datos.motivo === "no_entregado" ? "alta" : "media";
    const status = autoElegible ? "resuelto" : "abierto";
    const approved = autoElegible ? requestedCents : 0;

    const { rows: [caso] } = await client.query<{ id: string; reference: string; status: string; auto_resolved: boolean; approved_amount_cents: number }>(
      `INSERT INTO support_cases(
        reference, target_type, order_id, parcel_id, branch_id, carrier_id,
        buyer_name, buyer_contact, buyer_phone, reason, description, affected_items,
        requested_amount_cents, approved_amount_cents, compensation_type, cost_bearer,
        status, priority, auto_resolved, first_response_at, resolved_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING id, reference, status, auto_resolved, approved_amount_cents`,
      [ref, datos.tipo, orderId, parcelId, branchId, carrierId,
        buyerName, buyerContact, buyerPhone, datos.motivo, desc, JSON.stringify(affectedJson),
        requestedCents, approved, forma, autoElegible ? responsable : null,
        status, prioridad, autoElegible, autoElegible ? ahora.toISOString() : null, autoElegible ? ahora.toISOString() : null],
    );

    for (const f of fotosProcesadas) {
      await client.query("INSERT INTO support_evidence(case_id, content, sha256) VALUES($1,$2,$3)", [caso.id, f.buf, f.sha256]);
    }

    if (autoElegible) {
      await abonarSaldo(client, {
        contacto: buyerContact,
        centimos: approved,
        tipo: "abono_soporte",
        orderId,
        caseId: caso.id,
        intento: "soporte-auto:" + caso.id,
        nota: `Compensación automática ${ref}`,
        actor: "soporte_auto",
      });
      if (orderId) await revertirReferidoPorDevolucion(client, orderId, `Compensación automática ${ref}`);
    }

    return {
      id: caso.id,
      referencia: caso.reference,
      estado: caso.status,
      autoResuelto: caso.auto_resolved,
      montoAprobadoCentimos: caso.approved_amount_cents,
      formaDevolucion: forma,
    };
  });
}

export async function resolverCasoAdmin(pool: Pool, actor: string, caseId: string, datos: {
  estado: "en_revision" | "esperando_comprador" | "resuelto" | "rechazado";
  montoAprobadoCentimos?: number;
  formaDevolucion?: "saldo_qatu" | "devolucion_yape" | "devolucion_plin" | "ninguna";
  numeroOperacion?: string;
  responsable?: "comercio" | "operador" | "plataforma";
  notaInterna?: string;
}) {
  return transaction(pool, async client => {
    const { rows: [c] } = await client.query<{
      id: string; reference: string; order_id: string | null; branch_id: string | null;
      buyer_contact: string; status: string; internal_notes: unknown[]; first_response_at: string | null;
    }>("SELECT id, reference, order_id, branch_id, buyer_contact, status, internal_notes, first_response_at FROM support_cases WHERE id=$1 FOR UPDATE", [caseId]);
    if (!c) throw new PurchaseError(404, "CASO_DESCONOCIDO", "No se encontró el caso de soporte.");

    const notas = [...(Array.isArray(c.internal_notes) ? c.internal_notes : [])];
    if (datos.notaInterna && datos.notaInterna.trim()) {
      notas.push({ actor, texto: datos.notaInterna.trim().slice(0, 500), fecha: ahoraLima().toISOString() });
    }

    const aprobado = datos.estado === "resuelto" ? Math.max(0, Math.round(Number(datos.montoAprobadoCentimos ?? 0))) : 0;
    const forma = datos.formaDevolucion ?? "saldo_qatu";
    const op = datos.numeroOperacion?.trim() ?? null;
    if (datos.estado === "resuelto" && aprobado > 0 && (forma === "devolucion_yape" || forma === "devolucion_plin")) {
      if (!op || op.length < 4) {
        throw new PurchaseError(400, "OPERACION_REQUERIDA", "Indica el número de operación de Yape o Plin para registrar la devolución.");
      }
    }

    const resuelto = datos.estado === "resuelto" || datos.estado === "rechazado";
    await client.query(
      `UPDATE support_cases SET status=$2, approved_amount_cents=$3, compensation_type=$4,
         refund_operation_number=$5, cost_bearer=$6, internal_notes=$7::jsonb,
         first_response_at=coalesce(first_response_at, now()),
         resolved_at=CASE WHEN $8 THEN now() ELSE resolved_at END, updated_at=now()
       WHERE id=$1`,
      [c.id, datos.estado, aprobado, forma, op, datos.responsable ?? "plataforma", JSON.stringify(notas), resuelto],
    );

    if (datos.estado === "resuelto" && aprobado > 0 && c.status !== "resuelto") {
      if (c.order_id) {
        await revertirReferidoPorDevolucion(client, c.order_id, `Devolución soporte ${c.reference}`);
        const { rows: [ordTot] } = await client.query<{ total_cents: number }>("SELECT total_cents FROM orders WHERE id=$1", [c.order_id]);
        const prop = ordTot && ordTot.total_cents > 0 ? Math.min(1, aprobado / ordTot.total_cents) : 1;
        await liberarPresupuestosPedido(client, c.order_id, prop);
      }
      if (forma === "saldo_qatu") {
        await abonarSaldo(client, {
          contacto: c.buyer_contact,
          centimos: aprobado,
          tipo: "abono_soporte",
          orderId: c.order_id,
          caseId: c.id,
          intento: "soporte-admin:" + c.id,
          nota: `Compensación soporte ${c.reference}`,
          actor,
        });
      } else if (forma === "devolucion_yape" || forma === "devolucion_plin") {
        let merchantId: string | null = null;
        if (c.branch_id) {
          const { rows: [b] } = await client.query<{ merchant_id: string }>("SELECT merchant_id FROM branches WHERE id=$1", [c.branch_id]);
          merchantId = b?.merchant_id ?? null;
        }
        const concepto = datos.responsable === "comercio" ? "costo_comercio" : datos.responsable === "operador" ? "costo_reparto" : "gasto_comun";
        await client.query(
          `INSERT INTO caja_plataforma(referencia, fecha, comercio, concepto, centimos, detalle)
           VALUES($1, $2::date, $3, $4, $5, $6) ON CONFLICT (referencia) DO NOTHING`,
          ["DEV-" + c.reference, diaLima(ahoraLima()), merchantId, concepto, aprobado,
            `Devolución ${forma === "devolucion_yape" ? "Yape" : "Plin"} op. ${op} (${c.reference})`],
        );
      }
    }

    return { id: c.id, referencia: c.reference, estado: datos.estado, montoAprobadoCentimos: aprobado };
  });
}

/** 032 · Escala un caso de soporte al Libro de Reclamaciones (013) conservando su independencia y plazo de 15 días hábiles. */
export async function escalarCasoALibro(pool: Pool, caseId: string, datos: {
  documentoTipo: "DNI" | "CE" | "Pasaporte";
  documentoNumero: string;
  domicilio: string;
  email: string;
}) {
  const { rows: [c] } = await pool.query<{
    id: string; reference: string; buyer_name: string; buyer_contact: string; branch_id: string | null;
    reason: string; description: string; requested_amount_cents: number; escalated_claim_id: string | null;
    order_ref: string | null; merchant_slug: string | null;
  }>(`SELECT c.id, c.reference, c.buyer_name, c.buyer_contact, c.branch_id, c.reason, c.description,
      c.requested_amount_cents, c.escalated_claim_id, o.reference AS order_ref, m.slug AS merchant_slug
      FROM support_cases c
      LEFT JOIN orders o ON o.id=c.order_id
      LEFT JOIN branches b ON b.id=c.branch_id
      LEFT JOIN merchants m ON m.id=b.merchant_id
      WHERE c.id=$1`, [caseId]);
  if (!c) throw new PurchaseError(404, "CASO_DESCONOCIDO", "No se encontró el caso.");
  if (c.escalated_claim_id) return { yaEscalado: true, claimId: c.escalated_claim_id };

  const { registrarReclamacion } = await import("../reclamaciones/libro");
  const hoja = await registrarReclamacion(pool, {
    intento: randomUUID(),
    declaracion: true,
    tipo: "reclamo",
    bienTipo: c.branch_id ? "producto" : "servicio",
    proveedor: c.merchant_slug ?? "AYP",
    sede: c.branch_id,
    montoCentimos: c.requested_amount_cents,
    descripcionBien: `Caso soporte ${c.reference} (${c.reason})`,
    pedidoReferencia: c.order_ref,
    detalle: (c.description && c.description.length >= 10)
      ? c.description
      : `Incidencia reportada en soporte (${c.reference}): ${c.reason}.`,
    pedido: "Atención y compensación conforme al caso de soporte " + c.reference,
    consumidor: {
      nombre: c.buyer_name,
      documentoTipo: datos.documentoTipo,
      documentoNumero: datos.documentoNumero,
      domicilio: datos.domicilio,
      telefono: c.buyer_contact,
      email: datos.email,
      menorDeEdad: false,
    },
  });

  const { rows: [cl] } = await pool.query<{ id: string }>("SELECT id FROM complaints WHERE numero=$1", [hoja.numero]);
  if (cl) {
    await pool.query("UPDATE support_cases SET escalated_claim_id=$2, updated_at=now() WHERE id=$1", [c.id, cl.id]);
  }
  return { numero: hoja.numero, venceEl: hoja.venceEl, token: hoja.token };
}

export async function bandejaSoporteAdmin(pool: Pool) {
  const [casos, alertas, metricas, reglas] = await Promise.all([
    pool.query(`SELECT c.id, c.reference AS referencia, c.target_type AS tipo, c.reason AS motivo,
        c.description AS descripcion, c.requested_amount_cents AS "solicitadoCentimos",
        c.approved_amount_cents AS "aprobadoCentimos", c.compensation_type AS "formaDevolucion",
        c.refund_operation_number AS "numeroOperacion", c.cost_bearer AS responsable,
        c.status AS estado, c.priority AS prioridad, c.auto_resolved AS "autoResuelto",
        c.escalated_claim_id AS "reclamoId", c.internal_notes AS "notasInternas",
        c.created_at AS "creadoEn", c.first_response_at AS "primeraRespuestaEn", c.resolved_at AS "resueltoEn",
        b.name AS sede, m.name AS comercio, o.reference AS "pedidoReferencia", p.reference AS "envioReferencia",
        (SELECT count(*)::int FROM support_evidence e WHERE e.case_id=c.id) AS "fotos"
      FROM support_cases c
      LEFT JOIN branches b ON b.id=c.branch_id
      LEFT JOIN merchants m ON m.id=b.merchant_id
      LEFT JOIN orders o ON o.id=c.order_id
      LEFT JOIN parcels p ON p.id=c.parcel_id
      ORDER BY (c.status IN ('abierto','en_revision','esperando_comprador')) DESC, c.created_at DESC LIMIT 80`),
    pool.query(`SELECT 'comprador' AS tipo, buyer_phone AS clave, count(*)::int AS total FROM support_cases
        WHERE created_at > now() - interval '30 days' GROUP BY buyer_phone HAVING count(*) >= 3
      UNION ALL
      SELECT 'sede' AS tipo, branch_id AS clave, count(*)::int AS total FROM support_cases
        WHERE branch_id IS NOT NULL AND created_at > now() - interval '30 days' GROUP BY branch_id HAVING count(*) >= 3
      UNION ALL
      SELECT 'operador' AS tipo, carrier_id AS clave, count(*)::int AS total FROM support_cases
        WHERE carrier_id IS NOT NULL AND created_at > now() - interval '30 days' GROUP BY carrier_id HAVING count(*) >= 3`),
    pool.query(`SELECT
        coalesce(round(avg(extract(epoch FROM (first_response_at - created_at))/60) FILTER (WHERE first_response_at IS NOT NULL))::int, 0) AS "primeraRespuestaMin",
        coalesce(round(avg(extract(epoch FROM (resolved_at - created_at))/60) FILTER (WHERE resolved_at IS NOT NULL))::int, 0) AS "resolucionMin",
        coalesce(sum(approved_amount_cents) FILTER (WHERE status='resuelto' AND cost_bearer='comercio'), 0)::int AS "costoComercioCentimos",
        coalesce(sum(approved_amount_cents) FILTER (WHERE status='resuelto' AND cost_bearer='operador'), 0)::int AS "costoOperadorCentimos",
        coalesce(sum(approved_amount_cents) FILTER (WHERE status='resuelto' AND cost_bearer='plataforma'), 0)::int AS "costoPlataformaCentimos"
      FROM support_cases`),
    leerReglasSoporte(pool),
  ]);
  return { casos: casos.rows, alertas: alertas.rows, metricas: metricas.rows[0], reglas };
}

export async function casosPorSede(pool: Pool, branchId: string) {
  const { rows } = await pool.query(
    `SELECT c.id, c.reference AS referencia, c.reason AS motivo, c.status AS estado,
        c.approved_amount_cents AS "aprobadoCentimos", c.cost_bearer AS responsable,
        c.created_at AS "creadoEn", o.reference AS "pedidoReferencia"
      FROM support_cases c LEFT JOIN orders o ON o.id=c.order_id
      WHERE c.branch_id=$1 ORDER BY c.created_at DESC LIMIT 30`, [branchId]);
  return rows;
}

export async function casosPorOperador(pool: Pool, carrierId: string) {
  const { rows } = await pool.query(
    `SELECT c.id, c.reference AS referencia, c.reason AS motivo, c.status AS estado,
        c.approved_amount_cents AS "aprobadoCentimos", c.cost_bearer AS responsable,
        c.created_at AS "creadoEn", coalesce(o.reference, p.reference) AS "referenciaObjetivo"
      FROM support_cases c LEFT JOIN orders o ON o.id=c.order_id LEFT JOIN parcels p ON p.id=c.parcel_id
      WHERE c.carrier_id=$1 ORDER BY c.created_at DESC LIMIT 30`, [carrierId]);
  return rows;
}
