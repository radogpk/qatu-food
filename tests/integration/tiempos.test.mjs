import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, reviewCart, confirmOrder, trackOrder } from "../../src/compra-servidor/compras.ts";
import { cancelarPedidoPorComprador, vencerPedidosSinRespuesta } from "../../src/soporte/cancelaciones.ts";
import { reportarIncidencia } from "../../src/soporte/soporte.ts";
import { calcularPreparacionMin, calcularRangoEta, listarFranjasProgramadas } from "../../src/tiempos/calculos.ts";
import {
  activarModoOcupado, actualizarCapacidadSede, evaluarSaturacionSede,
  guardarFechaEspecial, liberarProgramadosYEstado, metricasTiemposSede,
} from "../../src/tiempos/saturacion.ts";

const hoyLima = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const mananaLima = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const pasadoLima = new Date(Date.now() + 2 * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
let db, pool;

before(async () => {
  db = await baseTemporal();
  pool = db.pool;
  const client = await pool.connect();
  try {
    for (const c of await demoMerchants()) {
      await importMerchants(client, [c], false);
      await importMerchants(client, [c], true);
    }
  } finally {
    client.release();
  }
});

after(async () => {
  delete process.env.QATU_RELOJ_PRUEBA;
  await db?.close();
});

async function abrirCarritoA1() {
  const { rows: [b] } = await pool.query("SELECT direct_entry_token::text AS tok FROM branches WHERE id='A1'");
  return openCart(pool, { branchId: "A1", entryToken: b.tok });
}

test("033 AC-03 · Rango ETA y modo ocupado +20 min sube el rango y se levanta al vencer", async () => {
  const prepBase = calcularPreparacionMin({ basePrepMin: 20, productPreps: [25], busyExtraMin: 0 });
  assert.equal(prepBase, 25);
  const r1 = calcularRangoEta({ prepMin: prepBase, rutaLocalClienteMin: 10 });
  assert.equal(r1.rangoTexto, "35–45 min");

  await activarModoOcupado(pool, "A1", "dueno.a", 20, 30);
  const cart = await abrirCarritoA1();
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const rev = await reviewCart(pool, { cartToken: cart.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
  assert.equal(rev.altaDemanda, true);
  assert.ok(rev.etaMin >= 45, `etaMin (${rev.etaMin}) debe reflejar +20 min de modo ocupado`);

  // Avanzar reloj 35 min -> modo ocupado vencido se levanta solo
  const futuro = new Date(Date.now() + 30 * 60_000);
  await liberarProgramadosYEstado(pool, futuro);
  const { rows: [b] } = await pool.query("SELECT busy_extra_minutes FROM branches WHERE id='A1'");
  assert.equal(b.busy_extra_minutes, 0);
});

test("033 AC-04 & AC-05 · Saturación al 100%/150% y 2 pedidos vencidos seguidos pausan 30 min", async () => {
  await actualizarCapacidadSede(pool, "A1", { capacityActive: 2, slotCapacity: 4 });
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");

  const refs = [];
  for (let i = 0; i < 3; i++) {
    const c = await abrirCarritoA1();
    const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
    const o = await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `sat-${i}-${Date.now()}`, nombre: "Sat", contacto: "98811000" + i });
    refs.push(o.reference);
  }
  const { rows: [bSat] } = await pool.query("SELECT auto_busy_extra_minutes, orders_paused, pause_kind FROM branches WHERE id='A1'");
  assert.equal(bSat.auto_busy_extra_minutes, 10);
  assert.equal(bSat.orders_paused, true);
  assert.equal(bSat.pause_kind, "saturacion");

  // Bajar carga -> se levanta solo
  await pool.query("UPDATE orders SET status='recogido' WHERE reference = ANY($1::text[])", [refs]);
  await evaluarSaturacionSede(pool, "A1");
  const { rows: [bLimpio] } = await pool.query("SELECT auto_busy_extra_minutes, orders_paused FROM branches WHERE id='A1'");
  assert.equal(bLimpio.auto_busy_extra_minutes, 0);
  assert.equal(bLimpio.orders_paused, false);
  await actualizarCapacidadSede(pool, "A1", { capacityActive: 8, slotCapacity: 4 });

  // AC-05: 2 pedidos vencidos seguidos -> pausa 30 min por sin_respuesta
  for (let i = 0; i < 2; i++) {
    const c = await abrirCarritoA1();
    const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
    const o = await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `venc-${i}-${Date.now()}`, nombre: "Venc", contacto: "98822000" + i });
    await pool.query("UPDATE orders SET accept_deadline_at = now() - interval '1 minute' WHERE reference=$1", [o.reference]);
    await vencerPedidosSinRespuesta(pool);
  }
  const { rows: [bVenc] } = await pool.query("SELECT orders_paused, pause_kind FROM branches WHERE id='A1'");
  assert.equal(bVenc.orders_paused, true);
  assert.equal(bVenc.pause_kind, "sin_respuesta");
  await pool.query("UPDATE branches SET orders_paused=false, paused_until=NULL, pause_kind=NULL, pause_reason='', consecutive_expired=0 WHERE id='A1'");
});

