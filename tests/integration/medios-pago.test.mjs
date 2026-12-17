process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, resumeCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador, viajesOperador } from "../../src/despacho/operador.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { obtenerComercio } = await import("../../src/catalogo/catalogo.ts");
const { getPool } = await import("../../src/lib/db.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
const liquidaciones = await import("../../src/app/api/v1/liquidaciones/route.ts");
resolver.deregister();

let base;
let duenoA, encargadoA, cocinaA, duenoB;

async function llamarGestion(url, method = "GET", cookie = "", datos) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (datos) headers.set("content-type", "application/json");
  const request = new NextRequest("http://localhost/api/v1/gestion/" + url, {
    method, headers, body: datos ? JSON.stringify(datos) : undefined,
  });
  const respuesta = await gestion[method](request, { params: Promise.resolve({ ruta: url.split("?")[0].split("/") }) });
  return { status: respuesta.status, body: await respuesta.json(), respuesta };
}

async function login(usuario) {
  const { respuesta, status } = await llamarGestion("sesion", "POST", "", { login: usuario, password: "SoloLocal-001!" });
  assert.equal(status, 200);
  return respuesta.headers.get("set-cookie").split(";")[0];
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  [duenoA, encargadoA, cocinaA, duenoB] = await Promise.all(["dueno.a", "encargado.a", "cocina.a", "dueno.b"].map(login));
});

after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("007 AC-01 · configuración de medios de pago por sede, permisos y aislamiento entre comercios", async () => {
  const inicialA = await llamarGestion("configuracion", "GET", duenoA);
  assert.equal(inicialA.status, 200);
  assert.deepEqual(inicialA.body.mediosPago, ["efectivo", "yape", "plin"]);

  assert.equal((await llamarGestion("configuracion", "PATCH", encargadoA, { mediosPago: ["yape"] })).status, 403);
  assert.equal((await llamarGestion("configuracion", "PATCH", cocinaA, { mediosPago: ["yape"] })).status, 403);
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: [] })).status, 400);
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["tarjeta"] })).status, 400);

  const actualizado = await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["yape", "efectivo", "yape"] });
  assert.equal(actualizado.status, 200);
  assert.deepEqual(actualizado.body.mediosPago, ["efectivo", "yape"]);

  assert.deepEqual((await obtenerComercio("polleria", "A1")).comercio.paymentMethods, ["efectivo", "yape"]);
  assert.deepEqual((await obtenerComercio("pizzeria", "B1")).comercio.paymentMethods, ["efectivo", "yape", "plin"]);
  assert.deepEqual((await llamarGestion("configuracion", "GET", duenoB)).body.mediosPago, ["efectivo", "yape", "plin"]);

  const restaurado = await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo", "yape", "plin"] });
  assert.equal(restaurado.status, 200);
  assert.deepEqual(restaurado.body.mediosPago, ["efectivo", "yape", "plin"]);
});

