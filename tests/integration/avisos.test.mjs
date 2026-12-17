import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { celularPeruano, detectarNuevas, enlaceWhatsApp, mensajeWhatsApp, tituloConContador } from "../../src/avisos/novedades.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
resolver.deregister();

let base;
let duenoA, encargadoA, cocinaA, duenoB;

async function llamarGestion(url, method = "GET", cookie = "", datos) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (datos) headers.set("content-type", "application/json");
  const ruta = url.split("?")[0];
  const request = new NextRequest("http://localhost/api/v1/gestion/" + url, {
    method, headers, body: datos ? JSON.stringify(datos) : undefined,
  });
  const respuesta = await gestion[method](request, { params: Promise.resolve({ ruta: ruta.split("/") }) });
  return { status: respuesta.status, body: await respuesta.json() };
}

async function login(usuario) {
  const request = new NextRequest("http://localhost/api/v1/gestion/sesion", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.11.0." + usuario.length },
    body: JSON.stringify({ login: usuario, password: "SoloLocal-001!" }),
  });
  const respuesta = await gestion.POST(request, { params: Promise.resolve({ ruta: ["sesion"] }) });
  assert.equal(respuesta.status, 200);
  return respuesta.headers.get("set-cookie").split(";")[0];
}

async function pedidoRecojo(nombre, contacto) {
  const { rows: [tokens] } = await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'");
  const carrito = await openCart(base.pool, { branchId: "A1", entryToken: tokens.direct_entry_token });
  const revision = await reviewCart(base.pool, { cartToken: carrito.cartToken, items: [{ productId: "A-P01", quantity: 2 }] });
  return confirmOrder(base.pool, { cartToken: carrito.cartToken, revision: revision.revision, intento: randomUUID(), nombre, contacto });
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

test("011 AC-01 · avisos por sede y rol, sin montos ni datos del comprador", async () => {
  assert.equal((await llamarGestion("avisos")).status, 401);
  assert.equal((await llamarGestion("avisos?sede=A1", "GET", duenoB)).status, 403);

  const pedido = await pedidoRecojo("Rosa Quispe", "966555111");
  const ref = pedido.reference;

  for (const cookie of [encargadoA, duenoA]) {
    const { status, body } = await llamarGestion("avisos", "GET", cookie);
    assert.equal(status, 200);
    const aviso = body.porAtender.find(a => a.referencia === ref);
    assert.ok(aviso, "Gestión ve el pedido por aceptar.");
    assert.deepEqual(Object.keys(aviso).sort(), ["cantidadProductos", "estado", "fecha", "modo", "referencia"]);
    assert.equal(aviso.estado, "recibido");
    assert.equal(aviso.modo, "recojo");
    assert.equal(aviso.cantidadProductos, 2);
    assert.doesNotMatch(JSON.stringify(body), /Rosa|966555111|Cents|Centimos"/);
  }
  assert.equal((await llamarGestion("avisos", "GET", cocinaA)).body.porAtender.some(a => a.referencia === ref), false,
    "Cocina no recibe pedidos aún no aceptados.");
  assert.equal((await llamarGestion("avisos", "GET", duenoB)).body.porAtender.some(a => a.referencia === ref), false,
    "Otra sede no ve el pedido.");

  assert.equal((await llamarGestion(`pedidos/${ref}/estado`, "POST", encargadoA, { estado: "confirmado" })).status, 200);
  assert.equal((await llamarGestion("avisos", "GET", encargadoA)).body.porAtender.some(a => a.referencia === ref), false);
  const cocina = (await llamarGestion("avisos", "GET", cocinaA)).body.porAtender.find(a => a.referencia === ref);
  assert.ok(cocina, "Tras aceptar, cocina lo ve por preparar.");
  assert.equal(cocina.estado, "confirmado");

  assert.equal((await llamarGestion(`pedidos/${ref}/estado`, "POST", cocinaA, { estado: "en preparación" })).status, 200);
  assert.equal((await llamarGestion("avisos", "GET", cocinaA)).body.porAtender.some(a => a.referencia === ref), false);
});

test("011 · novedades, título con contador y enlace manual de WhatsApp", () => {
  const inicio = detectarNuevas(null, ["AYP-1", "AYP-2"]);
  assert.deepEqual(inicio.nuevas, [], "La primera consulta no avisa.");
  const luego = detectarNuevas(inicio.conocidas, ["AYP-2", "AYP-3"]);
  assert.deepEqual(luego.nuevas, ["AYP-3"]);
  assert.deepEqual(detectarNuevas(luego.conocidas, ["AYP-3"]).nuevas, []);
  // Un pedido que vuelve a estar pendiente tras salir del conjunto se avisa de nuevo.
  assert.deepEqual(detectarNuevas(new Set(["AYP-3"]), ["AYP-2", "AYP-3"]).nuevas, ["AYP-2"]);

  assert.equal(tituloConContador("Panel del comercio", 2), "(2) Panel del comercio");
  assert.equal(tituloConContador("(2) Panel del comercio", 3), "(3) Panel del comercio");
  assert.equal(tituloConContador("(3) Panel del comercio", 0), "Panel del comercio");

  assert.equal(celularPeruano("966 555 111"), "51966555111");
  assert.equal(celularPeruano("+51 966-555-111"), "51966555111");
  assert.equal(celularPeruano("066 312345"), null, "Un fijo no abre WhatsApp.");
  assert.equal(celularPeruano("correo@ejemplo.test"), null);
  assert.equal(enlaceWhatsApp("", "hola"), null);

  const mensaje = mensajeWhatsApp({ comprador: "Rosa Quispe", comercio: "Pollería Prueba", referencia: "AYP-ABC", estado: "listo", modo: "recojo" });
  assert.equal(mensaje, "Hola Rosa, te escribimos de Pollería Prueba. Tu pedido AYP-ABC está listo para recoger.");
  const enlace = new URL(enlaceWhatsApp("966555111", mensaje));
  assert.equal(enlace.origin + enlace.pathname, "https://wa.me/51966555111");
  assert.equal(enlace.searchParams.get("text"), mensaje);
});