test("033 AC-06, AC-07, AC-08 & AC-09 · Programados, capacidad 4, fechas especiales, cancelación, liberación única y efectivo nocturno", async () => {
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const slotManana = `${mananaLima}T13:00:00-05:00`;

  // 4 pedidos programados llenan la franja
  let primerToken = "";
  let primerRef = "";
  for (let i = 0; i < 4; i++) {
    const c = await abrirCarritoA1();
    const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", programadoPara: slotManana });
    const o = await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `prog-${i}-${Date.now()}`, nombre: "Prog " + i, contacto: "98833000" + i });
    assert.equal(o.status, "programado");
    if (i === 0) { primerToken = o.trackingToken; primerRef = o.reference; }
  }

  // El 5.º pedido a la misma franja debe ser rechazado (409 FRANJA_LLENA)
  const c5 = await abrirCarritoA1();
  const r5 = await reviewCart(pool, { cartToken: c5.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", programadoPara: slotManana });
  await assert.rejects(
    () => confirmOrder(pool, { cartToken: c5.cartToken, revision: r5.revision, intento: `prog-5-${Date.now()}`, nombre: "Prog 5", contacto: "988330009" }),
    err => err.status === 409 && err.code === "FRANJA_LLENA",
  );

  // Cancelación gratuita antes de liberar libera el cupo
  const canc = await cancelarPedidoPorComprador(pool, primerToken);
  assert.equal(canc.estado, "cancelado");

  // AC-06: Dos barridos concurrentes liberan cada pedido pendiente una sola vez
  const { rows: [oLib] } = await pool.query("SELECT release_at FROM orders WHERE status='programado' LIMIT 1");
  const horaLib = new Date(new Date(oLib.release_at).getTime() + 60_000);
  const [b1, b2] = await Promise.all([
    liberarProgramadosYEstado(pool, horaLib),
    liberarProgramadosYEstado(pool, horaLib),
  ]);
  const totalLiberados = b1.liberados.length + b2.liberados.length;
  assert.equal(totalLiberados, 3, "Los 3 programados activos deben liberarse exactamente una vez entre dos barridos concurrentes");

  // AC-07: Fecha especial cerrada no ofrece franjas para ese día
  await guardarFechaEspecial(pool, "A1", { fecha: pasadoLima, cerrado: true, etiqueta: "Feriado test" });
  const listado = await listarFranjasProgramadas(pool, "A1", 20, 10, new Date(`${hoyLima}T15:00:00-05:00`));
  assert.equal(listado.franjas.some(f => f.fecha === pasadoLima), false);

  // AC-09: Efectivo nocturno validado con la hora de la franja (no la hora de compra)
  // 22:30 en un día abierto: rechazado aunque sean las 15:00
  const { rows: [bA1] } = await pool.query("SELECT id FROM delivery_carriers LIMIT 1");
  await pool.query("UPDATE delivery_carriers SET cash_night_from='22:00', cash_night_to='05:00' WHERE id=$1", [bA1.id]);
  const cNoche = await abrirCarritoA1();
  await assert.rejects(
    () => reviewCart(pool, {
      cartToken: cNoche.cartToken,
      items: [{ productId: prod.id, quantity: 1 }],
      medioPago: "efectivo",
      programadoPara: `${hoyLima}T22:30:00-05:00`,
      entrega: { zona: "Centro", franja: "Ensayo local", fecha: hoyLima, direccion: "Jr. Cusco 100", punto: { lat: -13.16, lng: -74.225 } },
    }),
    err => err.code === "EFECTIVO_NOCTURNO",
  );
  assert.ok(primerRef);
});

