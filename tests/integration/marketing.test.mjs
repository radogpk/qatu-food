import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import pg from "pg";

process.env.QATU_RELOJ_PRUEBA = "2026-12-14T14:00:00-05:00";

const { openCart, reviewCart, confirmOrder } = await import("../../src/compra-servidor/compras.ts");
const { guardarBannerAdmin, listarBannersVigentes, eliminarBannerAdmin } = await import("../../src/marketing/banners.ts");
const {
  actualizarPresupuestoAdmin,
  estadoPresupuestoMensual,
  guardarPromocion,
} = await import("../../src/marketing/promociones.ts");
const {
  obtenerOCrearCodigoReferido,
  premiarReferidoAlEntregar,
  revertirReferidoPorDevolucion,
} = await import("../../src/marketing/referidos.ts");
const {
  guardarProgramaSellos,
  sumarSelloAlEntregar,
} = await import("../../src/marketing/fidelizacion.ts");
const {
  actualizarConsentimientoMarketing,
  enviarNovedadMarketing,
} = await import("../../src/marketing/novedades.ts");
const { consultarMetricasMarketing, registrarEventoMarketing } = await import("../../src/marketing/medicion.ts");
const { abonarSaldo, consultarSaldo, descontarSaldo } = await import("../../src/soporte/saldo.ts");
const { ahoraLima } = await import("../../src/lib/reloj.ts");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

before(async () => {
  await pool.query("UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, busy_extra_minutes=0, auto_busy_extra_minutes=0, capacity_active=50 WHERE id='A1'");
  await pool.query("UPDATE marketing_promotions SET active=false");
});

after(async () => {
  await pool.query("UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, busy_extra_minutes=0, auto_busy_extra_minutes=0, capacity_active=8 WHERE id='A1'");
  await pool.end();
});

async function abrirCarritoA1() {
  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  return openCart(pool, { branchId: "A1", entryToken: b.tok });
}

test("034 AC-02 · Banner programado aparece solo en sus fechas y respeta vertical o zona", async () => {
  const b = await guardarBannerAdmin(pool, {
    titulo: "Banner Programado 034",
    subtitulo: "Solo Centro",
    altText: "Banner de prueba en Centro",
    colorFondo: "#FF4D00",
    destinoTipo: "coleccion",
    destinoValor: "menos-de-15",
    vertical: "restaurantes",
    zona: "Centro",
    iniciaEn: "2026-12-14T13:00:00-05:00",
    terminaEn: "2026-12-14T16:00:00-05:00",
    orden: 1,
    activo: true,
  });

  try {
    const antes = await listarBannersVigentes(pool, { vertical: "restaurantes", zona: "Centro", ahora: new Date("2026-12-14T12:00:00-05:00") });
    assert.ok(!antes.some(x => x.id === b.id), "No debe aparecer antes de starts_at");

    const durante = await listarBannersVigentes(pool, { vertical: "restaurantes", zona: "Centro", ahora: new Date("2026-12-14T14:00:00-05:00") });
    assert.ok(durante.some(x => x.id === b.id), "Debe aparecer durante su ventana");

    const otraZona = await listarBannersVigentes(pool, { vertical: "restaurantes", zona: "Belén", ahora: new Date("2026-12-14T14:00:00-05:00") });
    assert.ok(!otraZona.some(x => x.id === b.id), "No debe aparecer en otra zona");

    const despues = await listarBannersVigentes(pool, { vertical: "restaurantes", zona: "Centro", ahora: new Date("2026-12-14T17:00:00-05:00") });
    assert.ok(!despues.some(x => x.id === b.id), "Debe desaparecer después de ends_at");
  } finally {
    await eliminarBannerAdmin(pool, b.id);
  }
});

