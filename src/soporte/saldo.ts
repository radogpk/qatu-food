import type { Pool, PoolClient } from "pg";
import { PurchaseError } from "../compra-servidor/validacion.ts";
import { ahoraLima } from "../lib/reloj.ts";

type Base = Pool | PoolClient;

export function normalizarCelular(contacto: string): string {
  const digitos = contacto.replace(/\D/g, "");
  if (digitos.length >= 9) return digitos.slice(-9);
  return contacto.trim().toLowerCase();
}

export async function consultarSaldo(db: Base, contacto: string, ahora = ahoraLima()) {
  const phone = normalizarCelular(contacto);
  if (!phone) {
    return {
      saldoCentimos: 0,
      saldoPromoCentimos: 0,
      saldoSoporteCentimos: 0,
      deudaPromoCentimos: 0,
      proximoVencimientoPromo: null as string | null,
      movimientos: [],
    };
  }
  const nowIso = ahora.toISOString();
  const [{ rows: [promoRow] }, { rows: [soporteRow] }, { rows: [deudaRow] }, { rows: movimientos }] = await Promise.all([
    db.query<{ promo: number; prox_venc: string | null }>(
      `SELECT
         coalesce(sum(GREATEST(0, m.amount_cents - coalesce((
           SELECT sum(a.amount_cents) FROM wallet_allocations a WHERE a.lot_movement_id = m.id
         ), 0))), 0)::int AS promo,
         min(CASE
           WHEN GREATEST(0, m.amount_cents - coalesce((
             SELECT sum(a.amount_cents) FROM wallet_allocations a WHERE a.lot_movement_id = m.id
           ), 0)) > 0 AND m.expires_at > $2::timestamptz
           THEN m.expires_at ELSE NULL
         END)::text AS prox_venc
       FROM wallet_movements m
      WHERE m.buyer_phone = $1
        AND m.wallet_type = 'promo'
        AND m.amount_cents > 0
        AND (m.expires_at IS NULL OR m.expires_at > $2::timestamptz)`,
      [phone, nowIso],
    ),
    db.query<{ soporte: number }>(
      "SELECT coalesce(sum(amount_cents),0)::int AS soporte FROM wallet_movements WHERE buyer_phone=$1 AND wallet_type='soporte'",
      [phone],
    ),
    db.query<{ debt_cents: number }>(
      "SELECT debt_cents FROM wallet_promo_debts WHERE buyer_phone=$1",
      [phone],
    ),
    db.query(
      `SELECT id, kind AS tipo, wallet_type AS "tipoSaldo", amount_cents AS "centimos", order_id AS "orderId", case_id AS "caseId",
              note AS nota, expires_at AS "venceEn", created_at AS "creadoEn"
         FROM wallet_movements WHERE buyer_phone=$1 ORDER BY created_at DESC LIMIT 30`,
      [phone],
    ),
  ]);
  const saldoPromoCentimos = Math.max(0, promoRow?.promo ?? 0);
  const saldoSoporteCentimos = Math.max(0, soporteRow?.soporte ?? 0);
  return {
    saldoCentimos: saldoPromoCentimos + saldoSoporteCentimos,
    saldoPromoCentimos,
    saldoSoporteCentimos,
    deudaPromoCentimos: Math.max(0, deudaRow?.debt_cents ?? 0),
    proximoVencimientoPromo: saldoPromoCentimos > 0 ? (promoRow?.prox_venc ?? null) : null,
    movimientos,
  };
}

