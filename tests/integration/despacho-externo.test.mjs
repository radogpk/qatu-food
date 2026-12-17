process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { actuarOperador, viajesOperador } from "../../src/despacho/operador.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const { consultar, registrar: registrarLiquidacion } = await import("../../src/liquidaciones/periodo.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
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

test("010 AC-01 y AC-02 · despacho externo, permisos, validación, pausas e idempotencia a comisión 0%", async () => {
  const { opciones } = await opcionesEntrega(base.pool, "A1");
  const franja = opciones.find(o => o.franja === "Ensayo local" && o.disponibles >= 2);
  assert.ok(franja);

  const intento = randomUUID();
  const payload = {
    comprador: "Cliente WhatsApp",
    contacto: "966333444",
    zona: franja.zona,
    fecha: franja.fecha,
    franja: franja.franja,
    direccion: "Jr. 28 de Julio 320",
    detalle: "1 Pollo entero + gaseosa (WhatsApp)",
    totalProductosCentimos: 5500,
    medioPago: "efectivo",
    pagaConCentimos: 10000,
    intento,
  };

  assert.equal((await llamarGestion("despacho-externo", "POST", cocinaA, payload)).status, 403);
  assert.equal((await llamarGestion("despacho-externo", "POST", encargadoA, { ...payload, totalProductosCentimos: -1, intento: randomUUID() })).status, 400);
  assert.equal((await llamarGestion("despacho-externo", "POST", encargadoA, { ...payload, pagaConCentimos: 5000, intento: randomUUID() })).status, 400);

  // Medio de pago no habilitado en la sede: 409 sin reservar cupo.
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo", "yape"] })).status, 200);
  const sinPlin = await llamarGestion("despacho-externo", "POST", encargadoA, { ...payload, medioPago: "plin", pagaConCentimos: null, intento: randomUUID() });
  assert.equal(sinPlin.status, 409);
  assert.equal(sinPlin.body.code, "MEDIO_NO_HABILITADO");
  assert.equal((await llamarGestion("configuracion", "PATCH", duenoA, { mediosPago: ["efectivo", "yape", "plin"] })).status, 200);

  // Si delivery o pedidos están pausados, rechaza con 409 sin consumir cupo.
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, { deliveryPausado: true, motivoPausa: "Sin motorizados" })).status, 200);
  const pausaDelivery = await llamarGestion("despacho-externo", "POST", encargadoA, payload);
  assert.equal(pausaDelivery.status, 409);
  assert.equal(pausaDelivery.body.code, "DELIVERY_PAUSADO");
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, { deliveryPausado: false, pedidosPausados: true, motivoPausa: "Cocina llena" })).status, 200);
  const pausaPedidos = await llamarGestion("despacho-externo", "POST", encargadoA, payload);
  assert.equal(pausaPedidos.status, 409);
  assert.equal(pausaPedidos.body.code, "SEDE_PAUSADA");
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, { pedidosPausados: false, motivoPausa: "" })).status, 200);
  assert.equal((await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === franja.franja && o.fecha === franja.fecha).disponibles, franja.disponibles);

  // Alta válida + reintento idempotente conservan exactamente 1 cupo descontado.
  const [r1, r2] = await Promise.all([
    llamarGestion("despacho-externo", "POST", encargadoA, payload),
    llamarGestion("despacho-externo", "POST", duenoA, payload),
  ]);
  assert.equal(r1.status, 200);
  assert.deepEqual(r2.body, r1.body);
  assert.equal(r1.body.envioCentimos, franja.envioCentimos);
  assert.equal(r1.body.totalCentimos, 5500 + franja.envioCentimos);
  assert.equal(r1.body.vueltoCentimos, 10000 - r1.body.totalCentimos);
  const reutilizado = await llamarGestion("despacho-externo", "POST", duenoA, { ...payload, comprador: "Otro" });
  assert.equal(reutilizado.status, 409);
  assert.equal(reutilizado.body.code, "INTENTO_REUTILIZADO");

  const cuposRestantes = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === franja.franja && o.fecha === franja.fecha).disponibles;
  assert.equal(cuposRestantes, franja.disponibles - 1);

  // Cocina ve detalle sin montos; B recibe 404; seguimiento muestra el detalle externo.
  const vistaCocina = await llamarGestion(`pedidos/${r1.body.referencia}`, "GET", cocinaA);
  assert.equal(vistaCocina.status, 200);
  assert.deepEqual(vistaCocina.body.productos, [{ nombre: "1 Pollo entero + gaseosa (WhatsApp)", cantidad: 1 }]);
  assert.equal(vistaCocina.body.totalCentimos, undefined);
  assert.equal((await llamarGestion(`pedidos/${r1.body.referencia}`, "GET", duenoB)).status, 404);

  const seg = await trackOrder(base.pool, r1.body.trackingToken);
  assert.equal(seg.totalCents, r1.body.totalCentimos);
  assert.equal(seg.items[0].name, "1 Pollo entero + gaseosa (WhatsApp)");

  // Aliado acepta, retira y entrega; liquidación conserva comisión 0% para AYP.
  const viaje = (await viajesOperador(base.pool, "aliado-demo")).viajes.find(v => v.referencia === r1.body.referencia);
  assert.ok(viaje);
  assert.equal(viaje.medioPago, "efectivo");
  assert.equal(viaje.vueltoCentimos, r1.body.vueltoCentimos);

  await actuarOperador(base.pool, "aliado-demo", r1.body.referencia, { estado: "aceptado", intento: randomUUID() });
  await llamarGestion(`pedidos/${r1.body.referencia}/estado`, "POST", cocinaA, { estado: "en preparación" });
  await llamarGestion(`pedidos/${r1.body.referencia}/estado`, "POST", cocinaA, { estado: "listo" });
  await actuarOperador(base.pool, "aliado-demo", r1.body.referencia, { estado: "retirado", intento: randomUUID() });
  await actuarOperador(base.pool, "aliado-demo", r1.body.referencia, { estado: "entregado", intento: randomUUID() });

  const dia = (await base.pool.query("SELECT to_char(entregado_en AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS dia FROM entregas_para_liquidar WHERE referencia=$1", [r1.body.referencia])).rows[0].dia;
  const liq = await consultar(base.pool, await (await base.pool.query("SELECT s.login,s.role AS rol,b.id AS sede,b.name AS \"nombreSede\",m.id AS comercio,m.slug,m.name AS \"nombreComercio\" FROM staff s JOIN branches b ON b.id=s.branch_id JOIN merchants m ON m.id=b.merchant_id WHERE s.login='dueno.a'")).rows[0], dia);
  const linea = liq.pendientes.find(l => l.referencia === r1.body.referencia);
  assert.ok(linea);
  assert.equal(linea.comision, 0);
  assert.equal(linea.comercio, 5500);
  const tarifa = (await base.pool.query("SELECT carrier_cents FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1", [r1.body.referencia])).rows[0];
  assert.equal(linea.operador, tarifa.carrier_cents);
  const personalDueno = { login: "dueno.a", rol: "dueno", sede: "A1", nombreSede: "Sede A1", comercio: "A", slug: "polleria", nombreComercio: "Pollería Prueba" };
  await registrarLiquidacion(base.pool, personalDueno, {
    dia, accion: "rendir", referencia: r1.body.referencia, centimos: r1.body.totalCentimos,
  });
  const porCerrar = await consultar(base.pool, personalDueno, dia);
  assert.ok(porCerrar.pendientes.every(l => l.saldo === 0), "Todas las entregas del día deben quedar rendidas antes del cierre.");
  await registrarLiquidacion(base.pool, personalDueno, { dia, accion: "cerrar", firma: porCerrar.firma });
  const cerrado = await consultar(base.pool, personalDueno, dia);
  assert.equal(cerrado.pendientes.length, 0);
  const lineaCerrada = cerrado.cortes.flatMap(c => c.lineas).find(l => l.referencia === r1.body.referencia);
  assert.ok(lineaCerrada);
  assert.equal(lineaCerrada.comision, 0);
  assert.equal(lineaCerrada.operador, tarifa.carrier_cents);
});

