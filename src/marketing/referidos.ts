import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";
import { abonarSaldo, normalizarCelular, revertirPremioPromoLote } from "../soporte/saldo.ts";
import { fechaLimaStr } from "../tiempos/calculos.ts";
import { liberarGastoPresupuesto, mesActualLima, registrarGastoPresupuesto } from "./promociones.ts";

type Base = Pool | PoolClient;

export type ConfigReferidos = {
  descuentoInvitadoCentimos: number;
  premioInvitadorCentimos: number;
  pedidoMinimoCentimos: number;
  topeMensualPremios: number;
  diasVencimientoPromo: number;
};

export function normalizarDireccion(dir?: string | null): string {
  return (dir ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function hashDispositivo(raw?: string | null): string {
  const v = (raw ?? "").trim();
  if (!v) return "";
  return createHash("sha256").update("dev:" + v).digest("hex").slice(0, 32);
}

export async function configuracionReferidos(db: Base): Promise<ConfigReferidos> {
  await db.query("INSERT INTO marketing_settings(id) VALUES(1) ON CONFLICT (id) DO NOTHING");
  const { rows: [s] } = await db.query<{
    invitee_discount_cents: number;
    referrer_reward_cents: number;
    min_order_cents: number;
    max_monthly_rewards: number;
    promo_wallet_expiry_days: number;
  }>("SELECT invitee_discount_cents, referrer_reward_cents, min_order_cents, max_monthly_rewards, promo_wallet_expiry_days FROM marketing_settings WHERE id=1");
  return {
    descuentoInvitadoCentimos: s?.invitee_discount_cents ?? 500,
    premioInvitadorCentimos: s?.referrer_reward_cents ?? 500,
    pedidoMinimoCentimos: s?.min_order_cents ?? 2000,
    topeMensualPremios: s?.max_monthly_rewards ?? 10,
    diasVencimientoPromo: s?.promo_wallet_expiry_days ?? 60,
  };
}

export async function actualizarConfiguracionReferidos(db: Base, datos: Record<string, unknown>) {
  const desc = Math.max(0, Math.round(Number(datos.descuentoInvitadoCentimos ?? 500)));
  const premio = Math.max(0, Math.round(Number(datos.premioInvitadorCentimos ?? 500)));
  const min = Math.max(0, Math.round(Number(datos.pedidoMinimoCentimos ?? 2000)));
  const tope = Math.max(1, Math.min(100, Math.round(Number(datos.topeMensualPremios ?? 10) || 10)));
  const dias = Math.max(1, Math.min(365, Math.round(Number(datos.diasVencimientoPromo ?? 60) || 60)));
  await db.query(
    `INSERT INTO marketing_settings(id, invitee_discount_cents, referrer_reward_cents, min_order_cents, max_monthly_rewards, promo_wallet_expiry_days, updated_at)
     VALUES(1,$1,$2,$3,$4,$5,now())
     ON CONFLICT (id) DO UPDATE SET
       invitee_discount_cents=$1, referrer_reward_cents=$2, min_order_cents=$3, max_monthly_rewards=$4, promo_wallet_expiry_days=$5, updated_at=now()`,
    [desc, premio, min, tope, dias],
  );
  return configuracionReferidos(db);
}

export async function obtenerOCrearCodigoReferido(db: Base, contacto: string): Promise<string> {
  const phone = normalizarCelular(contacto);
  if (!phone) throw new PurchaseError(400, "DATOS_INVALIDOS", "Celular inválido para referido.");
  const { rows: [ex] } = await db.query<{ code: string }>("SELECT code FROM marketing_referral_codes WHERE buyer_phone=$1", [phone]);
  if (ex) return ex.code;
  const codigo = "QATU" + randomBytes(3).toString("hex").toUpperCase();
  const { rows: [ins] } = await db.query<{ code: string }>(
    `INSERT INTO marketing_referral_codes(buyer_phone, code) VALUES($1, $2)
     ON CONFLICT (buyer_phone) DO UPDATE SET buyer_phone=EXCLUDED.buyer_phone
     RETURNING code`,
    [phone, codigo],
  );
  return ins.code;
}

export async function resumenReferidosComprador(db: Base, contacto: string) {
  const phone = normalizarCelular(contacto);
  const [codigo, config, { rows: referidos }] = await Promise.all([
    obtenerOCrearCodigoReferido(db, phone),
    configuracionReferidos(db),
    db.query(
      `SELECT id, status AS estado, reward_cents AS "premioCentimos", reject_reason AS motivo, created_at AS "creadoEn", rewarded_at AS "premiadoEn"
         FROM marketing_referrals WHERE referrer_phone=$1 ORDER BY created_at DESC LIMIT 20`,
      [phone],
    ),
  ]);
  const premiados = referidos.filter(r => r.estado === "premiado").length;
  return { codigo, config, premiados, historial: referidos };
}

export async function validarYAplicarReferido(
  client: PoolClient,
  params: {
    codigo?: string | null;
    inviteePhone?: string | null;
    deviceRaw?: string | null;
    direccion?: string | null;
    brutoDespuesPromoCentimos: number;
    soloEvaluar?: boolean;
    orderId?: string | null;
    ahora?: Date;
  },
): Promise<{
  aplica: boolean;
  descuentoCentimos: number;
  referrerPhone?: string;
  codigo?: string;
  motivoRechazo?: string;
}> {
  const codigo = typeof params.codigo === "string" ? params.codigo.trim().toUpperCase() : "";
  if (!codigo) return { aplica: false, descuentoCentimos: 0 };

  const inviteePhone = normalizarCelular(params.inviteePhone ?? "");
  if (!inviteePhone) {
    throw new PurchaseError(403, "REFERIDO_REQUIERE_SESION", "Inicia sesión con tu celular para usar un código de referido.");
  }

  const ahora = params.ahora ?? ahoraLima();
  const cfg = await configuracionReferidos(client);

  if (!params.soloEvaluar) {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ref_invitee:' || $1))", [inviteePhone]);
  }

  const { rows: [owner] } = await client.query<{ buyer_phone: string }>(
    "SELECT buyer_phone FROM marketing_referral_codes WHERE code=$1",
    [codigo],
  );
  if (!owner) {
    if (params.soloEvaluar) return { aplica: false, descuentoCentimos: 0, motivoRechazo: "Código de referido no encontrado." };
    throw new PurchaseError(400, "REFERIDO_INVALIDO", "Código de referido no válido.");
  }
  const referrerPhone = normalizarCelular(owner.buyer_phone);
  if (referrerPhone === inviteePhone) {
    return { aplica: false, descuentoCentimos: 0, motivoRechazo: "No puedes usar tu propio código." };
  }

  // Invitado ya tiene pedidos previos válidos o ya usó un referido (consulta indexada por buyer_phone_norm)
  const [{ rows: [prevOrder] }, { rows: [prevRef] }] = await Promise.all([
    client.query(
      "SELECT 1 FROM orders WHERE buyer_phone_norm=$1 AND status NOT IN ('cancelado','rechazado') AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1",
      [inviteePhone, params.orderId ?? null],
    ),
    client.query("SELECT 1 FROM marketing_referrals WHERE invitee_phone=$1 LIMIT 1", [inviteePhone]),
  ]);
  if (prevOrder || prevRef) {
    return { aplica: false, descuentoCentimos: 0, motivoRechazo: "El código de referido aplica solo para tu primer pedido." };
  }

  const deviceHash = hashDispositivo(params.deviceRaw);
  const addressNorm = normalizarDireccion(params.direccion);

  if (deviceHash) {
    const { rows: [dupDev] } = await client.query(
      "SELECT 1 FROM marketing_referrals WHERE referrer_phone=$1 AND device_hash=$2 LIMIT 1",
      [referrerPhone, deviceHash],
    );
    if (dupDev) return { aplica: false, descuentoCentimos: 0, motivoRechazo: "Dispositivo compartido con quien invita." };
  }
  if (addressNorm) {
    const { rows: [dupAddr] } = await client.query(
      `SELECT 1 FROM orders o
        WHERE regexp_replace(o.buyer_contact, '\\D', '', 'g') LIKE '%' || $1
          AND o.status NOT IN ('cancelado','rechazado')
          AND EXISTS (
            SELECT 1 FROM delivery_trips dt WHERE dt.order_id=o.id
              AND lower(regexp_replace(dt.destination, '[^a-zA-Z0-9]', '', 'g')) = $2
          )
        LIMIT 1`,
      [referrerPhone, addressNorm],
    );
    if (dupAddr) return { aplica: false, descuentoCentimos: 0, motivoRechazo: "Dirección compartida con quien invita." };
  }

  if (params.brutoDespuesPromoCentimos < cfg.pedidoMinimoCentimos) {
    return {
      aplica: false,
      descuentoCentimos: 0,
      motivoRechazo: `Pedido mínimo de S/ ${(cfg.pedidoMinimoCentimos / 100).toFixed(2)} para aplicar referido.`,
    };
  }

  const descuento = Math.min(params.brutoDespuesPromoCentimos, cfg.descuentoInvitadoCentimos);
  if (params.soloEvaluar) {
    return { aplica: true, descuentoCentimos: descuento, referrerPhone, codigo };
  }

  if (!params.orderId) throw new Error("Falta orderId para registrar referido.");
  const { rowCount } = await client.query(
    `INSERT INTO marketing_referrals(referrer_phone, invitee_phone, code, order_id, device_hash, address_norm, invitee_discount_cents, reward_cents, status, created_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pendiente',$9)
     ON CONFLICT (invitee_phone) DO NOTHING`,
    [referrerPhone, inviteePhone, codigo, params.orderId, deviceHash, addressNorm, descuento, cfg.premioInvitadorCentimos, ahora.toISOString()],
  );
  if (!rowCount) {
    return { aplica: false, descuentoCentimos: 0, motivoRechazo: "El invitado ya registró un referido." };
  }
  return { aplica: true, descuentoCentimos: descuento, referrerPhone, codigo };
}

export async function premiarReferidoAlEntregar(client: PoolClient, orderId: string, ahora = ahoraLima()) {
  const { rows: [ref] } = await client.query<{
    id: string; referrer_phone: string; reward_cents: number; status: string;
  }>("SELECT id, referrer_phone, reward_cents, status FROM marketing_referrals WHERE order_id=$1 FOR UPDATE", [orderId]);
  if (!ref || ref.status !== "pendiente") return { premiado: false };

  const cfg = await configuracionReferidos(client);
  const inicioMes = `${mesActualLima(ahora)}-01T00:00:00-05:00`;
  const { rows: [cnt] } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM marketing_referrals
      WHERE referrer_phone=$1 AND status='premiado' AND rewarded_at >= $2::timestamptz`,
    [ref.referrer_phone, inicioMes],
  );
  if ((cnt?.n ?? 0) >= cfg.topeMensualPremios) {
    await client.query(
      "UPDATE marketing_referrals SET status='rechazado', reject_reason='Tope mensual de referidos alcanzado' WHERE id=$1",
      [ref.id],
    );
    return { premiado: false };
  }

  const gasto = await registrarGastoPresupuesto(client, {
    fuente: "referido",
    centimos: ref.reward_cents,
    orderId,
    intento: `ref_premio:${ref.id}`,
    exigirCupo: false,
    ahora,
  });
  if (!gasto.aplicado) return { premiado: false };

  const venceEn = new Date(ahora.getTime() + cfg.diasVencimientoPromo * 86_400_000);
  await abonarSaldo(client, {
    contacto: ref.referrer_phone,
    centimos: ref.reward_cents,
    tipo: "abono_promo",
    walletType: "promo",
    expiresAt: venceEn,
    orderId,
    intento: `ref_premio:${ref.id}`,
    nota: "Premio por referido entregado",
    actor: "sistema",
    ahora,
  });

  await client.query(
    "UPDATE marketing_referrals SET status='premiado', rewarded_at=$2::timestamptz WHERE id=$1",
    [ref.id, ahora.toISOString()],
  );
  return { premiado: true, centimos: ref.reward_cents };
}

export async function revertirReferidoPorDevolucion(client: PoolClient, orderId: string, motivo: string, ahora = ahoraLima()) {
  const { rows: [ref] } = await client.query<{
    id: string; referrer_phone: string; reward_cents: number; status: string;
  }>("SELECT id, referrer_phone, reward_cents, status FROM marketing_referrals WHERE order_id=$1 FOR UPDATE", [orderId]);
  if (!ref) return { revertido: false };

  if (ref.status === "pendiente") {
    await client.query(
      "UPDATE marketing_referrals SET status='rechazado', reject_reason=$2 WHERE id=$1",
      [ref.id, motivo],
    );
    return { revertido: true };
  }
  if (ref.status === "premiado") {
    const rev = await revertirPremioPromoLote(client, {
      contacto: ref.referrer_phone,
      orderId,
      premioCentimos: ref.reward_cents,
      intento: `ref_reverso:${ref.id}`,
      nota: `Reverso premio referido: ${motivo}`,
      ahora,
    });
    await liberarGastoPresupuesto(client, { fuente: "referido", orderId, ahora });
    await client.query(
      "UPDATE marketing_referrals SET status='revertido', reversed_at=$2::timestamptz, reject_reason=$3 WHERE id=$1",
      [ref.id, ahora.toISOString(), motivo],
    );
    return { revertido: true, montoRevertido: rev.revertidoLote, deudaGenerada: rev.deudaGenerada };
  }
  return { revertido: false };
}

export async function alertasReferidosAdmin(db: Base, ahora = ahoraLima()) {
  const desde24h = new Date(ahora.getTime() - 86_400_000).toISOString();
  const { rows } = await db.query<{ referrerPhone: string; total24h: number }>(
    `SELECT referrer_phone AS "referrerPhone", count(*)::int AS total24h
       FROM marketing_referrals
      WHERE created_at >= $1::timestamptz
      GROUP BY referrer_phone
     HAVING count(*) > 5
      ORDER BY total24h DESC`,
    [desde24h],
  );
  const { rows: recientes } = await db.query(
    `SELECT id, referrer_phone AS "invitador", invitee_phone AS "invitado", code AS codigo,
            status AS estado, reward_cents AS "premioCentimos", reject_reason AS motivo, created_at AS "creadoEn"
       FROM marketing_referrals ORDER BY created_at DESC LIMIT 30`,
  );
  return { alertas24h: rows, recientes, hoy: fechaLimaStr(ahora) };
}
