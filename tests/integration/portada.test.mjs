// 026 · Portada (verticales, cocinas, promociones), búsqueda agrupada y semilla de demostración solo fuera de producción.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants, semillaHuamanga } from "../../scripts/db.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const inicio = await import("../../src/catalogo/inicio.ts");
const catalogo = await import("../../src/catalogo/catalogo.ts");
const rutaInicio = await import("../../src/app/api/v1/inicio/route.ts");
const rutaBuscar = await import("../../src/app/api/v1/buscar/route.ts");
const { proxy } = await import("../../src/proxy.ts");
resolver.deregister();

let base;
const entorno = { NODE_ENV: process.env.NODE_ENV, QATU_DEMO: process.env.QATU_DEMO, QATU_CORS_LOCAL: process.env.QATU_CORS_LOCAL };
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try {
    await importMerchants(db, await demoMerchants(), true);
    await importMerchants(db, await semillaHuamanga(), true);
  } finally { db.release(); }
});
after(async () => {
  Object.assign(process.env, entorno);
  if (entorno.QATU_DEMO === undefined) delete process.env.QATU_DEMO;
  if (globalThis.aypPool) await getPool().end();
  if (base) await base.close();
});

test("026 AC-01 · la portada agrupa verticales con su cantidad, cocinas presentes y promociones públicas", async () => {
  const p = await inicio.portada("huamanga");
  const cantidad = Object.fromEntries(p.verticales.map(v => [v.slug, v.cantidad]));
  assert.ok(cantidad.restaurantes >= 13 && cantidad.licoreria === 2 && cantidad.farmacia === 2 && cantidad.mercado === 2);
  assert.equal(p.verticales.at(-1).slug, "envios");
  // 027 · Envíos activo (tarifas provisionales de la migración 029) y enlazado a su formulario.
  assert.equal(p.verticales.at(-1).proximamente, false);
  assert.equal(p.verticales.at(-1).enlace, "/envios");
  assert.deepEqual(p.enviosGratis, []);
  assert.ok(p.verticales.find(v => v.slug === "licoreria").aviso.includes("28681"));
  assert.ok(p.cocinas.every(k => k.cantidad > 0));
  assert.ok(p.cocinas.some(k => k.slug === "ayacuchana"));
  assert.ok(p.promociones.length >= 1 && p.promociones.every(x => /^[A-Z0-9]+$/.test(x.codigo)));
  const brasa = p.comercios.find(c => c.slug === "brasa-retablo");
  assert.equal(brasa.vertical, "restaurantes");
  assert.ok(brasa.rating >= 1 && brasa.rating <= 5 && brasa.reviews > 0 && brasa.logo.startsWith("/imagenes/demo/"));
  assert.equal(typeof brasa.deliveryFeeCents, "number");
  const http = await (await rutaInicio.GET(new NextRequest("http://127.0.0.1/api/v1/inicio?ciudad=huamanga"))).json();
  assert.equal(http.comercios.length, p.comercios.length);
});

test("026 AC-02 · la búsqueda sin tildes agrupa locales, platos y productos y trata comodines como texto", async () => {
  const r = await inicio.buscar("POLLO", "huamanga");
  assert.ok(r.locales.some(c => c.cuisines.includes("pollo-a-la-brasa")));
  assert.ok(r.platos.length > 0 && r.platos.every(x => ["restaurantes", "pasteleria"].includes(x.vertical)));
  const cerveza = await inicio.buscar("cervéza", "huamanga");
  assert.ok(cerveza.productos.some(x => x.vertical === "licoreria"));
  assert.deepEqual(await inicio.buscar("%", "huamanga"), { consulta: "%", locales: [], platos: [], productos: [] });
  const comodin = await inicio.buscar("%%", "huamanga");
  assert.equal(comodin.platos.length + comodin.productos.length, 0);
  const http = await rutaBuscar.GET(new NextRequest("http://127.0.0.1/api/v1/buscar?q=pizza&ciudad=huamanga"));
  assert.equal(http.status, 200);
  assert.ok((await http.json()).locales.some(c => c.slug === "pizza-kuntur"));
});