test("007 AC-02 y AC-03 · validación de medio y vuelto, continuación, reintento e inmutabilidad histórica", async () => {
  const tokens = (await base.pool.query("SELECT direct_entry_token, market_entry_token FROM branches WHERE id='A1'")).rows[0];
  await assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo", "yape"] })).status, 200);

  const carritoYape = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  await assert.rejects(
    reviewCart(base.pool, { cartToken: carritoYape.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "plin" }),
    { code: "MEDIO_PAGO_NO_DISPONIBLE", status: 409 },
  );
  await assert.rejects(
    reviewCart(base.pool, { cartToken: carritoYape.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "yape", pagaConCentimos: 5000 }),
    { code: "DATOS_INVALIDOS", status: 400 },
  );
  await assert.rejects(
    reviewCart(base.pool, { cartToken: carritoYape.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "efectivo", pagaConCentimos: 3500 }),
    { code: "DATOS_INVALIDOS", status: 400 },
  );

  const revYape = await reviewCart(base.pool, {
    cartToken: carritoYape.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "yape",
  });
  assert.equal(revYape.medioPago, "yape");
  assert.equal(revYape.pagaConCentimos, null);
  assert.equal(revYape.vueltoCentimos, null);

  const continuado = await resumeCart(base.pool, carritoYape.cartToken);
  assert.equal(continuado.origin, "directo");
  assert.equal(continuado.medioPago, "yape");

  const carritoPendiente = await openCart(base.pool, { branchId: "A1", entryToken: tokens.market_entry_token });
  const revPendiente = await reviewCart(base.pool, {
    cartToken: carritoPendiente.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "yape",
  });

  const intentoYape = {
    cartToken: carritoYape.cartToken, revision: revYape.revision, intento: randomUUID(),
    nombre: "Cliente Yape", contacto: "000000000",
  };
  const confirmado = await confirmOrder(base.pool, intentoYape);
  assert.equal(confirmado.medioPago, "yape");
  assert.equal(confirmado.vueltoCentimos, null);

  // El dueño deshabilita Yape después de haberse confirmado un pedido y antes de confirmar el otro.
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo"] })).status, 200);
  const reintento = await confirmOrder(base.pool, intentoYape);
  assert.deepEqual(reintento, confirmado);

  await assert.rejects(
    confirmOrder(base.pool, {
      cartToken: carritoPendiente.cartToken, revision: revPendiente.revision, intento: randomUUID(),
      nombre: "Cliente tardío", contacto: "000000000",
    }),
    { code: "MEDIO_PAGO_NO_DISPONIBLE", status: 409 },
  );

  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo", "yape", "plin"] })).status, 200);
});

