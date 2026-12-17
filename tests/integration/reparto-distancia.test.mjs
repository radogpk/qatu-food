process.env.QATU_RELOJ_PRUEBA = "2026-12-13T15:00:00-05:00";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { confirmOrder, openCart, resumeCart, reviewCart } from "../../src/compra-servidor/compras.ts";
import { opcionesEntrega } from "../../src/despacho/cotizacion.ts";
import { dentro, recorridoM } from "../../src/lib/geo.ts";
import { distanciaRutaM } from "../../src/mapa/rutas.ts";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const mapa = await import("../../src/app/api/v1/despacho/mapa/route.ts");
resolver.deregister();

let base, cookieAdmin, ensayo;
// Croquis ficticio de Huamanga (seed de 016): sede A1 y zona «Centro».
const SEDE = { lat: -13.16, lng: -74.225 };
const CERCA = { lat: -13.1605, lng: -74.2255 };      // ~90 m
const LEJOS = { lat: -13.1750, lng: -74.2100 };      // dentro de Centro, ~3 km de recorrido
const FUERA = { lat: -13.2500, lng: -74.3000 };

async function llamarAdmin(ruta, method = "GET", datos) {
  const headers = new Headers({ "x-forwarded-for": "10.16.0.1" });
  if (cookieAdmin) headers.set("cookie", cookieAdmin);
  if (datos !== undefined) headers.set("content-type", "application/json");
  const r = await admin[method](new NextRequest("http://localhost/api/v1/admin/" + ruta, { method, headers, body: datos === undefined ? undefined : JSON.stringify(datos) }),
    { params: Promise.resolve({ ruta: ruta.split("/").map(decodeURIComponent) }) });
  return { status: r.status, body: await r.json(), cookie: r.headers.get("set-cookie") };
}
async function carrito() {
  const t = (await base.pool.query("SELECT direct_entry_token FROM branches WHERE id='A1'")).rows[0];
  return (await openCart(base.pool, { branchId: "A1", entryToken: t.direct_entry_token })).cartToken;
}
const entrega = (punto) => ({ zona: "Centro", franja: "Ensayo local", fecha: ensayo.fecha, direccion: "Jr. Ficticio 456", ...(punto ? { punto } : {}) });
async function revisar(punto) {
  const cartToken = await carrito();
  return { cartToken, rev: await reviewCart(base.pool, { cartToken, items: [{ productId: "A-P02", quantity: 1 }], entrega: entrega(punto) }) };
}

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
  ensayo = (await opcionesEntrega(base.pool, "A1")).opciones.find(o => o.franja === "Ensayo local");
  const login = await llamarAdmin("sesion", "POST", { login: "admin.ayp", password: "AdminLocal-003!" });
  cookieAdmin = login.cookie.split(";")[0];
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("016 AC-01 · geometría: punto en polígono y recorrido estimado", () => {
  const cuadrado = [[0, 0], [0, 1], [1, 1], [1, 0]];
  assert.equal(dentro(cuadrado, { lat: 0.5, lng: 0.5 }), true);
  assert.equal(dentro(cuadrado, { lat: 1.5, lng: 0.5 }), false);
  const m = recorridoM(SEDE, LEJOS);
  assert.ok(m > 2500 && m < 3500, "recorrido " + m);
  assert.equal(recorridoM(SEDE, SEDE), 0);
});

