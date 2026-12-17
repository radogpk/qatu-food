import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";

process.env.QATU_RELOJ_PRUEBA = "2026-12-14T14:00:00-05:00";

const { openCart, reviewCart, confirmOrder } = await import("../../src/compra-servidor/compras.ts");
const { abonarSaldo, consultarSaldo, descontarSaldo, revertirUsoSaldoPedido } = await import("../../src/soporte/saldo.ts");
const { cancelarPedidoPorComprador } = await import("../../src/soporte/cancelaciones.ts");
const { actualizarPresupuestoAdmin, estadoPresupuestoMensual, guardarPromocion, liberarPresupuestosPedido } = await import("../../src/marketing/promociones.ts");
const { obtenerOCrearCodigoReferido, premiarReferidoAlEntregar, revertirReferidoPorDevolucion } = await import("../../src/marketing/referidos.ts");
const { ahoraLima } = await import("../../src/lib/reloj.ts");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

before(async () => {
  await pool.query("UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, busy_extra_minutes=0, auto_busy_extra_minutes=0, capacity_active=50 WHERE id='A1'");
  await pool.query("UPDATE marketing_promotions SET active=false");
});

after(async () => {
  await pool.end();
});

async function abrirCarritoA1() {
  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  return openCart(pool, { branchId: "A1", entryToken: b.tok });
}

test("035 A1 · Lotes FIFO: lote vencido no consume abono nuevo; uso en 2 lotes y vencimiento parcial", async () => {
  const phone = "985000101";
  await pool.query("DELETE FROM wallet_promo_debts WHERE buyer_phone=$1", [phone]);
  await pool.query("DELETE FROM wallet_movements WHERE buyer_phone=$1", [phone]);

  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const { rows: [ordRow] } = await pool.query("SELECT id FROM orders LIMIT 1");
  const ordId = ordRow?.id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const dia0 = new Date("2026-10-01T12:00:00-05:00");
    const dia10 = new Date("2026-10-11T12:00:00-05:00");
    const dia70 = new Date("2026-12-10T12:00:00-05:00");

    // Ejemplo exacto del plan: abono A de S/ 5 usado el día 10; día 61 vence A; día 70 llega abono B de S/ 5 -> saldo = S/ 5
    await abonarSaldo(client, { contacto: phone, centimos: 500, tipo: "abono_promo", intento: "a1-lote-a", actor: "test", ahora: dia0 });
    await descontarSaldo(client, { contacto: phone, maximoCentimos: 500, orderId: ordId, intento: "a1-uso-a", ahora: dia10 });
    await abonarSaldo(client, { contacto: phone, centimos: 500, tipo: "abono_promo", intento: "a1-lote-b", actor: "test", ahora: dia70 });

    const sDia70 = await consultarSaldo(client, phone, dia70);
    assert.equal(sDia70.saldoPromoCentimos, 500, "El lote A vencido no debe comerse el lote B nuevo");

    // Uso que toma de dos lotes en orden FIFO y vencimiento con remanente
    const phone2 = "985000102";
    await client.query("DELETE FROM wallet_movements WHERE buyer_phone=$1", [phone2]);
    await abonarSaldo(client, {
      contacto: phone2, centimos: 300, tipo: "abono_promo",
      expiresAt: new Date("2026-12-20T12:00:00-05:00"), intento: "lote-1", actor: "test", ahora: dia70,
    });
    await abonarSaldo(client, {
      contacto: phone2, centimos: 500, tipo: "abono_promo",
      expiresAt: new Date("2027-01-20T12:00:00-05:00"), intento: "lote-2", actor: "test", ahora: dia70,
    });
    // Gasta 200 -> quedan 100 en lote 1 y 500 en lote 2; luego gasta 200 -> 100 de lote 1 + 100 de lote 2 = 400 en lote 2
    await descontarSaldo(client, { contacto: phone2, maximoCentimos: 200, orderId: ordId, intento: "uso-p1", ahora: dia70 });
    await descontarSaldo(client, { contacto: phone2, maximoCentimos: 200, orderId: ordId, intento: "uso-p2", ahora: dia70 });
    const s2 = await consultarSaldo(client, phone2, dia70);
    assert.equal(s2.saldoPromoCentimos, 400);

    // Lote 3 con remanente que vence sin afectar al lote 2
    await abonarSaldo(client, {
      contacto: phone2, centimos: 150, tipo: "abono_promo",
      expiresAt: new Date("2026-12-15T12:00:00-05:00"), intento: "lote-3", actor: "test", ahora: dia70,
    });
    const trasVenc3 = await consultarSaldo(client, phone2, new Date("2026-12-25T12:00:00-05:00"));
    assert.equal(trasVenc3.saldoPromoCentimos, 400, "Lote 3 vencido con remanente deja lote 2 intacto");
    await client.query("COMMIT");
  } finally {
    client.release();
  }
  assert.ok(prod.id);
});