test("010 T003 · el ingreso al panel limita intentos repetidos por cliente (429) sin afectar a otros", async () => {
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  try {
  async function intento(ip, login = "encargado.a", password = "incorrecta") {
    const request = new NextRequest("http://localhost/api/v1/gestion/sesion", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify({ login, password }),
    });
    return (await gestion.POST(request, { params: Promise.resolve({ ruta: ["sesion"] }) })).status;
  }
  const estados = [];
  for (let i = 0; i < 31; i += 1) estados.push(await intento("10.99.0.1", `inexistente.${i}`));
  assert.ok(estados.slice(0, 30).every(s => s === 401), `Los 30 primeros intentos fallidos devuelven 401: ${estados.slice(0, 30).join(",")}`);
  assert.equal(estados[30], 429);
  assert.equal(await intento("10.99.0.2", "dueno.a", "SoloLocal-001!"), 200);
  } finally {
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
  }
});

test("037 A5 · tras 10 fallos el mismo usuario recibe 429 desde otra IP incluso con clave correcta", async () => {
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  try {
    async function intento(ip, password) {
      const request = new NextRequest("http://localhost/api/v1/gestion/sesion", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify({ login: "cocina.a", password }),
      });
      return (await gestion.POST(request, { params: Promise.resolve({ ruta: ["sesion"] }) })).status;
    }
    for (let i = 0; i < 10; i += 1) {
      assert.equal(await intento(`10.98.0.${i + 1}`, "incorrecta"), 401);
    }
    assert.equal(await intento("10.98.0.99", "SoloLocal-001!"), 429);
    await base.pool.query("DELETE FROM rate_limits WHERE key LIKE '%cocina.a%'");
  } finally {
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
  }
});