export async function abonarSaldo(client: PoolClient, params: {
  contacto: string;
  centimos: number;
  tipo: "abono_soporte" | "abono_promo" | "reverso" | "ajuste_admin";
  walletType?: "soporte" | "promo";
  expiresAt?: Date | null;
  orderId?: string | null;
  caseId?: string | null;
  intento?: string | null;
  nota?: string;
  actor: string;
  ahora?: Date;
}) {
  const phone = normalizarCelular(params.contacto);
  if (!phone) throw new PurchaseError(400, "DATOS_INVALIDOS", "Falta el teléfono del comprador para abonar saldo.");
  if (!Number.isInteger(params.centimos) || params.centimos <= 0) {
    throw new PurchaseError(400, "DATOS_INVALIDOS", "El monto a abonar debe ser positivo.");
  }
  const ahora = params.ahora ?? ahoraLima();
  const walletType = params.walletType ?? (params.tipo === "abono_promo" ? "promo" : "soporte");
  const expiresAt = walletType === "promo"
    ? (params.expiresAt ?? new Date(ahora.getTime() + 60 * 86_400_000))
    : null;

  await client.query("SELECT pg_advisory_xact_lock(hashtext('wallet:' || $1))", [phone]);

  if (params.intento) {
    const dup = await client.query("SELECT 1 FROM wallet_movements WHERE buyer_phone=$1 AND attempt=$2", [phone, params.intento]);
    if (dup.rowCount) {
      const res = await consultarSaldo(client, phone, ahora);
      return { saldoCentimos: res.saldoCentimos, saldoPromoCentimos: res.saldoPromoCentimos, saldoSoporteCentimos: res.saldoSoporteCentimos };
    }
  }

  let montoNeto = params.centimos;
  if (walletType === "promo" && params.tipo === "abono_promo") {
    const { rows: [d] } = await client.query<{ debt_cents: number }>(
      "SELECT debt_cents FROM wallet_promo_debts WHERE buyer_phone=$1 FOR UPDATE",
      [phone],
    );
    const deuda = d?.debt_cents ?? 0;
    if (deuda > 0) {
      const compensado = Math.min(deuda, montoNeto);
      await client.query("UPDATE wallet_promo_debts SET debt_cents=$2, updated_at=now() WHERE buyer_phone=$1", [phone, deuda - compensado]);
      montoNeto -= compensado;
    }
  }

  if (montoNeto > 0) {
    await client.query(
      `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, case_id, attempt, note, created_by, expires_at, created_at)
       VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (buyer_phone, attempt) WHERE attempt IS NOT NULL DO NOTHING`,
      [
        phone,
        params.tipo,
        walletType,
        montoNeto,
        params.orderId ?? null,
        params.caseId ?? null,
        params.intento ?? null,
        params.nota ?? "",
        params.actor,
        expiresAt ? expiresAt.toISOString() : null,
        ahora.toISOString(),
      ],
    );
  }
  const res = await consultarSaldo(client, phone, ahora);
  return { saldoCentimos: res.saldoCentimos, saldoPromoCentimos: res.saldoPromoCentimos, saldoSoporteCentimos: res.saldoSoporteCentimos };
}

/**
 * Descuenta saldo Qatu dentro de una transacción con bloqueo asesor por teléfono.
 * Gasta primero los lotes promocionales vigentes en orden FIFO por vencimiento y luego soporte.
 */
export async function descontarSaldo(client: PoolClient, params: {
  contacto: string;
  maximoCentimos: number;
  orderId: string;
  intento: string;
  actor?: string;
  ahora?: Date;
}): Promise<number> {
  const phone = normalizarCelular(params.contacto);
  if (!phone || params.maximoCentimos <= 0) return 0;
  const ahora = params.ahora ?? ahoraLima();
  const nowIso = ahora.toISOString();
  await client.query("SELECT pg_advisory_xact_lock(hashtext('wallet:' || $1))", [phone]);

  const previo = await client.query<{ amount_cents: number }>(
    "SELECT amount_cents FROM wallet_movements WHERE buyer_phone=$1 AND (attempt=$2 OR attempt=$3 OR attempt=$4)",
    [phone, params.intento, `${params.intento}:promo`, `${params.intento}:soporte`],
  );
  if (previo.rowCount) {
    return previo.rows.reduce((acc, r) => acc + Math.abs(r.amount_cents), 0);
  }

  // 1. Lotes promocionales vigentes ordenados FIFO por vencimiento
  const { rows: lotes } = await client.query<{ id: string; disp: number }>(
    `SELECT m.id,
            (m.amount_cents - coalesce((
              SELECT sum(a.amount_cents) FROM wallet_allocations a WHERE a.lot_movement_id = m.id
            ), 0))::int AS disp
       FROM wallet_movements m
      WHERE m.buyer_phone = $1
        AND m.wallet_type = 'promo'
        AND m.amount_cents > 0
        AND (m.expires_at IS NULL OR m.expires_at > $2::timestamptz)
      ORDER BY m.expires_at ASC NULLS LAST, m.created_at ASC`,
    [phone, nowIso],
  );

  let porCubrir = params.maximoCentimos;
  const asignaciones: Array<{ lotId: string; monto: number }> = [];
  let usarPromo = 0;
  for (const lote of lotes) {
    if (porCubrir <= 0) break;
    if (lote.disp <= 0) continue;
    const tomar = Math.min(porCubrir, lote.disp);
    asignaciones.push({ lotId: lote.id, monto: tomar });
    usarPromo += tomar;
    porCubrir -= tomar;
  }

  if (usarPromo > 0) {
    const { rows: [usoPromo] } = await client.query<{ id: string }>(
      `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, created_at)
       VALUES($1, 'uso_pedido', 'promo', $2, $3, $4, 'Uso saldo promocional en pedido', $5, $6)
       RETURNING id`,
      [phone, -usarPromo, params.orderId, `${params.intento}:promo`, params.actor ?? "comprador", nowIso],
    );
    for (const asig of asignaciones) {
      await client.query(
        "INSERT INTO wallet_allocations(usage_movement_id, lot_movement_id, amount_cents, created_at) VALUES($1,$2,$3,$4)",
        [usoPromo.id, asig.lotId, asig.monto, nowIso],
      );
    }
  }

  let usarSoporte = 0;
  if (porCubrir > 0) {
    const { rows: [sop] } = await client.query<{ soporte: number }>(
      "SELECT coalesce(sum(amount_cents),0)::int AS soporte FROM wallet_movements WHERE buyer_phone=$1 AND wallet_type='soporte'",
      [phone],
    );
    usarSoporte = Math.min(Math.max(0, sop?.soporte ?? 0), porCubrir);
    if (usarSoporte > 0) {
      await client.query(
        `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, created_at)
         VALUES($1, 'uso_pedido', 'soporte', $2, $3, $4, 'Uso saldo soporte en pedido', $5, $6)`,
        [phone, -usarSoporte, params.orderId, `${params.intento}:soporte`, params.actor ?? "comprador", nowIso],
      );
    }
  }

  return usarPromo + usarSoporte;
}

