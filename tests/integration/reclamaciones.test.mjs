import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
const MARCA = JSON.parse(readFileSync(new URL("../../marca.json", import.meta.url), "utf8"));
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { depurar } from "../../scripts/depurar-reclamaciones.mjs";

const resolver = registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") return nextResolve("next/server.js", context);
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
  return nextResolve(specifier, context);
} });
const { getPool } = await import("../../src/lib/db.ts");
const libro = await import("../../src/app/api/v1/reclamaciones/route.ts");
const hoja = await import("../../src/app/api/v1/reclamaciones/hoja/[token]/route.ts");
const admin = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const gestion = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
const { sumarDiasHabiles, diasHabilesRestantes, diaLima, esHabil } = await import("../../src/lib/dias-habiles.ts");
resolver.deregister();

let base;
let ip = 0;
const ANIO = Number(diaLima().slice(0, 4));
process.env.QATU_PROXIES_CONFIABLES = "1";

function llamador(modulo, prefijo) {
  return async (url, method = "GET", cookie = "", datos) => {
    const headers = new Headers({ "x-forwarded-for": "10.13.0." + (++ip % 250) });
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

async function registrar(datos) {
  const request = new NextRequest("http://localhost/api/v1/reclamaciones", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.13.1." + (++ip % 250) }, body: JSON.stringify(datos),
  });
  const r = await libro.POST(request);
  return { status: r.status, body: await r.json() };
}
async function verHoja(token) {
  const r = await hoja.GET(new Request("http://localhost/api/v1/reclamaciones/hoja/" + token), { params: Promise.resolve({ token }) });
  return { status: r.status, body: await r.json() };
}
async function ingresar(llamar, login, password) {
  const r = await llamar("sesion", "POST", "", { login, password });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.cookie;
}

const consumidor = (extra = {}) => ({
  nombre: "Rosa Quispe Huamán", documentoTipo: "DNI", documentoNumero: "40000001", domicilio: "Jr. Ficticio 123, Huamanga",
  telefono: "966000111", email: "rosa.ficticia@example.test", menorDeEdad: false, apoderado: null, ...extra,
});
const hojaBase = (extra = {}) => ({
  intento: randomUUID(), proveedor: "polleria", tipo: "reclamo", bienTipo: "producto", montoCentimos: 4000,
  descripcionBien: "Combo familiar para delivery", pedidoReferencia: null, detalle: "El pedido llegó incompleto, faltaron las papas.",
  pedido: "Devolución del monto de las papas.", declaracion: true, consumidor: consumidor(), ...extra,
});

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

test("013 AC-03 · plazo de 15 días hábiles sin sábados, domingos ni feriados", () => {
  const feriados = new Set(["2026-12-08", "2026-12-09", "2026-12-25"]);
  assert.equal(esHabil("2026-12-05", feriados), false, "Sábado");
  assert.equal(esHabil("2026-12-08", feriados), false, "Feriado");
  // Viernes 4: lunes 7 cuenta, 8 y 9 son feriados, 25 es feriado.
  assert.equal(sumarDiasHabiles("2026-12-04", 15, feriados), "2026-12-30");
  assert.equal(sumarDiasHabiles("2026-12-04", 1, feriados), "2026-12-07");
  assert.equal(diasHabilesRestantes("2026-12-04", "2026-12-30", feriados), 15);
  assert.equal(diasHabilesRestantes("2026-12-30", "2026-12-30", feriados), 0);
  assert.equal(diasHabilesRestantes("2027-01-04", "2026-12-30", feriados), -3, "Cuentan el 31, el 1 (no es feriado en este conjunto de prueba) y el 4.");
});

test("013 AC-01/AC-02/AC-04 · registro con correlativo, datos del proveedor, copia simulada e idempotencia", async () => {
  const proveedores = await libro.GET();
  const lista = await proveedores.json();
  assert.ok(lista.plataforma.razonSocial.startsWith(MARCA.nombre + " "), lista.plataforma.razonSocial);
  const polleria = lista.comercios.find(c => c.slug === "polleria");
  assert.equal(polleria.ruc, "20000000001");
  assert.equal(polleria.sedes[0].id, "A1");

  // Validaciones del formulario.
  assert.equal((await registrar(hojaBase({ declaracion: false }))).status, 400);
  assert.equal((await registrar(hojaBase({ consumidor: consumidor({ documentoNumero: "4000001" }) }))).status, 400, "DNI de 7 dígitos");
  assert.equal((await registrar(hojaBase({ consumidor: consumidor({ email: "sin-correo" }) }))).status, 400);
  assert.equal((await registrar(hojaBase({ consumidor: consumidor({ menorDeEdad: true }) }))).status, 400, "Menor sin apoderado");
  assert.equal((await registrar(hojaBase({ tipo: "sugerencia" }))).status, 400);
  assert.equal((await registrar(hojaBase({ proveedor: "no-existe" }))).status, 404);
  assert.equal((await registrar(hojaBase({ pedidoReferencia: "123" }))).status, 400);

  const primera = hojaBase({ pedidoReferencia: "AYP-ABC123" });
  const r1 = await registrar(primera);
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  assert.equal(r1.body.numero, `A-000001-${ANIO}`);
  assert.equal(r1.body.repetido, false);
  const { rows: festivos } = await base.pool.query("SELECT to_char(dia,'YYYY-MM-DD') AS d FROM feriados");
  assert.equal(r1.body.venceEl, sumarDiasHabiles(diaLima(), 15, new Set(festivos.map(f => f.d))));

  // Reintento del mismo envío: misma hoja y mismo enlace; el intento con otros datos se rechaza.
  const repetida = await registrar(primera);
  assert.deepEqual([repetida.body.numero, repetida.body.repetido, repetida.body.token], [r1.body.numero, true, r1.body.token]);
  const otra = await registrar({ ...primera, detalle: "Otro detalle distinto del original." });
  assert.equal(otra.status, 409);
  assert.equal(otra.body.code, "INTENTO_REUTILIZADO");

  const r2 = await registrar(hojaBase({ tipo: "queja", bienTipo: "servicio", montoCentimos: null, consumidor: consumidor({
    documentoTipo: "CE", documentoNumero: "ce001234", menorDeEdad: true, apoderado: "Juana Huamán (ficticia)" }) }));
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  assert.equal(r2.body.numero, `A-000002-${ANIO}`, "Correlativo sin huecos pese a los intentos rechazados.");
  const plataforma = await registrar(hojaBase({ proveedor: "AYP" }));
  assert.equal(plataforma.body.numero, `QF-000001-${ANIO}`, "La plataforma lleva su propio correlativo con el prefijo QF.");

  // Hoja por enlace privado: datos del proveedor congelados al registrar.
  const vista = await verHoja(r1.body.token);
  assert.equal(vista.status, 200);
  assert.equal(vista.body.numero, r1.body.numero);
  assert.deepEqual(vista.body.proveedor, { razonSocial: "Pollería Prueba S.A.C. (ficticia)", ruc: "20000000001", domicilio: "Calle Prueba 100", nombreComercial: "Pollería Prueba" });
  assert.equal(vista.body.pedidoReferencia, "AYP-ABC123");
  assert.equal(vista.body.consumidor.documentoNumero, "40000001");
  assert.equal((await verHoja(r2.body.token)).body.consumidor.documentoNumero, "CE001234");
  assert.equal((await verHoja("x".repeat(43))).status, 404);
  assert.equal((await verHoja("../../etc")).status, 404);

  // Copia al consumidor: queda en la bandeja simulada, sin envío real.
  const { rows: correos } = await base.pool.query("SELECT destinatario, asunto, cuerpo FROM correo_simulado WHERE referencia=$1", [r1.body.numero]);
  assert.equal(correos.length, 1, "El reintento no duplica la copia.");
  assert.equal(correos[0].destinatario, "rosa.ficticia@example.test");
  assert.match(correos[0].cuerpo, /HOJA DE RECLAMACIÓN N\.° A-000001-/);
  assert.match(correos[0].cuerpo, /RUC: 20000000001/);
  assert.match(correos[0].cuerpo, /15 días hábiles/);
  assert.match(correos[0].cuerpo, /INDECOPI/);
});

test("013 AC-05/AC-06 · bandeja del comercio por rol, alertas de plazo y respuesta única", async () => {
  const [encargado, cocina, duenoB] = await Promise.all([
    ingresar(llamarGestion, "encargado.a", "SoloLocal-001!"), ingresar(llamarGestion, "cocina.a", "SoloLocal-001!"),
    ingresar(llamarGestion, "dueno.b", "SoloLocal-001!")]);
  assert.equal((await llamarGestion("reclamaciones")).status, 401);
  assert.equal((await llamarGestion("reclamaciones", "GET", cocina)).status, 403);
  const deB = await llamarGestion("reclamaciones", "GET", duenoB);
  assert.equal(deB.status, 200);
  assert.ok(deB.body.hojas.every(h => !h.numero.startsWith("A-")), "Un comercio no ve hojas de otro.");

  // Hojas antiguas sembradas directamente: una vencida y otra por vencer.
  const insertar = (numero, correlativo, creada, vence) => base.pool.query(`INSERT INTO complaints(id,provider,merchant_id,branch_id,numero,anio,correlativo,proveedor,tipo,consumidor,
      bien_tipo,descripcion_bien,detalle,pedido,created_at,vence_el,conservar_hasta,tracking_hash,attempt,request_hash)
    VALUES($1,'A','A','A1',$2,$3,$4,'{"razonSocial":"x"}','reclamo',$5::jsonb,'producto','Combo','Detalle de prueba antiguo.','Devolución.',$6::date,$7,($6::date + interval '2 years')::date,$8,$9,'x')`,
  [randomUUID(), numero, ANIO, correlativo, JSON.stringify(consumidor({ email: "antigua@example.test" })), creada, vence, randomUUID(), randomUUID()]);
  const festivos = new Set((await base.pool.query("SELECT to_char(dia,'YYYY-MM-DD') AS d FROM feriados")).rows.map(f => f.d));
  const hoy = diaLima();
  const atras = (n) => { const d = new Date(hoy + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  await insertar(`A-900001-${ANIO}`, 900001, atras(40), atras(10));
  await insertar(`A-900002-${ANIO}`, 900002, atras(18), sumarDiasHabiles(hoy, 2, festivos));

  const lista = await llamarGestion("reclamaciones", "GET", encargado);
  assert.equal(lista.status, 200);
  const porNumero = Object.fromEntries(lista.body.hojas.map(h => [h.numero, h]));
  assert.equal(porNumero[`A-900001-${ANIO}`].estado, "vencida");
  assert.ok(porNumero[`A-900001-${ANIO}`].diasHabilesRestantes < 0);
  assert.equal(porNumero[`A-900002-${ANIO}`].estado, "por vencer");
  assert.equal(porNumero[`A-900002-${ANIO}`].diasHabilesRestantes, 2);
  assert.equal(porNumero[`A-000001-${ANIO}`].estado, "pendiente");
  assert.equal(lista.body.alertas, 2);
  assert.equal(lista.body.hojas[0].numero, `A-900001-${ANIO}`, "Primero lo que vence antes.");

  const numero = `A-000001-${ANIO}`;
  assert.equal((await llamarGestion(`reclamaciones/${numero}/respuesta`, "POST", cocina, { respuesta: "Respuesta suficiente." })).status, 403);
  assert.equal((await llamarGestion(`reclamaciones/${numero}/respuesta`, "POST", duenoB, { respuesta: "Respuesta suficiente." })).status, 404);
  assert.equal((await llamarGestion(`reclamaciones/${numero}/respuesta`, "POST", encargado, { respuesta: "corta" })).status, 400);
  const ok = await llamarGestion(`reclamaciones/${numero}/respuesta`, "POST", encargado, { respuesta: "Le devolveremos S/ 8.00 por las papas faltantes." });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const otra = await llamarGestion(`reclamaciones/${numero}/respuesta`, "POST", encargado, { respuesta: "Una segunda respuesta distinta." });
  assert.equal(otra.status, 409);
  const despues = (await llamarGestion("reclamaciones", "GET", encargado)).body.hojas.find(h => h.numero === numero);
  assert.equal(despues.estado, "respondida");
  assert.match(despues.respuesta, /S\/ 8\.00/);
  const { rows: copias } = await base.pool.query("SELECT asunto FROM correo_simulado WHERE referencia=$1 ORDER BY id", [numero]);
  assert.deepEqual(copias.map(c => c.asunto.split(" ")[0]), ["Copia", "Respuesta"]);
  const { rows: [registro] } = await base.pool.query("SELECT respondido_por FROM complaints WHERE numero=$1", [numero]);
  assert.equal(registro.respondido_por, "encargado.a");
});

test("013 AC-07 · la hoja es inalterable y se conserva dos años; depuración solo de lo vencido", async () => {
  const numero = `A-000001-${ANIO}`;
  await assert.rejects(base.pool.query("UPDATE complaints SET respuesta='cambio posterior' WHERE numero=$1", [numero]), /ya fue respondida/);
  await assert.rejects(base.pool.query(`UPDATE complaints SET detalle='alterado' WHERE numero='A-000002-${ANIO}'`), /no se pueden modificar/);
  await assert.rejects(base.pool.query(`DELETE FROM complaints WHERE numero='A-000002-${ANIO}'`), /debe conservarse hasta/);
  const { rows: [plazo] } = await base.pool.query(`SELECT (conservar_hasta - created_at::date) AS dias FROM complaints WHERE numero='A-000002-${ANIO}'`);
  assert.ok(plazo.dias >= 730, "Conservación de al menos dos años.");

  // Una hoja de hace tres años ya cumplió su conservación.
  await base.pool.query(`INSERT INTO complaints(id,provider,merchant_id,branch_id,numero,anio,correlativo,proveedor,tipo,consumidor,
      bien_tipo,descripcion_bien,detalle,pedido,created_at,vence_el,conservar_hasta,tracking_hash,attempt,request_hash)
    VALUES($1,'A','A','A1','A-000001-2023',2023,1,'{}','queja','{"email":"vieja@example.test"}','servicio','Atención','Detalle antiguo.','Disculpas.',
      now() - interval '3 years',(now() - interval '3 years')::date + 21,(now() - interval '1 year')::date,$2,$3,'x')`, [randomUUID(), randomUUID(), randomUUID()]);
  const total = async () => (await base.pool.query("SELECT count(*)::int AS n FROM complaints")).rows[0].n;
  const antes = await total();
  const db = await base.pool.connect();
  try {
    const simulado = await depurar(db, true);
    assert.deepEqual(simulado.eliminadas, ["A-000001-2023"]);
    assert.equal(await total(), antes, "La simulación no borra.");
    const real = await depurar(db);
    assert.deepEqual(real.eliminadas, ["A-000001-2023"]);
    assert.equal(real.conservadas, antes - 1);
  } finally { db.release(); }
});

test("013 AC-08 · AYP atiende sus hojas desde la administración y revisa la bandeja simulada", async () => {
  assert.equal((await llamarAdmin("reclamaciones")).status, 401);
  const dueno = await ingresar(llamarGestion, "dueno.a", "SoloLocal-001!");
  assert.equal((await llamarAdmin("reclamaciones", "GET", dueno)).status, 401);
  const cookie = await ingresar(llamarAdmin, "admin.ayp", "AdminLocal-003!");
  const lista = await llamarAdmin("reclamaciones", "GET", cookie);
  assert.equal(lista.status, 200);
  assert.deepEqual(lista.body.hojas.map(h => h.numero), [`QF-000001-${ANIO}`], "Solo las hojas dirigidas a la plataforma.");
  const numero = `QF-000001-${ANIO}`;
  assert.equal((await llamarAdmin(`reclamaciones/A-000002-${ANIO}/respuesta`, "POST", cookie, { respuesta: "No corresponde a AYP responder esto." })).status, 404);
  const r = await llamarAdmin(`reclamaciones/${numero}/respuesta`, "POST", cookie, { respuesta: "Revisamos el caso con el comercio y le contactaremos." });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const correos = await llamarAdmin("correos", "GET", cookie);
  assert.equal(correos.status, 200);
  assert.ok(correos.body.correos.some(c => c.asunto === `Respuesta a tu hoja de reclamación ${numero}`));
  assert.equal((await llamarGestion("correos", "GET", dueno)).status, 404, "El personal no ve la bandeja de AYP.");
});
