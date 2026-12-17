process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart, trackOrder } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { HORARIO_SIEMPRE_ABIERTO, horaLima } from "../../src/lib/horarios.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { obtenerComercio } = await import("../../src/catalogo/catalogo.ts");
const { getPool } = await import("../../src/lib/db.ts");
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

test("009 AC-01 · permisos, validación semanal en Lima y aislamiento entre sedes", async () => {
  assert.equal((await llamarGestion("atencion", "GET", cocinaA)).status, 403);
  assert.equal((await llamarGestion("atencion", "PATCH", cocinaA, { pedidosPausados: true })).status, 403);

  const inicial = await llamarGestion("atencion", "GET", encargadoA);
  assert.equal(inicial.status, 200);
  assert.equal(inicial.body.abierta, true);
  assert.equal(inicial.body.horarios.length, 7);

  // Encargado puede pausar, pero no cambiar horarios semanales.
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, { horarios: HORARIO_SIEMPRE_ABIERTO })).status, 403);
  const pausado = await llamarGestion("atencion", "PATCH", encargadoA, { pedidosPausados: true, motivoPausa: "Cocina llena" });
  assert.equal(pausado.status, 200);
  assert.equal(pausado.body.abierta, false);
  assert.equal(pausado.body.motivoPausa, "Cocina llena");

  // Dueño valida rangos inválidos y B permanece intacta.
  const rangoInvalido = HORARIO_SIEMPRE_ABIERTO.map(d => d.dia === 1 ? { ...d, apertura: "22:00", cierre: "09:00" } : d);
  assert.equal((await llamarGestion("atencion", "PATCH", duenoA, { horarios: rangoInvalido })).status, 400);
  assert.equal((await llamarGestion("atencion", "PATCH", duenoA, { horarios: HORARIO_SIEMPRE_ABIERTO.slice(0, 6) })).status, 400);
  assert.equal((await llamarGestion("atencion", "PATCH", duenoA, { motivoPausa: "x".repeat(161) })).status, 400);

  assert.equal((await llamarGestion("atencion", "GET", duenoB)).body.abierta, true);

  // Restaurar estado abierto para pruebas siguientes.
  const restaurado = await llamarGestion("atencion", "PATCH", duenoA, {
    horarios: HORARIO_SIEMPRE_ABIERTO, pedidosPausados: false, deliveryPausado: false, motivoPausa: "",
  });
  assert.equal(restaurado.status, 200);
  assert.equal(restaurado.body.abierta, true);
});

test("009 AC-02, AC-03 y AC-04 · pausa total, cierre por horario, pausa solo delivery e inmutabilidad", async () => {
  const tokens = (await base.pool.query("SELECT direct_entry_token, market_entry_token FROM branches WHERE id='A1'")).rows[0];
  const { opciones } = await opcionesEntrega(base.pool, "A1");
  const franja = opciones.find(o => o.franja === "Ensayo local" && o.disponibles >= 1);
  assert.ok(franja);
  const entrega = { zona: franja.zona, franja: franja.franja, fecha: franja.fecha, direccion: "Jr. Asamblea 120" };

  // 1) Confirmar pedido previo y abrir otro carrito sin confirmar.
  const previo = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const revPrevio = await reviewCart(base.pool, { cartToken: previo.cartToken, items: [{ productId: "A-P01", quantity: 1 }] });
  const intentoPrevio = randomUUID();
  const confirmado = await confirmOrder(base.pool, {
    cartToken: previo.cartToken, revision: revPrevio.revision, intento: intentoPrevio, nombre: "Ana", contacto: "966111000",
  });

  const abierto = await openCart(base.pool, { branchId: "A1", entryToken: tokens.market_entry_token });
  const revAbierto = await reviewCart(base.pool, {
    cartToken: abierto.cartToken, items: [{ productId: "A-P01", quantity: 1 }], entrega,
  });

  // 2) Pausar solo delivery -> delivery falla con DELIVERY_PAUSADO sin consumir cupo; recojo sí pasa.
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, {
    deliveryPausado: true, motivoPausa: "Lluvia intensa",
  })).status, 200);
  await assert.rejects(
    confirmOrder(base.pool, { cartToken: abierto.cartToken, revision: revAbierto.revision, intento: randomUUID(), nombre: "Luis", contacto: "966222000" }),
    { code: "DELIVERY_PAUSADO", status: 409 },
  );
  const cuposTrasRechazo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === franja.franja && o.fecha === franja.fecha).disponibles;
  assert.equal(cuposTrasRechazo, franja.disponibles);

  const soloRecojo = await reviewCart(base.pool, { cartToken: abierto.cartToken, items: [{ productId: "A-P01", quantity: 1 }] });
  assert.equal(soloRecojo.modo, "recojo");

  // 3) Pausar todos los pedidos -> bloquea nuevos carritos y el carrito abierto; pedido previo sigue normal.
  assert.equal((await llamarGestion("atencion", "PATCH", encargadoA, {
    pedidosPausados: true, motivoPausa: "Sin atención temporal",
  })).status, 200);
  assert.equal((await obtenerComercio("polleria", "A1")).comercio.attention.abierta, false);

  await assert.rejects(
    openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token }),
    { code: "SEDE_PAUSADA", status: 409 },
  );
  await assert.rejects(
    reviewCart(base.pool, { cartToken: abierto.cartToken, items: [{ productId: "A-P01", quantity: 1 }] }),
    { code: "SEDE_PAUSADA", status: 409 },
  );

  // 4) Cerrar hoy por horario semanal -> SEDE_CERRADA sin afectar pedido confirmado.
  const hoy = horaLima().dia;
  const cerradoHoy = HORARIO_SIEMPRE_ABIERTO.map(d => d.dia === hoy ? { ...d, abierta: false } : d);
  assert.equal((await llamarGestion("atencion", "PATCH", duenoA, {
    pedidosPausados: false, deliveryPausado: false, horarios: cerradoHoy,
  })).status, 200);
  await assert.rejects(
    openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token }),
    { code: "SEDE_CERRADA", status: 409 },
  );

  // Pedido ya confirmado conserva reintento idempotente, seguimiento y flujo en panel.
  const reintento = await confirmOrder(base.pool, {
    cartToken: previo.cartToken, revision: revPrevio.revision, intento: intentoPrevio, nombre: "Ana", contacto: "966111000",
  });
  assert.equal(reintento.reference, confirmado.reference);
  assert.equal((await trackOrder(base.pool, confirmado.trackingToken)).reference, confirmado.reference);
  assert.equal((await llamarGestion(`pedidos/${confirmado.reference}/estado`, "POST", encargadoA, { estado: "confirmado" })).status, 200);

  // Restaurar horario abierto.
  assert.equal((await llamarGestion("atencion", "PATCH", duenoA, { horarios: HORARIO_SIEMPRE_ABIERTO, motivoPausa: "" })).status, 200);
});
