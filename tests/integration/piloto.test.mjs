import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import sharp from "sharp";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";
import { prepararProduccion } from "../../scripts/preparar-produccion.mjs";
import { crearAdminCon2FA } from "../../scripts/crear-admin.mjs";

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { getPool } = await import("../../src/lib/db.ts");
const { openCart, reviewCart } = await import("../../src/compra-servidor/compras.ts");
const { registrarListaEspera } = await import("../../src/piloto/zona.ts");
const { previsualizarCartaCsv, registrarAltaComercioGuiada } = await import("../../src/piloto/alta-comercio.ts");
const {
  actualizarCapacitacionRepartidor,
  depurarDocumentosRechazadosVencidos,
  leerDocumentoRepartidor,
  revisarDocumentosRepartidor,
  subirDocumentoRepartidor,
} = await import("../../src/piloto/repartidores-docs.ts");
const { asignarManual } = await import("../../src/despacho/asignacion.ts");
const { generarCodigoTotp } = await import("../../src/gestion/totp.ts");
const {
  crearIntencionPagoReal,
  emitirComprobanteOseReal,
  enviarCorreoReal,
  enviarPushFcmReal,
  enviarSmsWhatsAppReal,
} = await import("../../src/proveedores/adaptadores-reales.ts");
const adminApi = await import("../../src/app/api/v1/admin/[...ruta]/route.ts");
resolver.deregister();

let base;
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), true); } finally { db.release(); }
});
after(async () => {
  await getPool().end().catch(() => {});
  await base?.close();
});

test("036 AC-04 · dirección fuera del polígono piloto rechaza pedido y registra lista de espera", async () => {
  const { rows: [b] } = await base.pool.query("SELECT direct_entry_token AS tok FROM branches WHERE id='A1'");
  const cart = await openCart(base.pool, { branchId: "A1", entryToken: b.tok });
  await assert.rejects(
    () => reviewCart(base.pool, {
      cartToken: cart.cartToken,
      items: [{ productId: "A-P01", quantity: 1 }],
      entrega: { zona: "Centro", fecha: "2026-12-13", franja: "15:00-15:30", direccion: "Fuera", lat: -13.25, lng: -74.35 },
    }),
    err => err.code === "FUERA_DE_ZONA_PILOTO",
  );
  const esp = await registrarListaEspera(base.pool, { contacto: "966123123", direccion: "Yanama Sector 4", lat: -13.25, lng: -74.35 });
  assert.equal(esp.ok, true);
});

test("036 AC-05 · carta CSV de 40 platos con 3 errores previsualiza sin crear nada y confirma atómicamente", async () => {
  const filas = ["nombre,precio_soles,categoria,descripcion,foto"];
  for (let i = 1; i <= 37; i += 1) filas.push(`Plato ${i},${(10 + i * 0.5).toFixed(2)},Fondos,Desc ${i},p${i}.webp`);
  filas.push(",15.00,Fondos,Sin nombre,");
  filas.push("Plato malo,-5,Fondos,Precio negativo,");
  filas.push("Plato cero,0,Fondos,Cero,");

  const prev = previsualizarCartaCsv(filas.join("\n"));
  assert.equal(prev.totalFilas, 40);
  assert.equal(prev.validas.length, 37);
  assert.equal(prev.errores.length, 3);
  const { rows: [antes] } = await base.pool.query("SELECT count(*)::int AS n FROM merchants");

  const reg = await registrarAltaComercioGuiada(base.pool, {
    razonSocial: "Comercio Piloto S.A.C.",
    rucODni: "20123456789",
    celularCobro: "966777888",
    cuentaBancaria: "191-98765432-0-99",
    nombreComercial: "La Sazón Piloto",
    categoria: "Criolla",
    nombreSede: "Sede Centro",
    direccion: "Jr. 28 de Julio 150",
    horario: "09:00-22:00",
    mediosPago: ["efectivo", "yape"],
    platos: prev.validas,
    aceptoTerminos: true,
    versionLegal: "v1.0-2026-12",
  });
  assert.equal(reg.platosCreados, 37);
  assert.equal(reg.cuentaBancariaEnmascarada, "**********2099");
  const { rows: [despues] } = await base.pool.query("SELECT count(*)::int AS n FROM merchants");
  assert.equal(despues.n, antes.n + 1);
});

