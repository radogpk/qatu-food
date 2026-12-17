import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const catalogo = await import("../../src/catalogo/catalogo.ts");
const ciudades = await import("../../src/admin/ciudades.ts");
const administracion = await import("../../src/admin/administracion.ts");
const rutaComercios = await import("../../src/app/api/v1/comercios/route.ts");
const rutaCiudades = await import("../../src/app/api/v1/ciudades/route.ts");
resolver.deregister();

let base;
const admin = { id: "ensayo", login: "admin.ensayo" };
const ficha = (slug, ciudad) => ({ nombre: "Caldos de " + slug, slug, categoria: "Caldos", plan: "Negocio", diseno: "general-v1",
  sede: { nombre: "Sede " + slug, direccion: "Jr. Ficticio 45", ...(ciudad === undefined ? {} : { ciudad }) }, dueno: { login: "dueno." + slug } });
const nombres = lista => lista.map(c => c.name).sort();
const comerciosHttp = async q => (await (await rutaComercios.GET(new NextRequest("http://127.0.0.1/api/v1/comercios" + q))).json());

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
});
after(async () => {
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("023 AC-01 · Huamanga inicial, alta de ciudades y sedes con ciudad", async () => {
  assert.deepEqual(await catalogo.listarCiudades(), [{ slug: "huamanga", name: "Huamanga", region: "Ayacucho", sedes: 2 }]);
  const { rows } = await base.pool.query("SELECT id, city FROM branches ORDER BY id");
  assert.deepEqual(rows.map(r => [r.id, r.city]), [["A1", "huamanga"], ["B1", "huamanga"]]);
  assert.deepEqual(await ciudades.crearCiudad(admin, { slug: "huanta", nombre: "Huanta", region: "Ayacucho" }),
    { slug: "huanta", nombre: "Huanta", region: "Ayacucho", activa: false });
  await assert.rejects(ciudades.crearCiudad(admin, { slug: "huanta", nombre: "Otra", region: "Ayacucho" }), { codigo: "CIUDAD_DUPLICADA" });
  await assert.rejects(ciudades.crearCiudad(admin, { slug: "Huanta!", nombre: "Huanta", region: "Ayacucho" }), { status: 400 });
  await assert.rejects(ciudades.crearCiudad(admin, { slug: "cusco", nombre: "C", region: "Cusco" }), { status: 400 });
  await assert.rejects(administracion.crearComercio(admin, ficha("caldos-cusco", "cusco")), { codigo: "CIUDAD_INVALIDA" });
  const alta = await administracion.crearComercio(admin, ficha("caldos-huanta", "huanta"));
  assert.equal(alta.sede.ciudad, "huanta");
  assert.equal((await administracion.crearComercio(admin, ficha("caldos-centro"))).sede.ciudad, "huamanga");
  const { rows: auditoria } = await base.pool.query("SELECT accion, despues->>'ciudad' AS ciudad FROM admin_audit WHERE accion IN ('crear_ciudad','crear_sede') ORDER BY id");
  assert.deepEqual(auditoria.map(a => a.accion), ["crear_ciudad", "crear_sede", "crear_sede"]);
  assert.equal(auditoria[1].ciudad, "huanta");
});

test("023 AC-02 · la vitrina y la API filtran por ciudad activa", async () => {
  const { rows: [{ merchant_id: huanta }] } = await base.pool.query("SELECT merchant_id FROM branches WHERE city='huanta'");
  await base.pool.query("UPDATE merchants SET published=true WHERE id=$1", [huanta]);
  // Inactiva: no se ofrece aunque tenga un comercio publicado.
  assert.equal((await catalogo.listarCiudades()).length, 1);
  assert.deepEqual(await catalogo.listarComercios("huanta"), []);
  await ciudades.cambiarCiudad(admin, "huanta", { activa: true });
  const lista = await (await rutaCiudades.GET()).json();
  assert.deepEqual(lista.ciudades.map(c => [c.slug, c.sedes]), [["huamanga", 2], ["huanta", 1]]);
  assert.deepEqual(nombres(await catalogo.listarComercios("huanta")), ["Caldos de caldos-huanta"]);
  assert.deepEqual(nombres(await catalogo.listarComercios()), ["Pizzería Prueba", "Pollería Prueba"]);
  const http = await comerciosHttp("?ciudad=huanta");
  assert.deepEqual([http.ciudad, http.comercios.map(c => c.city)], ["huanta", ["huanta"]]);
  const desconocida = await comerciosHttp("?ciudad=lima");
  assert.deepEqual([desconocida.ciudad, desconocida.comercios.length], ["huamanga", 2]);
  // Al desactivarla, sale de la vitrina, pero la web propia del comercio sigue respondiendo.
  await ciudades.cambiarCiudad(admin, "huanta", { activa: false });
  assert.equal((await comerciosHttp("?ciudad=huanta")).ciudad, "huamanga");
  assert.deepEqual(await catalogo.listarComercios("huanta"), []);
  assert.ok(await catalogo.obtenerComercio("caldos-huanta"));
  await assert.rejects(ciudades.cambiarCiudad(admin, "huamanga", { activa: false }), { codigo: "ULTIMA_CIUDAD" });
  await assert.rejects(ciudades.cambiarCiudad(admin, "lima", { activa: true }), { status: 404 });
  const { rows } = await base.pool.query("SELECT accion FROM admin_audit WHERE entidad='ciudad' ORDER BY id");
  assert.deepEqual(rows.map(r => r.accion), ["crear_ciudad", "activar_ciudad", "desactivar_ciudad"]);
});
