import assert from "node:assert/strict";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { registerHooks } from "node:module";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { configurarRepartidoresDemo, demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { prepararProduccion } from "../../scripts/preparar-produccion.mjs";
import { rotarClaveDocumentos } from "../../scripts/rotar-clave-documentos.mjs";

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { getPool } = await import("../../src/lib/db.ts");
const { generarCodigoTotp } = await import("../../src/gestion/totp.ts");
const {
  depurarDocumentosRechazadosVencidos,
  leerDocumentoRepartidor,
  revisarDocumentosRepartidor,
  subirDocumentoRepartidor,
} = await import("../../src/piloto/repartidores-docs.ts");
const { confirmOrder, openCart, reviewCart } = await import("../../src/compra-servidor/compras.ts");
const { ofrecer } = await import("../../src/despacho/asignacion.ts");
const adminRoute = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
const legalesRoute = await import("../../src/app/api/v1/legales/route.ts");
const gestionRoute = await import("../../src/app/api/v1/gestion/[...ruta]/route.ts");
resolver.deregister();

let base;
let cookieAdmin037 = "";
const adminLogin = "admin.037";
const adminPass = "ClaveAdmin037!";

before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  process.env.QATU_CLAVE_DOCUMENTOS = "clave-documentos-prueba-037-32bytes-minimo!";
  const db = await base.pool.connect();
  try {
    await importMerchants(db, await demoMerchants(), true);
    const sal = randomBytes(16).toString("hex");
    const hash = "scrypt:" + sal + ":" + scryptSync(adminPass, sal, 64).toString("hex");
    await db.query("INSERT INTO platform_admins(id, login, password_hash) VALUES('admin-037', $1, $2)", [adminLogin, hash]);
    await db.query("INSERT INTO delivery_carriers(id, login, password_hash) VALUES('aliado-demo', 'operador.local', 'h') ON CONFLICT DO NOTHING");
  } finally {
    db.release();
  }
});

after(async () => {
  delete process.env.QATU_VERSION_LEGAL_PRUEBA;
  await getPool().end().catch(() => {});
  await base?.close();
});

function extraerCookie(res, nombre) {
  const setCookie = res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""];
  for (const c of setCookie) {
    const m = c.match(new RegExp(`${nombre}=([^;]+)`));
    if (m) return `${nombre}=${m[1]}`;
  }
  return "";
}