test("026 AC-03 · en producción sin QATU_DEMO los comercios de demostración no se listan ni aparecen en búsquedas", async () => {
  process.env.NODE_ENV = "production"; delete process.env.QATU_DEMO;
  try {
    const nombres = (await catalogo.listarComercios("huamanga")).map(c => c.slug).sort();
    assert.deepEqual(nombres, ["pizzeria", "polleria"]);
    assert.equal((await inicio.buscar("cerveza", "huamanga")).productos.length, 0);
    assert.equal(await catalogo.obtenerComercio("brasa-retablo"), null);
    process.env.QATU_DEMO = "1";
    assert.ok((await catalogo.listarComercios("huamanga")).length > 20);
  } finally { process.env.NODE_ENV = entorno.NODE_ENV; if (entorno.QATU_DEMO === undefined) delete process.env.QATU_DEMO; else process.env.QATU_DEMO = entorno.QATU_DEMO; }
});

test("026 AC-06 · CORS solo con QATU_CORS_LOCAL=1 y solo para orígenes localhost con puerto, sin credenciales", async () => {
  const pedir = (origen, metodo = "GET", ruta = "/api/v1/inicio") => proxy(new NextRequest("http://127.0.0.1:3000" + ruta, { method: metodo, headers: origen ? { origin: origen } : {} }));
  try {
    delete process.env.QATU_CORS_LOCAL;
    assert.equal((await pedir("http://localhost:5050")).headers.get("access-control-allow-origin"), null);
    process.env.QATU_CORS_LOCAL = "1";
    const r = await pedir("http://localhost:5050");
    assert.equal(r.headers.get("access-control-allow-origin"), "http://localhost:5050");
    assert.equal(r.headers.get("access-control-allow-credentials"), null);
    const previa = await pedir("http://127.0.0.1:5050", "OPTIONS", "/api/v1/carritos");
    assert.equal(previa.status, 204);
    assert.equal(previa.headers.get("access-control-allow-methods"), "GET, POST");
    for (const ajeno of ["https://localhost:5050", "http://localhost", "http://ayp.ejemplo-ficticio.invalid", "http://localhost:5050.evil.invalid", "null"]) {
      assert.equal((await pedir(ajeno)).headers.get("access-control-allow-origin"), null, ajeno);
    }
  } finally { if (entorno.QATU_CORS_LOCAL === undefined) delete process.env.QATU_CORS_LOCAL; else process.env.QATU_CORS_LOCAL = entorno.QATU_CORS_LOCAL; }
});

test("026 AC-07 · el nombre visible sale solo de marca.json y está aplicado en la app y los manifiestos", async () => {
  const { execFileSync } = await import("node:child_process");
  const { readFileSync } = await import("node:fs");
  const marca = JSON.parse(readFileSync("marca.json", "utf8"));
  assert.match(execFileSync(process.execPath, ["scripts/aplicar-marca.mjs", "--comprobar"], { encoding: "utf8" }), /aplicada en todos/);
  const { MARCA } = await import("../../src/marca.ts");
  assert.equal(MARCA.nombre, marca.nombre);
  assert.equal(JSON.parse(readFileSync("public/aplicacion.webmanifest", "utf8")).name, marca.nombre);
  assert.match(readFileSync("movil/lib/marca.dart", "utf8"), new RegExp(`marcaNombre = '${marca.nombre}'`));
  // Ningún texto visible de la web conserva el nombre anterior (los identificadores internos AYP_, ayp- y AYP- sí).
  const { readdirSync, statSync } = await import("node:fs");
  const archivos = []; const recorrer = d => readdirSync(d).forEach(n => { const r = d + "/" + n; statSync(r).isDirectory() ? recorrer(r) : /\.tsx?$/.test(n) && archivos.push(r); });
  recorrer("src");
  const restos = archivos.flatMap(a => readFileSync(a, "utf8").split("\n").map((l, i) => [a, i + 1, l]))
    .filter(([a, , l]) => a !== "src/marca.ts" && /AYP Huamanga|(?<![\w"'\-./])AYP(?![\w\-"'])/.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));
  assert.deepEqual(restos.map(([a, n]) => a + ":" + n), []);
});