test("034 AC-03, AC-04 & AC-10 · Promo 2x1 del local, cofinanciada 50/50 y aislamiento 403 por sede", async () => {
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const { rows: [otraSede] } = await pool.query("SELECT id FROM branches WHERE id <> 'A1' LIMIT 1");
  if (otraSede) {
    await assert.rejects(
      () => guardarPromocion(pool, {
        branchId: otraSede.id,
        nombre: "Intrusión B1",
        tipo: "porcentaje",
        descuentoPct: 10,
        iniciaEn: "2026-12-14T00:00:00-05:00",
        terminaEn: "2026-12-20T23:59:00-05:00",
      }, "A1"),
      err => err.code === "SIN_PERMISO" && err.status === 403,
    );
  }

  // Promo 2x1 del local
  const p2x1 = await guardarPromocion(pool, {
    nombre: "2x1 Plato A1",
    tipo: "dos_por_uno",
    productIds: [prod.id],
    iniciaEn: "2026-12-14T00:00:00-05:00",
    terminaEn: "2026-12-20T23:59:00-05:00",
    activo: true,
  }, "A1");

  const c1 = await abrirCarritoA1();
  const r1 = await reviewCart(pool, {
    cartToken: c1.cartToken,
    items: [{ productId: prod.id, quantity: 2 }],
    medioPago: "efectivo",
  });
  assert.equal(r1.promo?.id, p2x1.id);
  assert.equal(r1.promo?.descuentoProductosCentimos, prod.price_cents);
  assert.equal(r1.productosCentimos, prod.price_cents, "El servidor cobra 1 de 2 platos");

  const o1 = await confirmOrder(pool, {
    cartToken: c1.cartToken,
    revision: r1.revision,
    intento: `p2x1-${Date.now()}`,
    nombre: "Cliente 2x1",
    contacto: "987111222",
  });
  const { rows: [ord1] } = await pool.query("SELECT promo_local_cents, promo_platform_cents FROM orders WHERE reference=$1", [o1.reference]);
  assert.equal(ord1.promo_local_cents, prod.price_cents);
  assert.equal(ord1.promo_platform_cents, 0);

  await pool.query("UPDATE marketing_promotions SET active=false WHERE id=$1", [p2x1.id]);

  // Promo cofinanciada 50/50
  const pCof = await guardarPromocion(pool, {
    nombre: "Cofinanciada 50/50",
    pagador: "cofinanciada",
    branchId: "A1",
    porcentajeLocal: 50,
    tipo: "porcentaje",
    descuentoPct: 20,
    minimoCentimos: 0,
    iniciaEn: "2026-12-14T00:00:00-05:00",
    terminaEn: "2026-12-20T23:59:00-05:00",
    activo: true,
  }, null);

  const c2 = await abrirCarritoA1();
  const r2 = await reviewCart(pool, {
    cartToken: c2.cartToken,
    items: [{ productId: prod.id, quantity: 2 }],
    medioPago: "efectivo",
  });
  const o2 = await confirmOrder(pool, {
    cartToken: c2.cartToken,
    revision: r2.revision,
    intento: `pcof-${Date.now()}`,
    nombre: "Cliente Cof",
    contacto: "987111333",
  });
  await pool.query("UPDATE marketing_promotions SET active=false WHERE id=$1", [pCof.id]);
  const { rows: [ord2] } = await pool.query("SELECT promo_discount_cents, promo_local_cents, promo_platform_cents FROM orders WHERE reference=$1", [o2.reference]);
  assert.ok(ord2.promo_discount_cents > 0);
  assert.equal(ord2.promo_local_cents + ord2.promo_platform_cents, ord2.promo_discount_cents);
  assert.equal(ord2.promo_local_cents, Math.round(ord2.promo_discount_cents / 2));
});

test("034 AC-05 · Corte automático al 100% del presupuesto oculta promos de plataforma y mantiene las del local", async () => {
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const presAntes = await estadoPresupuestoMensual(pool);
  const pPlat = await guardarPromocion(pool, {
    nombre: "Plataforma 30%",
    pagador: "plataforma",
    tipo: "porcentaje",
    descuentoPct: 30,
    iniciaEn: "2026-12-14T00:00:00-05:00",
    terminaEn: "2026-12-20T23:59:00-05:00",
    activo: true,
  }, null);
  const pLoc = await guardarPromocion(pool, {
    nombre: "Local 10%",
    tipo: "porcentaje",
    descuentoPct: 10,
    iniciaEn: "2026-12-14T00:00:00-05:00",
    terminaEn: "2026-12-20T23:59:00-05:00",
    activo: true,
  }, "A1");

  try {
    // Agotar presupuesto (tope = gastado actual)
    await actualizarPresupuestoAdmin(pool, { topeCentimos: presAntes.gastadoCentimos });
    const est = await estadoPresupuestoMensual(pool);
    assert.equal(est.cortado100, true);

    const c = await abrirCarritoA1();
    const r = await reviewCart(pool, {
      cartToken: c.cartToken,
      items: [{ productId: prod.id, quantity: 1 }],
      medioPago: "efectivo",
    });
    assert.equal(r.promo?.id, pLoc.id, "Con presupuesto agotado debe aplicarse la promo del local, no la de plataforma");
  } finally {
    await actualizarPresupuestoAdmin(pool, { topeCentimos: Math.max(500000, presAntes.topeCentimos) });
    await pool.query("UPDATE marketing_promotions SET active=false WHERE id = ANY($1::uuid[])", [[pPlat.id, pLoc.id]]);
  }
});