test("037 A1 · Admin sin 2FA confirmado recibe 403 CONFIGURA_2FA, 2 pasos, anti-replay, 20x recuperación concurrente y límite 5 fallos", async () => {
  const reqLogin = new NextRequest("http://localhost/api/v1/admin/sesion", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: adminLogin, password: adminPass }),
  });
  const resLogin = await adminRoute.POST(reqLogin, { params: Promise.resolve({ ruta: ["sesion"] }) });
  assert.equal(resLogin.status, 200);
  cookieAdmin037 = extraerCookie(resLogin, "ayp_admin");
  assert.ok(cookieAdmin037);

  // Sin confirmar 2FA -> 403 CONFIGURA_2FA en endpoints de operación
  const resResumen = await adminRoute.GET(
    new NextRequest("http://localhost/api/v1/admin/resumen", { method: "GET", headers: { cookie: cookieAdmin037 } }),
    { params: Promise.resolve({ ruta: ["resumen"] }) },
  );
  assert.equal(resResumen.status, 403);
  assert.equal((await resResumen.json()).code, "CONFIGURA_2FA");

  // Paso 1: generar secreto (aún pendiente)
  const resGen = await adminRoute.POST(
    new NextRequest("http://localhost/api/v1/admin/seguridad/2fa", {
      method: "POST",
      headers: { cookie: cookieAdmin037, "content-type": "application/json" },
      body: JSON.stringify({}),
    }),
    { params: Promise.resolve({ ruta: ["seguridad", "2fa"] }) },
  );
  assert.equal(resGen.status, 200);
  const gen = await resGen.json();
  assert.ok(gen.secreto);

  // Todavía bloqueado antes de confirmar
  const resResumenAntes = await adminRoute.GET(
    new NextRequest("http://localhost/api/v1/admin/resumen", { method: "GET", headers: { cookie: cookieAdmin037 } }),
    { params: Promise.resolve({ ruta: ["resumen"] }) },
  );
  assert.equal(resResumenAntes.status, 403);

  // Paso 2: confirmar con TOTP real -> devuelve los 10 códigos de recuperación
  const codigo = generarCodigoTotp(gen.secreto);
  const resConf = await adminRoute.POST(
    new NextRequest("http://localhost/api/v1/admin/seguridad/2fa/confirmar", {
      method: "POST",
      headers: { cookie: cookieAdmin037, "content-type": "application/json" },
      body: JSON.stringify({ codigo }),
    }),
    { params: Promise.resolve({ ruta: ["seguridad", "2fa", "confirmar"] }) },
  );
  assert.equal(resConf.status, 200);
  const conf = await resConf.json();
  assert.equal(conf.codigosRecuperacion.length, 10);

  // Ahora ya pasa
  const resResumenOk = await adminRoute.GET(
    new NextRequest("http://localhost/api/v1/admin/resumen", { method: "GET", headers: { cookie: cookieAdmin037 } }),
    { params: Promise.resolve({ ruta: ["resumen"] }) },
  );
  assert.equal(resResumenOk.status, 200);

  // Anti-replay: el mismo código TOTP en un nuevo ingreso es rechazado
  const resReplay = await adminRoute.POST(
    new NextRequest("http://localhost/api/v1/admin/sesion", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login: adminLogin, password: adminPass, totp: codigo }),
    }),
    { params: Promise.resolve({ ruta: ["sesion"] }) },
  );
  assert.equal(resReplay.status, 401);

  // Carrera de 20 usos simultáneos de un mismo código de recuperación: solo 1 entra
  const recCode = conf.codigosRecuperacion[0];
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  try {
    const carrera = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        adminRoute.POST(
          new NextRequest("http://localhost/api/v1/admin/sesion", {
            method: "POST",
            headers: { "content-type": "application/json", "x-forwarded-for": `10.66.0.${i + 1}` },
            body: JSON.stringify({ login: adminLogin, password: adminPass, totp: recCode }),
          }),
          { params: Promise.resolve({ ruta: ["sesion"] }) },
        ),
      ),
    );
    const exitos = carrera.filter(r => r.status === 200).length;
    assert.equal(exitos, 1, "Exactamente 1 uso concurrente del código de recuperación debe funcionar");

    await base.pool.query("DELETE FROM rate_limits WHERE key LIKE '%admin-login%'");

    // 5 fallos de Admin bloquean con 429 aunque cambie de IP
    for (let i = 0; i < 5; i += 1) {
      const r = await adminRoute.POST(
        new NextRequest("http://localhost/api/v1/admin/sesion", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.77.0.${i + 1}` },
          body: JSON.stringify({ login: adminLogin, password: "mal" }),
        }),
        { params: Promise.resolve({ ruta: ["sesion"] }) },
      );
      assert.equal(r.status, 401);
    }
    const rBloqueado = await adminRoute.POST(
      new NextRequest("http://localhost/api/v1/admin/sesion", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.77.0.99" },
        body: JSON.stringify({ login: adminLogin, password: adminPass, totp: conf.codigosRecuperacion[1] }),
      }),
      { params: Promise.resolve({ ruta: ["sesion"] }) },
    );
    assert.equal(rBloqueado.status, 429);
  } finally {
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
  }
});

test("037 A2 + A3 · documentos incompletos (409), lectura auditada, depuración y rotación de clave", async () => {
  await base.pool.query(
    `INSERT INTO delivery_riders(id, carrier_id, login, password_hash, name, phone, vehicle, plate, doc_type, doc_number)
     VALUES('R-037', 'aliado-demo', 'rep.037', 'hash', 'Rep 037', '999000037', 'moto', 'AYP-037', 'DNI', '70000037')`,
  );
  const { rows: [rInit] } = await base.pool.query("SELECT docs_status, training_completed FROM delivery_riders WHERE id='R-037'");
  assert.equal(rInit.docs_status, "pendiente");
  assert.equal(rInit.training_completed, false);

  const { default: sharp } = await import("sharp");
  const png1x1 = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 100, b: 50 } } })
    .png()
    .toBuffer();
  const subDni = await subirDocumentoRepartidor(base.pool, "R-037", "dni", png1x1);
  await assert.rejects(
    () => revisarDocumentosRepartidor(base.pool, "R-037", "aprobado", undefined, adminLogin),
    { code: "DOCUMENTOS_INCOMPLETOS" },
  );

  for (const tipo of ["foto", "licencia", "soat", "tarjeta_propiedad"]) {
    await subirDocumentoRepartidor(base.pool, "R-037", tipo, png1x1);
  }
  await revisarDocumentosRepartidor(base.pool, "R-037", "aprobado", undefined, adminLogin);

  // Leer documento audita en admin_audit
  const leido = await leerDocumentoRepartidor(base.pool, subDni.id, adminLogin);
  assert.ok(leido.buffer.length > 0);
  const { rows: [aud] } = await base.pool.query(
    "SELECT accion FROM admin_audit WHERE entidad_id=$1 AND accion='leer_documento_repartidor' ORDER BY creado_en DESC LIMIT 1",
    [subDni.id],
  );
  assert.ok(aud);

  // Rotar clave de documentos y verificar lectura con la nueva clave
  const claveNueva = "nueva-clave-rotada-037-32-caracteres-minimo!";
  const rot = await rotarClaveDocumentos(base.pool, process.env.QATU_CLAVE_DOCUMENTOS, claveNueva);
  assert.ok(rot.documentosRotados >= 5);
  process.env.QATU_CLAVE_DOCUMENTOS = claveNueva;
  const leidoTrasRotar = await leerDocumentoRepartidor(base.pool, subDni.id, adminLogin);
  assert.deepEqual(leidoTrasRotar.buffer, leido.buffer);

  // Depuración de documentos vencidos
  await base.pool.query("UPDATE driver_documents SET delete_after = now() - interval '1 hour' WHERE rider_id='R-037'");
  const dep = await depurarDocumentosRechazadosVencidos(base.pool);
  assert.ok(dep >= 5);
});

test("037 A4 · legales ligados a sesión (401/403), subida de versión exige aceptar en compra, comercio y reparto", async () => {
  // GET sin sesión no expone estado de terceros
  const resGetAnon = await legalesRoute.GET(new NextRequest("http://localhost/api/v1/legales"));
  assert.equal(resGetAnon.status, 200);
  const getAnon = await resGetAnon.json();
  assert.equal(getAnon.estado, null);

  // POST sin sesión -> 401
  const resPostAnon = await legalesRoute.POST(
    new NextRequest("http://localhost/api/v1/legales", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ docSlug: "terminos-compradores", actorRef: "999888777" }),
    }),
  );
  assert.equal(resPostAnon.status, 401);

  process.env.QATU_VERSION_LEGAL_PRUEBA = "v2.0-2026-12";
  try {
    const { rows: [br] } = await base.pool.query("SELECT direct_entry_token AS token FROM branches WHERE id='A1'");
    const cart = await openCart(base.pool, { branchId: "A1", entryToken: br.token });
    const rev = await reviewCart(base.pool, { cartToken: cart.cartToken, items: [{ productId: "A-P01", quantity: 1 }] });
    await assert.rejects(
      () => confirmOrder(base.pool, { cartToken: cart.cartToken, revision: rev.revision, intento: randomUUID(), nombre: "Ana", contacto: "987654321" }),
      { code: "ACEPTAR_TERMINOS" },
    );
    const okPedido = await confirmOrder(base.pool, {
      cartToken: cart.cartToken,
      revision: rev.revision,
      intento: randomUUID(),
      nombre: "Ana",
      contacto: "987654321",
      aceptaTerminos: true,
    });
    assert.ok(okPedido.reference);

    // Comercio con versión anterior bloqueado al publicar producto -> 409 ACEPTAR_TERMINOS
    const loginGest = await gestionRoute.POST(
      new NextRequest("http://localhost/api/v1/gestion/sesion", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ login: "dueno.a", password: "SoloLocal-001!" }),
      }),
      { params: Promise.resolve({ ruta: ["sesion"] }) },
    );
    const cookieGest = extraerCookie(loginGest, "ayp_gestion");
    const resProd = await gestionRoute.POST(
      new NextRequest("http://localhost/api/v1/gestion/productos", {
        method: "POST",
        headers: { cookie: cookieGest, "content-type": "application/json" },
        body: JSON.stringify({ nombre: "Plato Legal", precioCentimos: 1500, disponible: true, intento: randomUUID() }),
      }),
      { params: Promise.resolve({ ruta: ["productos"] }) },
    );
    assert.equal(resProd.status, 409);
    assert.equal((await resProd.json()).code, "ACEPTAR_TERMINOS");

    // Repartidor con versión vieja no recibe oferta
    const ofRes = await ofrecer(base.pool, { tipo: "pedido", id: randomUUID() });
    assert.equal(ofRes.ofrecidoA, undefined);
  } finally {
    delete process.env.QATU_VERSION_LEGAL_PRUEBA;
  }
});

test("037 A6 · preparar-produccion rechaza demo, semilla, admins previos, códigos pendientes y flags de prueba", async () => {
  const dbLimpia = await baseTemporal();
  try {
    await assert.rejects(() => prepararProduccion(dbLimpia.pool, { QATU_PRUEBAS_URL: "http://127.0.0.1:3099" }), /QATU_PRUEBAS_URL/);
    await assert.rejects(() => prepararProduccion(dbLimpia.pool, { QATU_RELOJ_PRUEBA: "2026-12-16T10:00:00Z" }), /QATU_RELOJ_PRUEBA/);

    await dbLimpia.pool.query("INSERT INTO buyer_codes(phone, code_hash, expires_at) VALUES('999111222', 'hash', now() + interval '5 minutes')");
    await assert.rejects(() => prepararProduccion(dbLimpia.pool, {}), /buyer_codes/);
    await dbLimpia.pool.query("DELETE FROM buyer_codes");

    await dbLimpia.pool.query("INSERT INTO platform_admins(id, login, password_hash) VALUES('adm1', 'otro.admin', 'h')");
    await assert.rejects(() => prepararProduccion(dbLimpia.pool, {}), /platform_admins/);
    await dbLimpia.pool.query("DELETE FROM platform_admins");

    await dbLimpia.pool.query("INSERT INTO delivery_carriers(id, login, password_hash) VALUES('aliado-demo', 'operador.local', 'h')");
    await configurarRepartidoresDemo(dbLimpia.pool);
    await assert.rejects(() => prepararProduccion(dbLimpia.pool, {}), /REPARTIDORES_DEMO/);
    await dbLimpia.pool.query("DELETE FROM delivery_riders; DELETE FROM delivery_carriers");

    const ok = await prepararProduccion(dbLimpia.pool, {});
    assert.equal(ok.ok, true);
  } finally {
    await dbLimpia.close();
  }
});