test("035 A2 · Cancelación devuelve promo con vencimiento original o 7 días, mixto promo+soporte y deuda referido", async () => {
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const phone = "985000201";
  await pool.query("DELETE FROM wallet_promo_debts WHERE buyer_phone=$1", [phone]);
  await pool.query("DELETE FROM wallet_movements WHERE buyer_phone=$1", [phone]);

  // 1) Pedido mixto: promo 300 (vence en 30 días) + soporte 500
  const expOriginal = new Date(ahoraLima().getTime() + 30 * 86_400_000);
  const cSetup = await pool.connect();
  try {
    await cSetup.query("BEGIN");
    await abonarSaldo(cSetup, { contacto: phone, centimos: 300, tipo: "abono_promo", expiresAt: expOriginal, intento: `mix-p-${Date.now()}`, actor: "test" });
    await abonarSaldo(cSetup, { contacto: phone, centimos: 500, tipo: "abono_soporte", intento: `mix-s-${Date.now()}`, actor: "test" });
    await cSetup.query("COMMIT");
  } finally {
    cSetup.release();
  }

  const cart = await abrirCarritoA1();
  const rev = await reviewCart(pool, {
    cartToken: cart.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
    usarSaldo: true,
  }, phone);
  const ord = await confirmOrder(pool, {
    cartToken: cart.cartToken,
    revision: rev.revision,
    intento: `mix-ord-${Date.now()}`,
    nombre: "Mixto",
    contacto: phone,
  }, phone);

  const sDurante = await consultarSaldo(pool, phone);
  assert.equal(sDurante.saldoPromoCentimos, 0);

  // Cancelar: devuelve promo a promo con vencimiento original (30d) y soporte a soporte
  await cancelarPedidoPorComprador(pool, ord.trackingToken, "Ya no lo necesito");
  const sTrasCancel = await consultarSaldo(pool, phone);
  assert.equal(sTrasCancel.saldoPromoCentimos, 300, "Promo debe volver como promo");
  assert.equal(sTrasCancel.saldoSoporteCentimos, Math.max(0, 500 - (rev.saldoUsadoCentimos ?? 0)) + Math.max(0, (rev.saldoUsadoCentimos ?? 0) - 300));
  assert.ok(sTrasCancel.proximoVencimientoPromo);
  assert.equal(new Date(sTrasCancel.proximoVencimientoPromo).getTime(), expOriginal.getTime());

  // 2) Cancelar después del vencimiento -> otorga 7 días desde cancelación
  const phoneExp = "985000202";
  await pool.query("DELETE FROM wallet_movements WHERE buyer_phone=$1", [phoneExp]);
  const cExp = await pool.connect();
  const hace10d = new Date(ahoraLima().getTime() - 10 * 86_400_000);
  const venciaHace2d = new Date(ahoraLima().getTime() - 2 * 86_400_000);
  try {
    await cExp.query("BEGIN");
    await abonarSaldo(cExp, { contacto: phoneExp, centimos: 400, tipo: "abono_promo", expiresAt: venciaHace2d, intento: `exp-p-${Date.now()}`, actor: "test", ahora: hace10d });
    const fakeOrdId = (await cExp.query("SELECT id FROM orders LIMIT 1")).rows[0].id;
    await descontarSaldo(cExp, { contacto: phoneExp, maximoCentimos: 400, orderId: fakeOrdId, intento: `exp-u-${Date.now()}`, ahora: hace10d });
    const revRes = await revertirUsoSaldoPedido(cExp, {
      contacto: phoneExp, orderId: fakeOrdId, intento: `exp-r-${Date.now()}`, nota: "Cancelado tras vencer", actor: "test",
    });
    assert.equal(revRes.devueltoPromo, 400);
    const sRes = await consultarSaldo(cExp, phoneExp, ahoraLima());
    assert.equal(sRes.saldoPromoCentimos, 400);
    const diffDias = (new Date(sRes.proximoVencimientoPromo).getTime() - ahoraLima().getTime()) / 86_400_000;
    assert.ok(diffDias >= 6.9 && diffDias <= 7.1, "Debe dar 7 días desde cancelación");
    await cExp.query("ROLLBACK");
  } finally {
    cExp.release();
  }

  // 3) Reverso de premio de referido ya gastado -> genera deuda promo y NO toca soporte
  const invitor = "985000203";
  const invitee = `9${Math.floor(10000000 + Math.random() * 89999999)}`;
  await pool.query("DELETE FROM wallet_promo_debts WHERE buyer_phone=$1", [invitor]);
  await pool.query("DELETE FROM wallet_movements WHERE buyer_phone=$1", [invitor]);
  await pool.query("DELETE FROM marketing_referrals WHERE referrer_phone=$1", [invitor]);
  const cod = await obtenerOCrearCodigoReferido(pool, invitor);
  const qty = Math.max(2, Math.ceil(4000 / prod.price_cents));
  const cRef = await abrirCarritoA1();
  const rRef = await reviewCart(pool, {
    cartToken: cRef.cartToken, items: [{ productId: prod.id, quantity: qty }], medioPago: "efectivo", codigoReferido: cod, dispositivo: `d-${invitee}`,
  }, invitee);
  const oRef = await confirmOrder(pool, {
    cartToken: cRef.cartToken, revision: rRef.revision, intento: `refd-${Date.now()}`, nombre: "Inv", contacto: invitee, dispositivo: `d-${invitee}`,
  }, invitee);
  const { rows: [ordRefRow] } = await pool.query("SELECT id FROM orders WHERE reference=$1", [oRef.reference]);

  const cD = await pool.connect();
  try {
    await cD.query("BEGIN");
    await premiarReferidoAlEntregar(cD, ordRefRow.id);
    // Invitador recibe S/ 5 soporte y gasta sus S/ 5 promo del premio
    await abonarSaldo(cD, { contacto: invitor, centimos: 500, tipo: "abono_soporte", intento: `sop-keep-${Date.now()}`, actor: "test" });
    await descontarSaldo(cD, { contacto: invitor, maximoCentimos: 500, orderId: ordRefRow.id, intento: `gasta-premio-${Date.now()}` });
    await revertirReferidoPorDevolucion(cD, ordRefRow.id, "Devolución total");
    const sFinal = await consultarSaldo(cD, invitor);
    assert.equal(sFinal.saldoPromoCentimos, 0);
    assert.equal(sFinal.saldoSoporteCentimos, 500, "El saldo de soporte nunca se toca por deuda promocional");
    assert.equal(sFinal.deudaPromoCentimos, 500, "Debe registrar deuda promocional de S/ 5");

    // Próximo abono promo de S/ 8 absorbe la deuda de S/ 5 y deja S/ 3
    await abonarSaldo(cD, { contacto: invitor, centimos: 800, tipo: "abono_promo", intento: `comp-deuda-${Date.now()}`, actor: "test" });
    const sComp = await consultarSaldo(cD, invitor);
    assert.equal(sComp.saldoPromoCentimos, 300);
    assert.equal(sComp.deudaPromoCentimos, 0);
    await cD.query("COMMIT");
  } finally {
    cD.release();
  }
});