test("034 AC-06 & AC-07 · Referidos con antifraude, reverso y saldo promocional 60d gastado primero", async () => {
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const qtyMin = Math.max(2, Math.ceil(4000 / prod.price_cents));

  const telInvitador = "987555101";
  const telInvitado = `9${Math.floor(10000000 + Math.random() * 89999999)}`;
  const devUnico = `dev-${telInvitado}`;
  await pool.query("DELETE FROM wallet_movements WHERE buyer_phone IN ($1, $2)", [telInvitador, telInvitado]);
  await pool.query("DELETE FROM wallet_promo_debts WHERE buyer_phone IN ($1, $2)", [telInvitador, telInvitado]);
  await pool.query("DELETE FROM marketing_referrals WHERE referrer_phone=$1 OR invitee_phone=$2", [telInvitador, telInvitado]);

  const codigo = await obtenerOCrearCodigoReferido(pool, telInvitador);

  // Mismo teléfono no recibe descuento ni premio
  const cSelf = await abrirCarritoA1();
  const rSelf = await reviewCart(pool, {
    cartToken: cSelf.cartToken,
    items: [{ productId: prod.id, quantity: qtyMin }],
    medioPago: "efectivo",
    codigoReferido: codigo,
  }, telInvitador);
  assert.equal(rSelf.referido, undefined, "Mismo celular no puede usar su propio código");

  // Invitado válido
  const cInv = await abrirCarritoA1();
  const rInv = await reviewCart(pool, {
    cartToken: cInv.cartToken,
    items: [{ productId: prod.id, quantity: qtyMin }],
    medioPago: "efectivo",
    codigoReferido: codigo,
    dispositivo: devUnico,
  }, telInvitado);
  assert.equal(rInv.referido?.descuentoCentimos, 500, `Referido esperado 500, rInv=${JSON.stringify(rInv.referido)}`);

  const oInv = await confirmOrder(pool, {
    cartToken: cInv.cartToken,
    revision: rInv.revision,
    intento: `ref-${Date.now()}`,
    nombre: "Invitado 034",
    contacto: telInvitado,
    dispositivo: devUnico,
  }, telInvitado);

  const { rows: [ordRow] } = await pool.query("SELECT id FROM orders WHERE reference=$1", [oInv.reference]);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const prem = await premiarReferidoAlEntregar(client, ordRow.id, ahoraLima());
    assert.equal(prem.premiado, true);
    await client.query("COMMIT");
  } finally {
    client.release();
  }

  // AC-07: saldo promocional 500 + soporte 500 -> al descontar 500 se gasta promo primero
  const clientW = await pool.connect();
  try {
    await clientW.query("BEGIN");
    await abonarSaldo(clientW, {
      contacto: telInvitador,
      centimos: 500,
      tipo: "abono_soporte",
      intento: `sop-${Date.now()}`,
      actor: "test",
    });
    const antes = await consultarSaldo(clientW, telInvitador, ahoraLima());
    assert.equal(antes.saldoPromoCentimos, 500);
    assert.equal(antes.saldoSoporteCentimos, 500);

    await descontarSaldo(clientW, {
      contacto: telInvitador,
      maximoCentimos: 500,
      orderId: ordRow.id,
      intento: `uso-${Date.now()}`,
    });
    const despues = await consultarSaldo(clientW, telInvitador, ahoraLima());
    assert.equal(despues.saldoPromoCentimos, 0, "El saldo promocional debe gastarse antes que el de soporte");
    assert.equal(despues.saldoSoporteCentimos, 500);

    // Saldo promocional vence a los 60 días
    await abonarSaldo(clientW, {
      contacto: telInvitador,
      centimos: 300,
      tipo: "abono_promo",
      intento: `exp-${Date.now()}`,
      actor: "test",
      ahora: ahoraLima(),
    });
    const en61Dias = new Date(ahoraLima().getTime() + 61 * 86_400_000);
    const trasVencer = await consultarSaldo(clientW, telInvitador, en61Dias);
    assert.equal(trasVencer.saldoPromoCentimos, 0, "El saldo promocional debe vencer a los 60 días");

    // Reverso por devolución
    const rev = await revertirReferidoPorDevolucion(clientW, ordRow.id, "Devolución prueba");
    assert.equal(rev.revertido, true);
    await clientW.query("COMMIT");
  } finally {
    clientW.release();
  }
});