test("033 AC-10 & AC-11 · Retraso +20 min habilita compensación de 032 y métricas de 7 días", async () => {
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const c = await abrirCarritoA1();
  const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" });
  const o = await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `ret-${Date.now()}`, nombre: "Retraso", contacto: "988445566" });

  // Simular +22 min sobre eta_max_at
  await pool.query("UPDATE orders SET status='en preparación', eta_max_at = $2::timestamptz - interval '22 minutes', accepted_at=created_at + interval '1 minute', ready_at=created_at + interval '12 minutes' WHERE reference=$1", [o.reference, process.env.QATU_RELOJ_PRUEBA ?? new Date().toISOString()]);
  const seg = await trackOrder(pool, o.trackingToken);
  assert.equal(seg.retrasoGrave, true);
  assert.equal(seg.puedeReportar, true);

  const caso = await reportarIncidencia(pool, {
    tipo: "pedido",
    token: o.trackingToken,
    motivo: "demora_excesiva",
    descripcion: "Superó en más de 20 min el estimado",
    formaDevolucion: "saldo_qatu",
  });
  assert.ok(caso.referencia);

  const met = await metricasTiemposSede(pool, "A1");
  assert.ok(met.totalPedidos >= 1);
  assert.ok(met.prepRealMin >= 1);
});