test("035 A3 · Cancelar libera presupuesto mensual de forma idempotente y reactiva promos", async () => {
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const presAntes = await estadoPresupuestoMensual(pool);
  const pPlat = await guardarPromocion(pool, {
    nombre: "Plat A3",
    pagador: "plataforma",
    tipo: "porcentaje",
    descuentoPct: 25,
    minimoCentimos: 0,
    iniciaEn: "2026-12-10T00:00:00-05:00",
    terminaEn: "2026-12-20T23:59:00-05:00",
    activo: true,
  }, null);
  const desc = Math.round((prod.price_cents * 25) / 100);
  try {
    await actualizarPresupuestoAdmin(pool, { topeCentimos: presAntes.gastadoCentimos + desc });

    const c = await abrirCarritoA1();
    const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
    assert.equal(r.promo?.id, pPlat.id);
    const o = await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `a3-${Date.now()}`, nombre: "A3", contacto: "985000301" });

    // Presupuesto al 100% -> corte activo
    const lleno = await estadoPresupuestoMensual(pool);
    assert.equal(lleno.cortado100, true);

    // Cancelar libera presupuesto y la promo vuelve a mostrarse
    await cancelarPedidoPorComprador(pool, o.trackingToken, "Cancelo A3");
    const trasCancel = await estadoPresupuestoMensual(pool);
    assert.equal(trasCancel.cortado100, false);
    assert.equal(trasCancel.gastadoCentimos, presAntes.gastadoCentimos);

    // Liberar dos veces el mismo pedido resta una sola vez
    const { rows: [ordRow] } = await pool.query("SELECT id FROM orders WHERE reference=$1", [o.reference]);
    const cl = await pool.connect();
    try {
      await cl.query("BEGIN");
      const dup = await liberarPresupuestosPedido(cl, ordRow.id, 1);
      assert.equal(dup.totalLiberado, 0, "Liberar dos veces no debe restar de nuevo");
      await cl.query("COMMIT");
    } finally {
      cl.release();
    }
  } finally {
    await pool.query("UPDATE marketing_promotions SET active=false WHERE id=$1", [pPlat.id]);
    await actualizarPresupuestoAdmin(pool, { topeCentimos: Math.max(500000, presAntes.topeCentimos) });
  }
});