test("034 AC-08, AC-09 & AC-11 · Sellos 6.º pedido, consentimiento Ley 29733/horario y medición sin PII", async () => {
  const { rows: [prod] } = await pool.query("SELECT id, price_cents FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const telSellos = `9${String(Date.now() + 7).slice(-8)}`;
  await guardarProgramaSellos(pool, "A1", { habilitado: true, metaSellos: 5, descuentoPct: 20, minimoCentimos: 100, diasVencimiento: 90 });

  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (let i = 0; i < 5; i += 1) {
        await sumarSelloAlEntregar(client, { branchId: "A1", contacto: telSellos, totalProductosCentimos: prod.price_cents, usoCanjeSello: false });
      }
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const c6 = await abrirCarritoA1();
    const r6 = await reviewCart(pool, {
      cartToken: c6.cartToken,
      items: [{ productId: prod.id, quantity: 1 }],
      medioPago: "efectivo",
    }, telSellos);
    assert.ok(r6.sello && r6.sello.descuentoCentimos > 0, "El 6.º pedido debe recibir descuento de sellos");

    await confirmOrder(pool, {
      cartToken: c6.cartToken,
      revision: r6.revision,
      intento: `sello6-${Date.now()}`,
      nombre: "Fiel",
      contacto: telSellos,
    }, telSellos);

    const { rows: [card] } = await pool.query("SELECT stamps FROM marketing_stamp_cards WHERE branch_id='A1' AND buyer_phone=$1", [telSellos]);
    assert.equal(card.stamps, 0, "La tarjeta de sellos debe reiniciarse a 0 tras el canje");
  } finally {
    await guardarProgramaSellos(pool, "A1", { habilitado: false });
  }

  // AC-09: Consentimiento y horario
  const telNov = `9${String(Date.now() + 9).slice(-8)}`;
  await assert.rejects(
    () => enviarNovedadMarketing(pool, { contacto: telNov, titulo: "Oferta", cuerpo: "Solo hoy", ahora: new Date("2026-12-14T14:00:00-05:00") }),
    err => err.code === "SIN_CONSENTIMIENTO",
  );
  await actualizarConsentimientoMarketing(pool, telNov, true);
  await assert.rejects(
    () => enviarNovedadMarketing(pool, { contacto: telNov, titulo: "Oferta nocturna", cuerpo: "No debe salir", ahora: new Date("2026-12-14T22:00:00-05:00") }),
    err => err.code === "HORARIO_NO_PERMITIDO",
  );
  const okNov = await enviarNovedadMarketing(pool, { contacto: telNov, titulo: "Oferta día", cuerpo: "Almuerzo", ahora: new Date("2026-12-14T14:00:00-05:00") });
  assert.equal(okNov.enviado, true);
  await assert.rejects(
    () => enviarNovedadMarketing(pool, { contacto: telNov, titulo: "Segunda oferta", cuerpo: "Tope 1/día", ahora: new Date("2026-12-14T16:00:00-05:00") }),
    err => err.code === "LIMITE_DIARIO_NOVEDADES",
  );

  // AC-11: Medición agregada sin PII
  await registrarEventoMarketing(pool, { tipo: "banner", id: "banner-test", evento: "impresion" });
  const met = await consultarMetricasMarketing(pool);
  assert.ok(met.impresiones >= 1);
  const { rows: cols } = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name='marketing_metrics_daily'",
  );
  const nombresCol = cols.map(c => c.column_name);
  assert.ok(!nombresCol.some(n => /phone|name|address|email|buyer/i.test(n)), "La medición no guarda teléfono, nombre ni dirección");
});