/**
 * 035 A2 · Revierte el saldo usado en un pedido conservando su tipo y lote:
 * - Lo promocional vuelve como nuevo lote con su vencimiento original (o 7 días desde la cancelación si venció o le quedan <7 días).
 * - Lo de soporte vuelve como soporte sin vencimiento.
 */
export async function revertirUsoSaldoPedido(client: PoolClient, params: {
  contacto: string;
  orderId: string;
  intento: string;
  nota: string;
  actor: string;
  ahora?: Date;
}) {
  const phone = normalizarCelular(params.contacto);
  if (!phone) return { devueltoPromo: 0, devueltoSoporte: 0 };
  const ahora = params.ahora ?? ahoraLima();
  const nowIso = ahora.toISOString();
  const min7Dias = new Date(ahora.getTime() + 7 * 86_400_000);

  await client.query("SELECT pg_advisory_xact_lock(hashtext('wallet:' || $1))", [phone]);

  const { rows: usos } = await client.query<{ id: string; wallet_type: string; amount_cents: number }>(
    `SELECT id, wallet_type, amount_cents FROM wallet_movements
      WHERE buyer_phone=$1 AND order_id=$2 AND kind='uso_pedido' AND amount_cents < 0`,
    [phone, params.orderId],
  );

  let devueltoPromo = 0;
  let devueltoSoporte = 0;

  for (const uso of usos) {
    if (uso.wallet_type === "promo") {
      const { rows: asigs } = await client.query<{
        id: string; amount_cents: number; reversed_cents: number; lot_expires_at: string | null;
      }>(
        `SELECT a.id, a.amount_cents, a.reversed_cents, lot.expires_at::text AS lot_expires_at
           FROM wallet_allocations a
           JOIN wallet_movements lot ON lot.id = a.lot_movement_id
          WHERE a.usage_movement_id = $1 AND a.amount_cents > a.reversed_cents`,
        [uso.id],
      );
      if (asigs.length > 0) {
        for (const a of asigs) {
          const devolver = a.amount_cents - a.reversed_cents;
          const origExp = a.lot_expires_at ? new Date(a.lot_expires_at) : min7Dias;
          const nuevoVenc = origExp.getTime() > min7Dias.getTime() ? origExp : min7Dias;
          const att = `${params.intento}:promo:${a.id}`;
          const { rowCount } = await client.query(
            `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, expires_at, created_at)
             VALUES($1, 'reverso', 'promo', $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (buyer_phone, attempt) WHERE attempt IS NOT NULL DO NOTHING`,
            [phone, devolver, params.orderId, att, params.nota, params.actor, nuevoVenc.toISOString(), nowIso],
          );
          if (rowCount) {
            await client.query("UPDATE wallet_allocations SET reversed_cents = amount_cents WHERE id=$1", [a.id]);
            devueltoPromo += devolver;
          }
        }
      } else {
        // Uso legacy sin wallet_allocations: devolver como promo con mínimo 7 días
        const monto = Math.abs(uso.amount_cents);
        const att = `${params.intento}:promo:${uso.id}`;
        const { rowCount } = await client.query(
          `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, expires_at, created_at)
           VALUES($1, 'reverso', 'promo', $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (buyer_phone, attempt) WHERE attempt IS NOT NULL DO NOTHING`,
          [phone, monto, params.orderId, att, params.nota, params.actor, min7Dias.toISOString(), nowIso],
        );
        if (rowCount) devueltoPromo += monto;
      }
    } else {
      const monto = Math.abs(uso.amount_cents);
      const att = `${params.intento}:soporte:${uso.id}`;
      const { rowCount } = await client.query(
        `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, created_at)
         VALUES($1, 'reverso', 'soporte', $2, $3, $4, $5, $6, $7)
         ON CONFLICT (buyer_phone, attempt) WHERE attempt IS NOT NULL DO NOTHING`,
        [phone, monto, params.orderId, att, params.nota, params.actor, nowIso],
      );
      if (rowCount) devueltoSoporte += monto;
    }
  }
  return { devueltoPromo, devueltoSoporte };
}