test("016 AC-02 · croquis público de la sede y configuración en /admin con auditoría", async () => {
  const r = await mapa.GET(new NextRequest("http://localhost/api/v1/despacho/mapa?sede=A1"));
  const m = await r.json();
  assert.deepEqual(m.sede, SEDE);
  assert.equal(m.zonas[0].zona, "Centro");
  assert.equal(m.porDistancia, null, "La tarifa por distancia empieza apagada.");
  assert.deepEqual(await (await mapa.GET(new NextRequest("http://localhost/api/v1/despacho/mapa?sede=NO"))).json(), { sede: null, zonas: [], porDistancia: null });

  const sinSesion = cookieAdmin; cookieAdmin = "";
  assert.equal((await llamarAdmin("reparto")).status, 401);
  cookieAdmin = sinSesion;
  const config = (await llamarAdmin("reparto")).body;
  const aliado = config.aliados.find(a => a.id === "aliado-demo");
  assert.equal(aliado.zonas.find(z => z.zona === "Centro").poligono.length, 4);
  assert.ok(aliado.franjas.includes("Noche"));
  assert.equal((await llamarAdmin("reparto/aliados/aliado-demo/tarifa", "PUT", { activa: true, incluidosM: 3000, porKmCentimos: 100, maxM: 1000, extraBps: 10000 })).status, 400);
  assert.equal((await llamarAdmin("reparto/aliados/nadie/tarifa", "PUT", { activa: true, incluidosM: 0, porKmCentimos: 100, maxM: 5000, extraBps: 10000 })).status, 404);
  assert.equal((await llamarAdmin("reparto/aliados/aliado-demo/zonas/Centro", "PUT", { poligono: [[0, 0], [1, 1]] })).body.code, "POLIGONO_INVALIDO");
  assert.equal((await llamarAdmin("reparto/aliados/aliado-demo/zonas/Inexistente", "PUT", { poligono: [[0, 0], [0, 1], [1, 1]] })).status, 404);
  assert.equal((await llamarAdmin("reparto/sedes/A1", "PUT", { lat: 200, lng: 0 })).status, 400);
  const { rows } = await base.pool.query("SELECT count(*)::int AS n FROM admin_audit WHERE accion IN ('tarifa_distancia','zona_poligono','sede_ubicada')");
  assert.equal(rows[0].n, 0, "Los intentos rechazados no dejan auditoría.");
});

test("016 AC-03 · sin tarifa por distancia: la ubicación es opcional, pero debe caer en la zona", async () => {
  const sinPunto = await revisar(null);
  assert.equal(sinPunto.rev.envioCentimos, ensayo.envioCentimos);
  assert.deepEqual(sinPunto.rev.entrega, entrega(null));
  await assert.rejects(revisar(FUERA), { code: "FUERA_DE_COBERTURA" });
  await assert.rejects(revisar({ lat: "x", lng: 1 }), { code: "UBICACION_INVALIDA" });
  const conPunto = await revisar(CERCA);
  assert.equal(conPunto.rev.envioCentimos, ensayo.envioCentimos, "Sin tarifa activa, el precio es el de la franja.");
  assert.deepEqual(conPunto.rev.entrega.punto, CERCA);
});