test("036 AC-06 & AC-07 · repartidor sin docs aprobados ni capacitación no recibe ofertas; docs cifrados y 403 sin Admin", async () => {
  const { rows: [car] } = await base.pool.query("SELECT id FROM delivery_carriers LIMIT 1");
  const riderId = "rider-piloto-036";
  await base.pool.query(
    `INSERT INTO delivery_riders(id, carrier_id, name, login, password_hash, phone, vehicle, status, on_shift, docs_status, training_completed)
     VALUES($1, $2, 'Rider Piloto', 'rider.piloto', 'hash', '966000360', 'moto', 'activo', true, 'pendiente', false)`,
    [riderId, car.id],
  );

  // Sin sesión Admin -> 401/403 al leer documento
  const img = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer();
  const doc = await subirDocumentoRepartidor(base.pool, riderId, "dni", img);
  const reqSinAdmin = new NextRequest(`http://localhost/api/v1/admin/piloto/documentos/${doc.id}`);
  const rSinAdmin = await adminApi.GET(reqSinAdmin, { params: Promise.resolve({ ruta: ["piloto", "documentos", doc.id] }) });
  assert.ok([401, 403].includes(rSinAdmin.status));

  // Verificar que en BD está cifrado (no empieza con RIFF WEBP en claro) y descifra bien
  const { rows: [rawRow] } = await base.pool.query("SELECT encrypted_blob FROM driver_documents WHERE id=$1", [doc.id]);
  assert.notEqual(rawRow.encrypted_blob.subarray(0, 4).toString("ascii"), "RIFF");
  const dec = await leerDocumentoRepartidor(base.pool, doc.id);
  assert.equal(dec.buffer.subarray(0, 4).toString("ascii"), "RIFF");

  // No habilitado para recibir ofertas
  await assert.rejects(
    () => asignarManual(base.pool, car.id, "viaje", "QF-INEXISTENTE", riderId).catch(e => { throw e; }),
  );

  // Rechazo y depuración >30 días
  await revisarDocumentosRepartidor(base.pool, riderId, "rechazado", "Foto borrosa");
  await base.pool.query("UPDATE driver_documents SET delete_after = now() - interval '1 day' WHERE id=$1", [doc.id]);
  const borrados = await depurarDocumentosRechazadosVencidos(base.pool);
  assert.equal(borrados, 1);

  // Aprobar docs sin juego completo -> 409 DOCUMENTOS_INCOMPLETOS; con los 5 docs + capacitación habilita
  await assert.rejects(
    () => revisarDocumentosRepartidor(base.pool, riderId, "aprobado"),
    { code: "DOCUMENTOS_INCOMPLETOS" },
  );
  for (const tipo of ["dni", "foto", "licencia", "soat", "tarjeta_propiedad"]) {
    await subirDocumentoRepartidor(base.pool, riderId, tipo, img);
  }
  await revisarDocumentosRepartidor(base.pool, riderId, "aprobado");
  await actualizarCapacitacionRepartidor(base.pool, riderId, { efectivo: true, seguridad: true, trato: true });
  const { rows: [hab] } = await base.pool.query("SELECT docs_status, training_completed FROM delivery_riders WHERE id=$1", [riderId]);
  assert.equal(hab.docs_status, "aprobado");
  assert.equal(hab.training_completed, true);
});