test("007 AC-04 · aislamiento en cocina, cierre de recojos por medio, despacho del aliado y constancia", async () => {
  const tokens = (await base.pool.query("SELECT direct_entry_token, market_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { opciones } = await opcionesEntrega(base.pool, "A1");
  const franja = opciones.find(o => o.franja === "Ensayo local" && o.disponibles > 0);
  assert.ok(franja);

  // Dos recojos: uno en Plin y uno en Efectivo con vuelto.
  const cPlin = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const rPlin = await reviewCart(base.pool, { cartToken: cPlin.cartToken, items: [{ productId: "A-P01", quantity: 1 }], medioPago: "plin" });
  const pPlin = await confirmOrder(base.pool, { cartToken: cPlin.cartToken, revision: rPlin.revision, intento: randomUUID(), nombre: "Ana Plin", contacto: "000" });

  const cEf = await openCart(base.pool, { branchId: "A1", entryToken: tokens.market_entry_token });
  const rEf = await reviewCart(base.pool, {
    cartToken: cEf.cartToken, items: [{ productId: "A-P02", quantity: 1 }], medioPago: "efectivo", pagaConCentimos: 5000,
  });
  assert.equal(rEf.vueltoCentimos, 4200);
  const pEf = await confirmOrder(base.pool, { cartToken: cEf.cartToken, revision: rEf.revision, intento: randomUUID(), nombre: "Luis Efectivo", contacto: "000" });

  const vistaCocina = await llamarGestion("pedidos/" + pPlin.reference, "GET", cocinaA);
  assert.equal(vistaCocina.status, 200);
  for (const campo of ["medioPago", "pagaConCentimos", "vueltoCentimos"]) {
    assert.ok(!(campo in vistaCocina.body));
  }

  const vistaEncargado = await llamarGestion("pedidos/" + pEf.reference, "GET", encargadoA);
  assert.equal(vistaEncargado.body.medioPago, "efectivo");
  assert.equal(vistaEncargado.body.pagaConCentimos, 5000);
  assert.equal(vistaEncargado.body.vueltoCentimos, 4200);

  const antes = (await llamarGestion("resumen", "GET", duenoA)).body;
  for (const ref of [pPlin.reference, pEf.reference]) {
    for (const [cookie, estado, extra] of [
      [encargadoA, "confirmado", {}],
      [cocinaA, "en preparación", {}],
      [cocinaA, "listo", {}],
      [encargadoA, "recogido", { cobroConfirmado: true }],
    ]) {
      assert.equal((await llamarGestion(`pedidos/${ref}/estado`, "POST", cookie, { estado, ...extra })).status, 200);
    }
  }
  const despues = (await llamarGestion("resumen", "GET", duenoA)).body;
  assert.equal(despues.porMedio.plin.cantidad - antes.porMedio.plin.cantidad, 1);
  assert.equal(despues.porMedio.plin.pagadoCentimos - antes.porMedio.plin.pagadoCentimos, 4000);
  assert.equal(despues.porMedio.efectivo.cantidad - antes.porMedio.efectivo.cantidad, 1);
  assert.equal(despues.porMedio.efectivo.pagadoCentimos - antes.porMedio.efectivo.pagadoCentimos, 800);

  // Delivery con Efectivo y vuelto para el aliado y liquidación.
  const cDel = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const rDel = await reviewCart(base.pool, {
    cartToken: cDel.cartToken,
    items: [{ productId: "A-P01", quantity: 1 }],
    entrega: { zona: franja.zona, franja: franja.franja, fecha: franja.fecha, direccion: "Jr. Prueba 456" },
    medioPago: "efectivo",
    pagaConCentimos: 10000,
  });
  assert.equal(rDel.totalCents, 4900);
  assert.equal(rDel.vueltoCentimos, 5100);
  const pDel = await confirmOrder(base.pool, {
    cartToken: cDel.cartToken, revision: rDel.revision, intento: randomUUID(), nombre: "Rosa Delivery", contacto: "999",
  });
  assert.equal((await trackOrder(base.pool, pDel.trackingToken)).vueltoCentimos, 5100);

  const viajeInicial = (await viajesOperador(base.pool, "aliado-demo")).viajes.find(v => v.referencia === pDel.reference);
  assert.equal(viajeInicial.medioPago, "efectivo");
  assert.equal(viajeInicial.pagaConCentimos, 10000);
  assert.equal(viajeInicial.vueltoCentimos, 5100);
  assert.equal(viajeInicial.direccion, null);
  assert.equal(viajeInicial.contacto, null);

  for (const [cookie, estado] of [[encargadoA, "confirmado"], [cocinaA, "en preparación"], [cocinaA, "listo"]]) {
    assert.equal((await llamarGestion(`pedidos/${pDel.reference}/estado`, "POST", cookie, { estado })).status, 200);
  }
  for (const estado of ["aceptado", "retirado", "entregado"]) {
    await actuarOperador(base.pool, "aliado-demo", pDel.reference, { estado, intento: randomUUID() });
  }
  const dia = (await base.pool.query(
    "SELECT to_char(entregado_en AT TIME ZONE 'America/Lima', 'YYYY-MM-DD') AS dia FROM entregas_para_liquidar WHERE referencia=$1",
    [pDel.reference],
  )).rows[0].dia;

  const liqPost = async body => {
    const req = new NextRequest("http://localhost/api/v1/liquidaciones", {
      method: "POST",
      headers: { cookie: duenoA, "content-type": "application/json" },
      body: JSON.stringify({ dia, ...body }),
    });
    const res = await liquidaciones.POST(req);
    assert.equal(res.status, 200);
    return res.json();
  };
  await liqPost({ accion: "rendir", referencia: pDel.reference, centimos: 4900 });
  const reqConsulta = new NextRequest("http://localhost/api/v1/liquidaciones?dia=" + dia, {
    method: "GET", headers: { cookie: duenoA },
  });
  const periodo = await (await liquidaciones.GET(reqConsulta)).json();
  assert.equal(periodo.pendientes.find(x => x.referencia === pDel.reference).medioPago, "efectivo");
  const { corte } = await liqPost({ accion: "cerrar", firma: periodo.firma });
  const reqConstancia = new NextRequest(`http://localhost/api/v1/liquidaciones?dia=${dia}&corte=${corte}`, {
    method: "GET", headers: { cookie: duenoA },
  });
  const constancia = await (await liquidaciones.GET(reqConstancia)).json();
  assert.equal(constancia.lineas.find(x => x.referencia === pDel.reference).medioPago, "efectivo");
  assert.equal(constancia.totalesPorMedio.efectivo.esperado, 4900);
  assert.equal(constancia.totalesPorMedio.efectivo.cantidad, 1);
  assert.deepEqual(constancia.totales, {
    esperado: 4900, comercio: 4000, operador: 800, plataforma: 100, promocion: 0, rendido: 4900, ajuste: 0, saldo: 0,
  });
});