test("016 AC-04 · con tarifa por distancia: km adicionales, recargos y parte del aliado; queda en el viaje y la liquidación", async () => {
  assert.equal((await llamarAdmin("reparto/aliados/aliado-demo/tarifa", "PUT", { activa: true, incluidosM: 2000, porKmCentimos: 150, maxM: 3600, extraBps: 8000 })).status, 200);
  const lluvia = await llamarAdmin("reparto/aliados/aliado-demo/recargos", "POST", { nombre: "Lluvia", centimos: 200 });
  assert.equal(lluvia.status, 200, JSON.stringify(lluvia.body));
  const noche = await llamarAdmin("reparto/aliados/aliado-demo/recargos", "POST", { nombre: "Noche", centimos: 300, franja: "Noche" });
  assert.equal((await llamarAdmin("reparto/aliados/aliado-demo/recargos", "POST", { nombre: "Otra", centimos: 100, franja: "Madrugada" })).status, 400);
  assert.equal((await llamarAdmin(`reparto/recargos/${lluvia.body.id}`, "PATCH", { activo: true })).status, 200);
  assert.equal((await llamarAdmin(`reparto/recargos/${noche.body.id}`, "PATCH", { activo: true })).status, 200);

  await assert.rejects(revisar(null), { code: "UBICACION_REQUERIDA" });
  const cerca = await revisar(CERCA);
  assert.equal(cerca.rev.envioCentimos, ensayo.envioCentimos + 200, "Dentro de lo incluido solo suma la lluvia; el recargo de noche no aplica a esta franja.");
  const lejos = await revisar(LEJOS);
  const d = lejos.rev.envioDetalle;
  assert.equal(d.kmAdicionales, Math.ceil((distanciaRutaM(SEDE, LEJOS) - 2000) / 1000));
  assert.deepEqual(d.recargos, [{ nombre: "Lluvia", centimos: 200 }]);
  const extra = d.kmAdicionales * 150 + 200;
  assert.equal(lejos.rev.envioCentimos, ensayo.envioCentimos + extra);

  // Cambiar el recargo entre la revisión y la confirmación obliga a volver a cotizar.
  const pedido = { cartToken: lejos.cartToken, revision: lejos.rev.revision, intento: randomUUID(), nombre: "Compra Ficticia", contacto: "966000333" };
  await llamarAdmin(`reparto/recargos/${lluvia.body.id}`, "PATCH", { activo: false });
  await assert.rejects(confirmOrder(base.pool, pedido), { code: "TARIFA_CAMBIO" });
  await llamarAdmin(`reparto/recargos/${lluvia.body.id}`, "PATCH", { activo: true });
  const ok = await confirmOrder(base.pool, pedido);
  assert.equal(ok.envioCentimos, ensayo.envioCentimos + extra);
  const { rows: [viaje] } = await base.pool.query(`SELECT fee_cents, carrier_cents, dest_lat::float8 AS lat, dest_lng::float8 AS lng, distance_m, fee_detail
    FROM delivery_trips t JOIN orders o ON o.id=t.order_id WHERE o.reference=$1`, [ok.reference]);
  assert.deepEqual([viaje.lat, viaje.lng, viaje.distance_m], [LEJOS.lat, LEJOS.lng, distanciaRutaM(SEDE, LEJOS)]);
  assert.equal(viaje.fee_cents, ensayo.envioCentimos + extra);
  const base0 = (await base.pool.query("SELECT carrier_cents FROM delivery_rules WHERE carrier_id='aliado-demo' AND slot='Ensayo local'")).rows[0].carrier_cents;
  assert.equal(viaje.carrier_cents, base0 + Math.round(extra * 0.8), "El aliado recibe el 80 % de lo adicional.");
  assert.equal(viaje.fee_detail.kmAdicionales, d.kmAdicionales);

  // Fuera del alcance máximo.
  await llamarAdmin("reparto/aliados/aliado-demo/tarifa", "PUT", { activa: true, incluidosM: 1000, porKmCentimos: 150, maxM: 2000, extraBps: 8000 });
  await assert.rejects(revisar(LEJOS), { code: "FUERA_DE_ALCANCE" });
  // Zona elegida distinta de la del punto.
  await llamarAdmin("reparto/aliados/aliado-demo/zonas/Centro", "PUT", { poligono: [[-13.159, -74.226], [-13.159, -74.224], [-13.161, -74.224], [-13.161, -74.226]] });
  await assert.rejects(revisar(LEJOS), { code: "FUERA_DE_COBERTURA" });
  const { rows } = await base.pool.query("SELECT accion, actor FROM admin_audit WHERE accion IN ('tarifa_distancia','zona_poligono','recargo_creado','recargo_activado','recargo_desactivado') ORDER BY id");
  assert.deepEqual(rows.map(r => r.accion), ["tarifa_distancia", "recargo_creado", "recargo_creado", "recargo_activado", "recargo_activado", "recargo_desactivado", "recargo_activado", "tarifa_distancia", "zona_poligono"]);
  assert.ok(rows.every(r => r.actor === "admin.ayp"));
});

test("016 AC-05 · ubicación de la sede desde /admin", async () => {
  const r = await llamarAdmin("reparto/sedes/B1", "PUT", { lat: -13.17, lng: -74.22 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const { rows } = await base.pool.query("SELECT lat::float8 AS lat, lng::float8 AS lng FROM branches WHERE id='B1'");
  assert.deepEqual(rows[0], { lat: -13.17, lng: -74.22 });
  assert.equal((await llamarAdmin("reparto/sedes/NO", "PUT", { lat: -13.17, lng: -74.22 })).status, 404);
  await assert.rejects(base.pool.query("UPDATE branches SET lat=NULL WHERE id='B1'"), /branches_ubicacion_completa/);
});