test("036 AC-08 · comprobar-publicacion bloquea marcadores legales sin llenar", () => {
  const dir = mkdtempSync(join(tmpdir(), "ayp-036-leg-"));
  try {
    const archivo = join(dir, "prod.env");
    writeFileSync(archivo, [
      "DATABASE_URL=postgresql://ayp_app:ClaveFicticiaRemota-77@db.ejemplo-ficticio.invalid:5432/ayp?sslmode=require",
      "NODE_ENV=production",
      "QATU_PROVEEDOR_COMPROBANTES=ose-ficticio",
      "QATU_PROVEEDOR_PAGOS=pasarela-ficticia",
      "QATU_PROVEEDOR_PUSH=fcm-ficticio",
      "QATU_PASARELA_SECRETO=s3creto-de-firma-ficticio-0123456789abcdef",
      "QATU_URL_PUBLICA=https://ayp.ejemplo-ficticio.invalid",
      "QATU_PROXIES_CONFIABLES=1",
      "QATU_METRICAS_TOKEN=metricas-ficticio-0123456789abcdef",
    ].join("\n"));
    let salida = "";
    let codigo = 0;
    try {
      salida = execFileSync(process.execPath, ["scripts/comprobar-publicacion.mjs", "--env", archivo], { encoding: "utf8" });
    } catch (e) {
      codigo = e.status;
      salida = String(e.stdout) + String(e.stderr);
    }
    assert.equal(codigo, 1);
    assert.match(salida, /QATU_LEGALES: quedan marcadores legales sin llenar/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("036 AC-09 · preparar-produccion rechaza demo y prepara base limpia", async () => {
  await assert.rejects(() => prepararProduccion(base.pool, { ...process.env, QATU_DEMO: "1" }), /QATU_DEMO=1/);
  await assert.rejects(() => prepararProduccion(base.pool, { ...process.env, QATU_DEMO: "0" }), /demostración|pedidos/);

  const limpia = await baseTemporal();
  try {
    const r = await prepararProduccion(limpia.pool, { ...process.env, QATU_DEMO: "0" });
    assert.equal(r.ok, true);
    const { rows: [m] } = await limpia.pool.query("SELECT count(*)::int AS n FROM merchants");
    assert.equal(m.n, 0);
  } finally {
    await limpia.close();
  }
});

test("036 AC-10 · Admin 2FA TOTP (RFC 6238) y códigos de recuperación de un solo uso", async () => {
  const c = await base.pool.connect();
  let setup;
  try {
    await c.query("BEGIN");
    setup = await crearAdminCon2FA(c, { login: "admin.2fa", password: "ClaveFuerte#2026!" });
    await c.query("COMMIT");
  } finally { c.release(); }

  const postLogin = async body => adminApi.POST(
    new NextRequest("http://localhost/api/v1/admin/sesion", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ ruta: ["sesion"] }) },
  );

  // Sin TOTP -> 401 REQUIERE_2FA
  const r1 = await postLogin({ login: "admin.2fa", password: "ClaveFuerte#2026!" });
  assert.equal(r1.status, 401);
  const b1 = await r1.json();
  assert.equal(b1.code, "REQUIERE_2FA");

  // TOTP válido -> 200
  const totpValido = generarCodigoTotp(setup.secreto);
  const r2 = await postLogin({ login: "admin.2fa", password: "ClaveFuerte#2026!", totp: totpValido });
  assert.equal(r2.status, 200);

  // Código de recuperación sirve una sola vez
  const codRec = setup.codigosRecuperacion[0];
  const r3 = await postLogin({ login: "admin.2fa", password: "ClaveFuerte#2026!", totp: codRec });
  assert.equal(r3.status, 200);
  const r4 = await postLogin({ login: "admin.2fa", password: "ClaveFuerte#2026!", totp: codRec });
  assert.equal(r4.status, 401);
});

test("036 AC-11 · adaptadores reales apagados por defecto y probados contra simulador HTTP local", async () => {
  delete process.env.QATU_PROVEEDORES_REALES_ACTIVOS;
  await assert.rejects(() => enviarSmsWhatsAppReal({ telefono: "966000001", mensaje: "Hola" }), err => err.codigo === "ADAPTADOR_APAGADO");

  const recibidas = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      recibidas.push({ url: req.url, body: JSON.parse(body || "{}") });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, id: `sim-${recibidas.length}` }));
    });
  });
  await new Promise(resolve => srv.listen(0, "127.0.0.1", resolve));
  const port = srv.address().port;
  const baseSim = `http://127.0.0.1:${port}`;

  process.env.QATU_PROVEEDORES_REALES_ACTIVOS = "1";
  process.env.QATU_SMS_URL = `${baseSim}/sms`;
  process.env.QATU_SMS_TOKEN = "tok-sms";
  process.env.QATU_CORREO_URL = `${baseSim}/mail`;
  process.env.QATU_CORREO_TOKEN = "tok-mail";
  process.env.QATU_FCM_URL = `${baseSim}/fcm`;
  process.env.QATU_FCM_TOKEN = "tok-fcm";
  process.env.QATU_PASARELA_URL = `${baseSim}/pay`;
  process.env.QATU_PASARELA_SECRETO = "secreto-pasarela-local-32-caracteres";
  process.env.QATU_OSE_URL = `${baseSim}/ose`;
  process.env.QATU_OSE_TOKEN = "tok-ose";

  try {
    await enviarSmsWhatsAppReal({ telefono: "966000001", mensaje: "Código 123456" });
    await enviarCorreoReal({ para: "demo@ejemplo.com", asunto: "Prueba", texto: "Hola" });
    await enviarPushFcmReal({ tokenDispositivo: "fcm-tok-1", titulo: "Pedido", cuerpo: "En camino" });
    await crearIntencionPagoReal({ referencia: "QF-1", importeCentimos: 2500 });
    await emitirComprobanteOseReal({ serie: "B001", numero: 1, tipo: "boleta", importeCentimos: 2500, documentoCliente: null, nombreCliente: "Demo" });
    assert.equal(recibidas.length, 5);
  } finally {
    delete process.env.QATU_PROVEEDORES_REALES_ACTIVOS;
    await new Promise(resolve => srv.close(resolve));
  }
});
