// 040 C.2 + D2 · Respalda y borra pedidos, cuentas, sesiones, saldos, referidos, sellos, soporte y lista de espera del ensayo público dejando 0 datos personales.
// Uso: node --env-file=.env.local scripts/cerrar-ensayo-publico.mjs [--si] [--base-remota]
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { opcionesConexionPg, resolverConexionScript } from "./db.mjs";

function normalizarCelular(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("51")) return d.slice(2);
  return d;
}

export async function cerrarEnsayoPublico(pool, opciones = {}) {
  const dbUrl = opciones.dbUrl ?? pool?.options?.connectionString ?? process.env.DATABASE_URL;
  let respaldo = null;
  if (!opciones.omitirRespaldo) {
    if (!dbUrl) {
      throw new Error("Falta DATABASE_URL para ejecutar el respaldo previo obligatorio.");
    }
    const salida = execFileSync(
      process.execPath,
      ["scripts/respaldo-programado.mjs", "--solo-una-vez"],
      {
        encoding: "utf8",
        env: { ...process.env, DATABASE_URL: dbUrl },
      },
    );
    respaldo = JSON.parse(salida);
  }

  const client = await pool.connect();
  const reporteTablas = [];
  const borrarSiExiste = async (tabla, sql, params = []) => {
    const { rows: [reg] } = await client.query("SELECT to_regclass($1) IS NOT NULL AS existe", [`public.${tabla}`]);
    if (!reg?.existe) {
      reporteTablas.push({ tabla, existe: false, borradas: 0 });
      return 0;
    }
    const res = await client.query(sql, params);
    const borradas = res.rowCount ?? 0;
    reporteTablas.push({ tabla, existe: true, borradas });
    return borradas;
  };

  try {
    await client.query("BEGIN");
    const { rows: ords } = await client.query(
      "SELECT id, reference, buyer_id, buyer_contact, buyer_phone_norm FROM orders WHERE es_prueba = true",
    );
    const ids = ords.map(o => o.id);
    const refs = ords.map(o => o.reference).filter(Boolean);

    const { rows: reales } = await client.query(
      "SELECT DISTINCT buyer_id, buyer_contact, buyer_phone_norm FROM orders WHERE es_prueba = false",
    );
    const phonesReales = new Set();
    const buyerIdsReales = new Set();
    for (const r of reales) {
      if (r.buyer_id) buyerIdsReales.add(r.buyer_id);
      for (const c of [r.buyer_phone_norm, r.buyer_contact, normalizarCelular(r.buyer_contact)]) {
        if (c && String(c).trim()) phonesReales.add(String(c).trim());
      }
    }

    const phonesPruebaSet = new Set();
    const buyerIdsPruebaSet = new Set();
    for (const o of ords) {
      if (o.buyer_id && !buyerIdsReales.has(o.buyer_id)) buyerIdsPruebaSet.add(o.buyer_id);
      for (const c of [o.buyer_phone_norm, o.buyer_contact, normalizarCelular(o.buyer_contact)]) {
        const s = String(c ?? "").trim();
        if (s && !phonesReales.has(s)) phonesPruebaSet.add(s);
      }
    }
    const phonesSoloPrueba = [...phonesPruebaSet];
    const buyerIdsSoloPrueba = [...buyerIdsPruebaSet];

    if (phonesSoloPrueba.length > 0) {
      const { rows: bRows } = await client.query(
        "SELECT id FROM buyers WHERE phone = ANY($1::text[])",
        [phonesSoloPrueba],
      );
      for (const b of bRows) {
        if (b.id && !buyerIdsReales.has(b.id)) buyerIdsSoloPrueba.push(b.id);
      }
    }
    const buyerIdsUnicos = [...new Set(buyerIdsSoloPrueba)];

    if (ids.length > 0) {
      await borrarSiExiste(
        "support_evidence",
        "DELETE FROM support_evidence WHERE case_id IN (SELECT id FROM support_cases WHERE order_id = ANY($1::uuid[]))",
        [ids],
      );
      await borrarSiExiste("support_cases", "DELETE FROM support_cases WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("order_chat_messages", "DELETE FROM order_chat_messages WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("order_reviews", "DELETE FROM order_reviews WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("payment_proofs", "DELETE FROM payment_proofs WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("push_devices", "DELETE FROM push_devices WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("delivery_positions", "DELETE FROM delivery_positions WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("delivery_events", "DELETE FROM delivery_events WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("delivery_offers", "DELETE FROM delivery_offers WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("delivery_rider_releases", "DELETE FROM delivery_rider_releases WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("delivery_trips", "DELETE FROM delivery_trips WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("coupon_redemptions", "DELETE FROM coupon_redemptions WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("marketing_budget_ledger", "DELETE FROM marketing_budget_ledger WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste(
        "marketing_referrals",
        "DELETE FROM marketing_referrals WHERE order_id = ANY($1::uuid[]) OR referrer_phone = ANY($2::text[]) OR invitee_phone = ANY($2::text[])",
        [ids, phonesSoloPrueba],
      );
      await borrarSiExiste(
        "wallet_allocations",
        `DELETE FROM wallet_allocations
         WHERE usage_movement_id IN (SELECT id FROM wallet_movements WHERE order_id = ANY($1::uuid[]) OR buyer_phone = ANY($2::text[]))
            OR lot_movement_id IN (SELECT id FROM wallet_movements WHERE order_id = ANY($1::uuid[]) OR buyer_phone = ANY($2::text[]))`,
        [ids, phonesSoloPrueba],
      );
      await borrarSiExiste(
        "wallet_movements",
        "DELETE FROM wallet_movements WHERE order_id = ANY($1::uuid[]) OR buyer_phone = ANY($2::text[])",
        [ids, phonesSoloPrueba],
      );
      await borrarSiExiste("order_events", "DELETE FROM order_events WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("order_items", "DELETE FROM order_items WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("ledger", "DELETE FROM ledger WHERE order_id = ANY($1::uuid[])", [ids]);
      await borrarSiExiste("complaints", "DELETE FROM complaints WHERE order_reference = ANY($1::text[])", [refs]);
      await borrarSiExiste("admin_audit", "DELETE FROM admin_audit WHERE entidad_id = ANY($1::text[])", [[...ids.map(String), ...refs]]);
      await borrarSiExiste("orders", "DELETE FROM orders WHERE id = ANY($1::uuid[])", [ids]);
    }

    if (buyerIdsUnicos.length > 0) {
      await borrarSiExiste("buyer_sessions", "DELETE FROM buyer_sessions WHERE buyer_id = ANY($1::uuid[])", [buyerIdsUnicos]);
      await borrarSiExiste("buyer_addresses", "DELETE FROM buyer_addresses WHERE buyer_id = ANY($1::uuid[])", [buyerIdsUnicos]);
    }
    if (phonesSoloPrueba.length > 0) {
      await borrarSiExiste("buyer_codes", "DELETE FROM buyer_codes WHERE phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste(
        "legal_acceptances",
        "DELETE FROM legal_acceptances WHERE actor_type = 'comprador' AND actor_ref = ANY($1::text[])",
        [phonesSoloPrueba],
      );
      await borrarSiExiste("wallet_promo_debts", "DELETE FROM wallet_promo_debts WHERE buyer_phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste("marketing_consents", "DELETE FROM marketing_consents WHERE buyer_phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste("marketing_news", "DELETE FROM marketing_news WHERE buyer_phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste("marketing_referral_codes", "DELETE FROM marketing_referral_codes WHERE buyer_phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste("marketing_stamp_cards", "DELETE FROM marketing_stamp_cards WHERE buyer_phone = ANY($1::text[])", [phonesSoloPrueba]);
      await borrarSiExiste("sms_simulado", "DELETE FROM sms_simulado WHERE destinatario = ANY($1::text[])", [phonesSoloPrueba]);
    }
    if (buyerIdsUnicos.length > 0 || phonesSoloPrueba.length > 0) {
      await borrarSiExiste(
        "buyers",
        "DELETE FROM buyers WHERE id = ANY($1::uuid[]) OR phone = ANY($2::text[])",
        [buyerIdsUnicos, phonesSoloPrueba],
      );
    }
    if (refs.length > 0 || phonesSoloPrueba.length > 0) {
      await borrarSiExiste(
        "correo_simulado",
        "DELETE FROM correo_simulado WHERE referencia = ANY($1::text[]) OR destinatario = ANY($2::text[])",
        [refs, phonesSoloPrueba],
      );
    }

    const esperaBorrada = await borrarSiExiste("pilot_waitlist", "DELETE FROM pilot_waitlist");
    await borrarSiExiste("rate_limits", "DELETE FROM rate_limits");

    await client.query("COMMIT");
    return {
      respaldo,
      pedidosBorrados: ids.length,
      compradoresBorrados: buyerIdsUnicos.length,
      celularesLimpiados: phonesSoloPrueba.length,
      esperaBorrada,
      tablas: reporteTablas,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const esPrincipal = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (esPrincipal) {
  const args = process.argv.slice(2);
  if (!args.includes("--si")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const resp = await rl.question("¿Borrar pedidos y datos de contacto del ensayo público? Escribe SI para continuar: ");
    rl.close();
    if (resp.trim() !== "SI") {
      console.log("Operación cancelada.");
      process.exit(0);
    }
  }
  const conn = resolverConexionScript(args);
  const pool = new pg.Pool(opcionesConexionPg(conn.url));
  try {
    const res = await cerrarEnsayoPublico(pool, { dbUrl: conn.url });
    console.log(JSON.stringify(res, null, 2));
  } finally {
    await pool.end();
  }
}