test("034 A1 · Franjas programadas exigen múltiplos de 15 min y respetan cierre - 15 min", async () => {
  const prevReloj = process.env.QATU_RELOJ_PRUEBA;
  process.env.QATU_RELOJ_PRUEBA = `${hoyLima}T15:00:00-05:00`;
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  const { rows: [bBefore] } = await pool.query("SELECT schedule FROM branches WHERE id='A1'");
  // Horario fijo para probar cierre - 15 min (cierre 23:45 -> última franja 23:30)
  const horario23 = Array.from({ length: 7 }, (_, d) => ({ dia: d, abierta: true, apertura: "00:00", cierre: "23:45" }));
  await pool.query("UPDATE branches SET schedule=$1::jsonb, slot_capacity=4 WHERE id='A1'", [JSON.stringify(horario23)]);
  try {
    const cBad = await abrirCarritoA1();
    await assert.rejects(
      () => reviewCart(pool, {
        cartToken: cBad.cartToken,
        items: [{ productId: prod.id, quantity: 1 }],
        medioPago: "efectivo",
        programadoPara: `${mananaLima}T13:07:00-05:00`,
      }),
      err => err.code === "FRANJA_INVALIDA" && err.status === 400,
    );

    const { franjas } = await listarFranjasProgramadas(pool, "A1", 20, 10);
    const franjasManana = franjas.filter(f => f.fecha === mananaLima);
    assert.ok(franjasManana.some(f => f.hora === "23:30"), "23:30 debe estar disponible antes de cierre 23:45");
    assert.ok(!franjasManana.some(f => f.hora === "23:45"), "23:45 (cierre exacto) no debe ofrecerse");

    const cCierre = await abrirCarritoA1();
    const rCierre = await reviewCart(pool, {
      cartToken: cCierre.cartToken,
      items: [{ productId: prod.id, quantity: 1 }],
      medioPago: "efectivo",
      programadoPara: `${mananaLima}T23:45:00-05:00`,
    });
    await assert.rejects(
      () => confirmOrder(pool, { cartToken: cCierre.cartToken, revision: rCierre.revision, intento: `cierre-${Date.now()}`, nombre: "Cierre", contacto: "988000111" }),
      err => err.code === "FRANJA_CERRADA",
    );

    // 5 pedidos intentando 16:00 con capacidad 4 -> solo 4 aceptados
    const slot1600 = `${mananaLima}T16:00:00-05:00`;
    let aceptados = 0;
    for (let i = 0; i < 5; i += 1) {
      const c = await abrirCarritoA1();
      const r = await reviewCart(pool, { cartToken: c.cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo", programadoPara: slot1600 });
      try {
        await confirmOrder(pool, { cartToken: c.cartToken, revision: r.revision, intento: `a1-${Date.now()}-${i}`, nombre: "Cap", contacto: "988000222" });
        aceptados += 1;
      } catch (e) {
        assert.equal(e.code, "FRANJA_LLENA");
      }
    }
    assert.equal(aceptados, 4);
  } finally {
    if (prevReloj === undefined) delete process.env.QATU_RELOJ_PRUEBA;
    else process.env.QATU_RELOJ_PRUEBA = prevReloj;
    await pool.query("UPDATE branches SET schedule=$1::jsonb WHERE id='A1'", [JSON.stringify(bBefore.schedule)]);
    await pool.query("UPDATE orders SET status='cancelado' WHERE buyer_contact IN ('988000111','988000222')");
  }
});

test("034 A2 & A3 · Ruta real A* en ETA/programado y recálculo de ETA al liberar con aviso si >15 min", async () => {
  const prevReloj = process.env.QATU_RELOJ_PRUEBA;
  process.env.QATU_RELOJ_PRUEBA = `${hoyLima}T15:00:00-05:00`;
  try {
  const { rows: [prod] } = await pool.query("SELECT id FROM products WHERE branch_id='A1' AND available LIMIT 1");
  // A2: dos puntos a distancia geodésica parecida (~500m) pero distinta ruta por calles en Huamanga
  const p1 = { lat: -13.1575, lng: -74.2238 };
  const p2 = { lat: -13.1642, lng: -74.2288 };
  const c1 = await abrirCarritoA1();
  const r1 = await reviewCart(pool, {
    cartToken: c1.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: hoyLima, direccion: "Jr. 28 de Julio", punto: p1 },
  });
  const c2 = await abrirCarritoA1();
  const r2 = await reviewCart(pool, {
    cartToken: c2.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: hoyLima, direccion: "Jr. Libertad", punto: p2 },
  });
  assert.ok(r1.polilinea && r1.polilinea.length >= 2);
  assert.ok(r2.polilinea && r2.polilinea.length >= 2);
  assert.notEqual(r1.etaMin, r2.etaMin, "Rutas reales distintas deben reflejarse en etaMin");

  // A3: programar sin modo ocupado, luego activar +20 min y liberar con reloj de prueba
  const slot = `${mananaLima}T15:00:00-05:00`;
  const cProg = await abrirCarritoA1();
  const rProg = await reviewCart(pool, {
    cartToken: cProg.cartToken,
    items: [{ productId: prod.id, quantity: 1 }],
    medioPago: "efectivo",
    programadoPara: slot,
    entrega: { zona: "Centro", franja: "Ensayo local", fecha: mananaLima, direccion: "Jr. Cusco 120", punto: p1 },
  });
  const oProg = await confirmOrder(pool, { cartToken: cProg.cartToken, revision: rProg.revision, intento: `a3-${Date.now()}`, nombre: "ProgA3", contacto: "988000333" });
  const { rows: [antes] } = await pool.query("SELECT id, release_at, eta_max_at FROM orders WHERE reference=$1", [oProg.reference]);

  // Activar modo ocupado +20 min después de la compra y liberar en release_at + 1m
  await pool.query("UPDATE branches SET busy_extra_minutes=20, busy_until=$1::timestamptz + interval '3 hours' WHERE id='A1'", [antes.release_at]);
  const horaLib = new Date(new Date(antes.release_at).getTime() + 60_000);
  await liberarProgramadosYEstado(pool, horaLib);

  const { rows: [despues] } = await pool.query("SELECT status, eta_max_at FROM orders WHERE id=$1", [antes.id]);
  assert.equal(despues.status, "recibido");
  const diffMin = (new Date(despues.eta_max_at).getTime() - new Date(antes.eta_max_at).getTime()) / 60_000;
  assert.ok(diffMin > 15, `El ETA recalculado debe desplazarse >15 min (fue ${diffMin} min)`);

  const { rows: evs } = await pool.query("SELECT reason FROM order_events WHERE order_id=$1 AND status='recibido'", [antes.id]);
  assert.ok(evs.some(e => (e.reason ?? "").includes("alta demanda")), "Debe registrar evento de aviso al comprador");

  await pool.query("UPDATE branches SET busy_extra_minutes=0, busy_until=NULL WHERE id='A1'");
  await pool.query("UPDATE orders SET status='cancelado' WHERE id=$1", [antes.id]);
  } finally {
    if (prevReloj === undefined) delete process.env.QATU_RELOJ_PRUEBA;
    else process.env.QATU_RELOJ_PRUEBA = prevReloj;
  }
});