/**
 * 035 A2 · Revierte un premio promocional (ej. referido devuelto) imputándolo contra su lote.
 * Nunca deja el lote en negativo: si ya se gastó total o parcialmente, la diferencia queda en `wallet_promo_debts`.
 */
export async function revertirPremioPromoLote(client: PoolClient, params: {
  contacto: string;
  orderId: string;
  premioCentimos: number;
  intento: string;
  nota: string;
  ahora?: Date;
}) {
  const phone = normalizarCelular(params.contacto);
  if (!phone || params.premioCentimos <= 0) return { revertidoLote: 0, deudaGenerada: 0 };
  const ahora = params.ahora ?? ahoraLima();
  const nowIso = ahora.toISOString();

  await client.query("SELECT pg_advisory_xact_lock(hashtext('wallet:' || $1))", [phone]);

  const dup = await client.query("SELECT 1 FROM wallet_movements WHERE buyer_phone=$1 AND attempt=$2", [phone, params.intento]);
  if (dup.rowCount) return { revertidoLote: 0, deudaGenerada: 0 };

  const { rows: [lot] } = await client.query<{ id: string; disp: number }>(
    `SELECT m.id,
            GREATEST(0, m.amount_cents - coalesce((
              SELECT sum(a.amount_cents) FROM wallet_allocations a WHERE a.lot_movement_id = m.id
            ), 0))::int AS disp
       FROM wallet_movements m
      WHERE m.buyer_phone=$1 AND m.order_id=$2 AND m.kind='abono_promo' AND m.amount_cents > 0
      ORDER BY m.created_at DESC LIMIT 1`,
    [phone, params.orderId],
  );

  const disponible = lot?.disp ?? 0;
  const tomarDeLote = Math.min(params.premioCentimos, disponible);
  const deuda = params.premioCentimos - tomarDeLote;

  if (tomarDeLote > 0 && lot) {
    const { rows: [revMov] } = await client.query<{ id: string }>(
      `INSERT INTO wallet_movements(buyer_phone, kind, wallet_type, amount_cents, order_id, attempt, note, created_by, created_at)
       VALUES($1, 'reverso', 'promo', $2, $3, $4, $5, 'sistema', $6)
       RETURNING id`,
      [phone, -tomarDeLote, params.orderId, params.intento, params.nota, nowIso],
    );
    await client.query(
      "INSERT INTO wallet_allocations(usage_movement_id, lot_movement_id, amount_cents, created_at) VALUES($1,$2,$3,$4)",
      [revMov.id, lot.id, tomarDeLote, nowIso],
    );
  } else {
    // Registrar marca idempotente aunque todo haya pasado a deuda
    await client.query(
      `INSERT INTO wallet_promo_debts(buyer_phone, debt_cents, updated_at) VALUES($1, 0, $2) ON CONFLICT (buyer_phone) DO NOTHING`,
      [phone, nowIso],
    );
  }

  if (deuda > 0) {
    await client.query(
      `INSERT INTO wallet_promo_debts(buyer_phone, debt_cents, updated_at)
       VALUES($1, $2, $3)
       ON CONFLICT (buyer_phone) DO UPDATE SET debt_cents = wallet_promo_debts.debt_cents + $2, updated_at = $3`,
      [phone, deuda, nowIso],
    );
  }

  return { revertidoLote: tomarDeLote, deudaGenerada: deuda };
}
