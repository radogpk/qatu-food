import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { crearAdministrador, demoMerchants, importMerchants } from "../../scripts/db.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
const { obtenerComercio } = await import("../../src/catalogo/catalogo.ts");
resolver.deregister();

let base;
let ip = 0;

function llamador(modulo, prefijo) {
  return async (url, method = "GET", cookie = "", datos) => {
    const headers = new Headers({ "x-forwarded-for": "10.12.0." + (++ip % 250) });
    if (cookie) headers.set("cookie", cookie);
    if (datos !== undefined) headers.set("content-type", "application/json");
    const request = new NextRequest("http://localhost/api/v1/" + prefijo + "/" + url, {
      method, headers, body: datos !== undefined ? JSON.stringify(datos) : undefined,
    });
    const respuesta = await modulo[method](request, { params: Promise.resolve({ ruta: url.split("?")[0].split("/").map(decodeURIComponent) }) });
    return { status: respuesta.status, body: await respuesta.json(), cookie: respuesta.headers.get("set-cookie")?.split(";")[0] };
  };
}
const llamarAdmin = llamador(admin, "admin");
const llamarGestion = llamador(gestion, "gestion");

async function ingresar(llamar, login, password) {
  const r = await llamar("sesion", "POST", "", { login, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookie;
}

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

test("012 AC-01 · acceso exclusivo del administrador y separado del personal", async () => {
  assert.equal((await llamarAdmin("comercios")).status, 401);
  assert.equal((await llamarAdmin("sesion", "POST", "", { login: "admin.ayp", password: "incorrecta-123" })).status, 401);
  const dueno = await ingresar(llamarGestion, "dueno.a", "SoloLocal-001!");
  assert.equal((await llamarAdmin("comercios", "GET", dueno)).status, 401, "La sesión del dueño no abre la administración.");
  const adm = await ingresar(llamarAdmin, "admin.ayp", "AdminLocal-003!");
  assert.equal((await llamarGestion("pedidos", "GET", adm)).status, 401, "La sesión de administración no abre el panel del comercio.");
  const { status, body } = await llamarAdmin("comercios", "GET", adm);
  assert.equal(status, 200);
  assert.ok(body.comercios.some(c => c.id === "A" && c.publicado));
  assert.doesNotMatch(JSON.stringify(body), /scrypt|password/i, "Nunca expone hashes de clave.");

  // Alta de administrador por consola con clave de variable de entorno; una clave débil se rechaza.
  const db = await base.pool.connect();
  try {
    await assert.rejects(crearAdministrador(db, "fundador", "corta"), /QATU_CLAVE_ADMIN/);
    await crearAdministrador(db, "fundador", "Fundador-Local-2026");
  } finally { db.release(); }
  assert.equal((await llamarAdmin("sesion", "POST", "", { login: "fundador", password: "Fundador-Local-2026" })).status, 200);
});

test("012 AC-02/AC-03/AC-04 · alta web, cambio de clave, publicación validada, accesos y auditoría inmutable", async () => {
  const adm = await ingresar(llamarAdmin, "admin.ayp", "AdminLocal-003!");
  const ficha = {
    nombre: "Caldos Doña Rosa", slug: "caldos-dona-rosa", categoria: "Caldos", plan: "Profesional", diseno: "general-v1",
    sede: { nombre: "Sede Magdalena", direccion: "Jr. Ficticio 123, Huamanga" }, dueno: { login: "dueno.rosa" },
  };
  assert.equal((await llamarAdmin("comercios", "POST", adm, { ...ficha, slug: "Con Espacios" })).status, 400);
  assert.equal((await llamarAdmin("comercios", "POST", adm, { ...ficha, plan: "Gratis" })).status, 400);
  assert.equal((await llamarAdmin("comercios", "POST", adm, { ...ficha, dueno: { login: "dueno.a" } })).status, 409, "Usuario repetido.");
  assert.equal((await llamarAdmin("comercios", "GET", adm)).body.comercios.some(c => c.slug === "caldos-dona-rosa"), false,
    "Un alta fallida no deja comercio a medias.");

  const alta = await llamarAdmin("comercios", "POST", adm, ficha);
  assert.equal(alta.status, 200, JSON.stringify(alta.body));
  const { comercio, sede, acceso } = alta.body;
  assert.equal(comercio.publicado, false);
  assert.equal(comercio.dominio, "caldos-dona-rosa.test");
  assert.match(acceso.claveTemporal, /^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/);
  assert.equal((await llamarAdmin("comercios", "POST", adm, { ...ficha, dueno: { login: "otro.dueno" } })).body.code, "DUPLICADO");
  assert.equal(await obtenerComercio("caldos-dona-rosa"), null, "Un borrador no aparece en la vitrina.");
  const { rows: [m] } = await base.pool.query("SELECT rate_bps FROM merchants WHERE id=$1", [comercio.id]);
  assert.equal(m.rate_bps, 200);

  // Publicar sin carta: 409 con lo que falta.
  const sinCarta = await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { publicado: true });
  assert.equal(sinCarta.status, 409);
  assert.equal(sinCarta.body.code, "NO_LISTO_PARA_PUBLICAR");
  assert.match(sinCarta.body.error, /plato disponible/);
  assert.match(sinCarta.body.error, /RUC/);
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { ruc: "123" })).status, 400);
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { razonSocial: "Caldos Doña Rosa E.I.R.L. (ficticia)", ruc: "20999999991" })).status, 200);

  // El dueño ingresa con la clave temporal: solo puede cambiarla.
  let dueno = await ingresar(llamarGestion, "dueno.rosa", acceso.claveTemporal);
  const sesion = await llamarGestion("sesion", "GET", dueno);
  assert.equal(sesion.body.debeCambiarClave, true);
  const bloqueado = await llamarGestion("productos", "GET", dueno);
  assert.equal(bloqueado.status, 403);
  assert.equal(bloqueado.body.code, "CAMBIO_CLAVE_REQUERIDO");
  assert.equal((await llamarGestion("clave", "POST", dueno, { claveActual: acceso.claveTemporal, claveNueva: "sololetras" })).status, 400);
  assert.equal((await llamarGestion("clave", "POST", dueno, { claveActual: "no-es-la-clave", claveNueva: "RosaLocal-2026!" })).status, 400);
  assert.equal((await llamarGestion("clave", "POST", dueno, { claveActual: acceso.claveTemporal, claveNueva: "RosaLocal-2026!" })).status, 200);
  assert.equal((await llamarGestion("sesion", "GET", dueno)).body.debeCambiarClave, false);
  const plato = await llamarGestion("productos", "POST", dueno, { nombre: "Caldo de gallina", precioCentimos: 1500, disponible: true, imagen: null, intento: randomUUID() });
  assert.equal(plato.status, 200, JSON.stringify(plato.body));

  // Publicación con carta y dueño activo.
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { publicado: true })).status, 200);
  const enVitrina = await obtenerComercio("caldos-dona-rosa");
  assert.equal(enVitrina?.comercio.branchId, sede.id);

  // Cambio de plan, nueva sede y personal.
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { plan: "Negocio" })).body.tasaPuntos, 400);
  const sede2 = await llamarAdmin("comercios/" + comercio.id + "/sedes", "POST", adm, { nombre: "Sede Centro", direccion: "Portal Ficticio 4" });
  assert.equal(sede2.body.id, comercio.id + "-2");
  const cocina = await llamarAdmin("sedes/" + sede2.body.id + "/personal", "POST", adm, { login: "cocina.rosa", rol: "cocina" });
  assert.equal(cocina.status, 200);
  assert.equal((await llamarAdmin("sedes/" + sede2.body.id + "/personal", "POST", adm, { login: "x", rol: "cocina" })).status, 400);
  assert.equal((await llamarAdmin("sedes/" + sede2.body.id + "/personal", "POST", adm, { login: "jefe.rosa", rol: "gerente" })).status, 400);

  // Restablecer acceso: cierra sesiones y exige nuevo cambio.
  const reset = await llamarAdmin("personal/dueno.rosa/restablecer", "POST", adm, { motivo: "Olvidó la clave" });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.sesionesCerradas, 1);
  assert.equal((await llamarGestion("sesion", "GET", dueno)).status, 401);
  assert.equal((await llamarGestion("sesion", "POST", "", { login: "dueno.rosa", password: "RosaLocal-2026!" })).status, 401);
  dueno = await ingresar(llamarGestion, "dueno.rosa", reset.body.claveTemporal);
  assert.equal((await llamarGestion("sesion", "GET", dueno)).body.debeCambiarClave, true);

  // Desactivar: el único dueño de un comercio publicado no; cocina sí y deja de ingresar.
  const sinDueno = await llamarAdmin("personal/dueno.rosa", "PATCH", adm, { activo: false });
  assert.equal(sinDueno.status, 409);
  assert.equal(sinDueno.body.code, "SIN_DUENO");
  const cocinaSesion = await ingresar(llamarGestion, "cocina.rosa", cocina.body.claveTemporal);
  assert.equal((await llamarAdmin("personal/cocina.rosa", "PATCH", adm, { activo: false, motivo: "Dejó el local" })).status, 200);
  assert.equal((await llamarGestion("sesion", "GET", cocinaSesion)).status, 401);
  assert.equal((await llamarGestion("sesion", "POST", "", { login: "cocina.rosa", password: cocina.body.claveTemporal })).status, 401);

  // Despublicar exige motivo y retira el comercio de la vitrina.
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { publicado: false })).status, 400);
  assert.equal((await llamarAdmin("comercios/" + comercio.id, "PATCH", adm, { publicado: false, motivo: "Pidió pausar la plataforma" })).status, 200);
  assert.equal(await obtenerComercio("caldos-dona-rosa"), null);

  // Auditoría completa, por comercio, sin claves, e inmutable.
  const { body: { eventos } } = await llamarAdmin("auditoria?comercio=" + comercio.id, "GET", adm);
  assert.deepEqual(eventos.map(e => e.accion).reverse(), [
    "crear_comercio", "crear_sede", "crear_personal", "editar_comercio", "publicar_comercio", "cambiar_plan", "crear_sede", "crear_personal",
    "restablecer_acceso", "desactivar_personal", "despublicar_comercio",
  ]);
  assert.ok(eventos.every(e => e.actor === "admin.ayp"));
  const plan = eventos.find(e => e.accion === "cambiar_plan");
  assert.deepEqual([plan.antes, plan.despues], [{ plan: "Profesional", tasaPuntos: 200 }, { plan: "Negocio", tasaPuntos: 400 }]);
  assert.equal(eventos.find(e => e.accion === "despublicar_comercio").motivo, "Pidió pausar la plataforma");
  assert.doesNotMatch(JSON.stringify(eventos), new RegExp(acceso.claveTemporal + "|" + reset.body.claveTemporal + "|scrypt"));
  await assert.rejects(base.pool.query("UPDATE admin_audit SET actor='otro'"), /no admite cambios/);
  await assert.rejects(base.pool.query("DELETE FROM admin_audit"), /no admite cambios/);
});
