import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
const MARCA = JSON.parse(readFileSync(new URL("../../marca.json", import.meta.url), "utf8"));
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { openCart, resumeCart, reviewCart } from "../../src/compra-servidor/compras.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const cuenta = await import("../../src/app/api/v1/cuenta/[...ruta]/route.ts");
const pedidos = await import("../../src/app/api/v1/pedidos/route.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
resolver.deregister();

let base, tokens;
let ip = 0;
process.env.QATU_PROXIES_CONFIABLES = "1";

async function llamar(url, method = "GET", cookie = "", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.15.0." + (++ip % 250) });
  if (cookie) headers.set("cookie", cookie);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const request = new NextRequest("http://localhost/api/v1/cuenta/" + url, { method, headers, body: datos !== undefined ? JSON.stringify(datos) : undefined });
  const r = await cuenta[method](request, { params: Promise.resolve({ ruta: url.split("/") }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
async function ultimoCodigo(telefono) {
  const { rows: [m] } = await base.pool.query("SELECT cuerpo FROM sms_simulado WHERE destinatario=$1 ORDER BY id DESC LIMIT 1", [telefono]);
  return m.cuerpo.match(/\b(\d{6})\b/)[1];
}
async function ingresar(telefono) {
  assert.equal((await llamar("codigo", "POST", "", { telefono })).status, 200);
  const r = await llamar("sesion", "POST", "", { telefono, codigo: await ultimoCodigo(telefono.replace(/\D/g, "").slice(-9)) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookie.split(";")[0];
}
async function comprar(cookie, items, origen = "directo") {
  const carrito = await openCart(base.pool, { branchId: "A1", entryToken: origen === "directo" ? tokens.direct_entry_token : tokens.market_entry_token });
  const revision = await reviewCart(base.pool, { cartToken: carrito.cartToken, items });
  const headers = new Headers({ "content-type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  const r = await pedidos.POST(new NextRequest("http://localhost/api/v1/pedidos", { method: "POST", headers,
    body: JSON.stringify({ cartToken: carrito.cartToken, revision: revision.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000222" }) }));
  assert.equal(r.status, 200);
  return r.json();
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  tokens = (await base.pool.query("SELECT direct_entry_token, market_entry_token FROM branches WHERE id='A1'")).rows[0];
});

after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("015 AC-01 · ingreso con celular y código de un solo uso, sin SMS real", async () => {
  assert.equal((await llamar("codigo", "POST", "", { telefono: "12345" })).status, 400);
  const pedido = await llamar("codigo", "POST", "", { telefono: "+51 966 111 222" });
  assert.deepEqual(pedido.body, { enviado: true, venceEnMinutos: 10 }, "La respuesta no revela si la cuenta existe.");
  const { rows: guardados } = await base.pool.query("SELECT code_hash FROM buyer_codes WHERE phone='966111222'");
  assert.equal(guardados.length, 1);
  const codigo = await ultimoCodigo("966111222");
  assert.ok(!guardados[0].code_hash.includes(codigo), "Solo se guarda la huella del código.");

  const otro = codigo === "000000" ? "111111" : "000000";
  const fallo = await llamar("sesion", "POST", "", { telefono: "966111222", codigo: otro });
  assert.deepEqual([fallo.status, fallo.body.code], [400, "CODIGO_INCORRECTO"]);
  assert.match(fallo.body.error, /Te quedan 4 intentos/);
  assert.equal((await llamar("sesion", "POST", "", { telefono: "966111222", codigo: "12" })).status, 400);

  const ok = await llamar("sesion", "POST", "", { telefono: "966111222", codigo });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.match(ok.cookie, /^ayp_cliente=[\w-]{43};/);
  assert.match(ok.cookie, /HttpOnly/i);
  assert.match(ok.cookie, /SameSite=lax/i);
  assert.equal(ok.body.comprador.telefono, "966111222");
  const reuso = await llamar("sesion", "POST", "", { telefono: "966111222", codigo });
  assert.equal(reuso.body.code, "CODIGO_VENCIDO", "El código es de un solo uso.");

  const cookie = ok.cookie.split(";")[0];
  assert.equal((await llamar("sesion", "GET", cookie)).body.comprador.telefono, "966111222");
  assert.equal((await llamar("sesion", "GET")).body.comprador, null);
  assert.equal((await llamar("perfil")).status, 401);
  // Segundo ingreso: misma cuenta.
  const cookie2 = await ingresar("966111222");
  assert.equal((await llamar("sesion", "GET", cookie2)).body.comprador.id, ok.body.comprador.id);
  assert.equal((await base.pool.query("SELECT count(*)::int AS n FROM buyers WHERE phone='966111222'")).rows[0].n, 1);
  // Cerrar sesión invalida la cookie en el servidor.
  await llamar("sesion", "DELETE", cookie);
  assert.equal((await llamar("perfil", "GET", cookie)).status, 401);
  assert.equal((await llamar("perfil", "GET", cookie2)).status, 200);
});

test("015 AC-02 · límites: código bloqueado tras 5 intentos y máximo 3 códigos cada 10 minutos", async () => {
  const telefono = "966333444";
  await llamar("codigo", "POST", "", { telefono });
  const codigo = await ultimoCodigo(telefono);
  const otro = codigo === "999999" ? "888888" : "999999";
  for (let i = 0; i < 4; i++) assert.equal((await llamar("sesion", "POST", "", { telefono, codigo: otro })).body.code, "CODIGO_INCORRECTO");
  const bloqueo = await llamar("sesion", "POST", "", { telefono, codigo: otro });
  assert.deepEqual([bloqueo.status, bloqueo.body.code], [429, "CODIGO_BLOQUEADO"]);
  assert.equal((await llamar("sesion", "POST", "", { telefono, codigo })).body.code, "CODIGO_VENCIDO", "Ni el código correcto sirve tras el bloqueo.");
  await llamar("codigo", "POST", "", { telefono });
  await llamar("codigo", "POST", "", { telefono });
  const exceso = await llamar("codigo", "POST", "", { telefono });
  assert.deepEqual([exceso.status, exceso.body.code], [429, "DEMASIADOS_CODIGOS"]);
  // Un código anterior queda invalidado al pedir uno nuevo.
  const { rows } = await base.pool.query("SELECT count(*)::int AS n FROM buyer_codes WHERE phone=$1 AND used_at IS NULL", [telefono]);
  assert.equal(rows[0].n, 1);
  // Código vencido.
  await base.pool.query("UPDATE buyer_codes SET expires_at=now() - interval '1 second' WHERE phone=$1", [telefono]);
  assert.equal((await llamar("sesion", "POST", "", { telefono, codigo: await ultimoCodigo(telefono) })).body.code, "CODIGO_VENCIDO");
});

test("015 AC-03 · nombre y direcciones propias, con límites", async () => {
  const cookie = await ingresar("966555666");
  const otra = await ingresar("966777888");
  assert.equal((await llamar("perfil", "PATCH", cookie, { nombre: "x" })).status, 400);
  assert.equal((await llamar("perfil", "PATCH", cookie, { nombre: "  Rosa   Quispe  " })).body.nombre, "Rosa Quispe");
  assert.equal((await llamar("direcciones", "POST", cookie, { etiqueta: "C", direccion: "Jr. Ficticio 123" })).status, 400);
  const casa = await llamar("direcciones", "POST", cookie, { etiqueta: "Casa", direccion: "Jr. Ficticio 123", referencia: "Puerta verde" });
  assert.equal(casa.status, 200, JSON.stringify(casa.body));
  assert.equal((await llamar("direcciones/" + casa.body.id, "DELETE", otra)).status, 404, "No se borra la dirección de otra cuenta.");
  for (let i = 2; i <= 10; i++) assert.equal((await llamar("direcciones", "POST", cookie, { etiqueta: "Lugar " + i, direccion: "Av. Ensayo " + i })).status, 200);
  assert.equal((await llamar("direcciones", "POST", cookie, { etiqueta: "Once", direccion: "Av. Ensayo 11" })).body.code, "LIMITE_DIRECCIONES");
  const perfil = (await llamar("perfil", "GET", cookie)).body;
  assert.equal(perfil.nombre, "Rosa Quispe");
  assert.equal(perfil.direcciones.length, 10);
  assert.deepEqual(perfil.direcciones[0], { id: casa.body.id, etiqueta: "Casa", direccion: "Jr. Ficticio 123", referencia: "Puerta verde" });
  assert.equal((await llamar("direcciones/" + casa.body.id, "DELETE", cookie)).status, 200);
  assert.equal((await llamar("sesion", "GET", cookie)).body.direcciones.length, 9);
  assert.equal((await llamar("perfil", "GET", otra)).body.direcciones.length, 0);
});

test("015 AC-04 · historial solo con sesión; el invitado sigue comprando", async () => {
  const cookie = await ingresar("966222333");
  const conCuenta = await comprar(cookie, [{ productId: "A-P01", quantity: 1 }, { productId: "A-P02", quantity: 2 }]);
  const invitado = await comprar("", [{ productId: "A-P02", quantity: 1 }]);
  assert.ok(invitado.reference, "Comprar sin cuenta funciona igual.");
  const { rows } = await base.pool.query("SELECT reference, buyer_id FROM orders WHERE reference = ANY($1)", [[conCuenta.reference, invitado.reference]]);
  assert.ok(rows.find(r => r.reference === conCuenta.reference).buyer_id);
  assert.equal(rows.find(r => r.reference === invitado.reference).buyer_id, null);
  const historial = (await llamar("perfil", "GET", cookie)).body.pedidos;
  assert.deepEqual(historial.map(p => p.referencia), [conCuenta.reference]);
  assert.equal(historial[0].comercio, "Pollería Prueba");
  assert.equal(historial[0].totalCentimos, 5600);
  assert.deepEqual(historial[0].productos.map(p => p.cantidad).sort(), [1, 2]);
  const ajena = await ingresar("966444555");
  assert.equal((await llamar("perfil", "GET", ajena)).body.pedidos.length, 0);
});

test("015 AC-05 · volver a pedir abre un carrito nuevo con lo disponible y avisa lo omitido", async () => {
  const cookie = await ingresar("966888999");
  const anterior = await comprar(cookie, [{ productId: "A-P01", quantity: 1 }, { productId: "A-P02", quantity: 3 }], "marketplace");
  const ajena = await ingresar("966999000");
  assert.equal((await llamar(`pedidos/${anterior.reference}/repetir`, "POST", ajena)).status, 404);

  const r = await llamar(`pedidos/${anterior.reference}/repetir`, "POST", cookie);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.slug, r.body.canal, r.body.omitidos], ["polleria", "marketplace", []]);
  const carrito = await resumeCart(base.pool, r.body.cartToken);
  assert.deepEqual(carrito.items.map(i => [i.productId, i.quantity]).sort(), [["A-P01", 1], ["A-P02", 3]]);
  assert.equal(carrito.origin, "marketplace", "Conserva el canal original (y su comisión).");

  await base.pool.query("UPDATE products SET available=false WHERE id='A-P02'");
  try {
    const parcial = await llamar(`pedidos/${anterior.reference}/repetir`, "POST", cookie);
    assert.deepEqual(parcial.body.omitidos, ["Papas"]);
    assert.deepEqual((await resumeCart(base.pool, parcial.body.cartToken)).items.map(i => i.productId), ["A-P01"]);
    await base.pool.query("UPDATE products SET available=false WHERE id='A-P01'");
    assert.equal((await llamar(`pedidos/${anterior.reference}/repetir`, "POST", cookie)).body.code, "SIN_DISPONIBLES");
  } finally {
    await base.pool.query("UPDATE products SET available=true WHERE id IN ('A-P01','A-P02')");
  }
});

test("015 AC-06 · la administración ve la bandeja de SMS simulados", async () => {
  const login = await admin.POST(new NextRequest("http://localhost/api/v1/admin/sesion", { method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "10.15.9.1" }, body: JSON.stringify({ login: "admin.ayp", password: "AdminLocal-003!" }) }),
  { params: Promise.resolve({ ruta: ["sesion"] }) });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const r = await admin.GET(new NextRequest("http://localhost/api/v1/admin/sms", { headers: { cookie } }), { params: Promise.resolve({ ruta: ["sms"] }) });
  const { mensajes } = await r.json();
  assert.ok(mensajes.some(m => m.destinatario === "966111222" && m.cuerpo.startsWith(`Tu código de ${MARCA.nombre} es `) && /^Tu código de .+ es \d{6}\. /.test(m.cuerpo)));
  const sin = await admin.GET(new NextRequest("http://localhost/api/v1/admin/sms"), { params: Promise.resolve({ ruta: ["sms"] }) });
  assert.equal(sin.status, 401);
});
