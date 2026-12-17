import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import sharp from "sharp";

const activo = process.env.QATU_ENSAYO_DOCKER === "1";
const soloLectura = process.env.QATU_HUMO_SOLO_LECTURA === "1";
const baseUrl = process.env.QATU_ENSAYO_URL || "https://localhost";
const adminLogin = process.env.QATU_ADMIN_LOGIN || "admin.piloto";
const adminPass = process.env.QATU_ADMIN_PASSWORD || "ClavePiloto#2026!";
const adminSecreto = process.env.QATU_ADMIN_TOTP_SECRETO || "";

function generarTotp(secretoBase32) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secretoBase32.replace(/[^A-Z2-7]/gi, "").toUpperCase()) {
    const idx = alfabeto.indexOf(ch);
    if (idx >= 0) bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const key = Buffer.from(bytes);
  const paso = Math.floor(Date.now() / 30_000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac("sha1", key).update(msg).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[off] & 0x7f) << 24) | ((hmac[off + 1] & 0xff) << 16) | ((hmac[off + 2] & 0xff) << 8) | (hmac[off + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

function extraerCookie(res, nombre) {
  const lista = res.headers.getSetCookie?.() ?? [];
  for (const c of lista) {
    if (c.startsWith(nombre + "=")) return c;
  }
  return "";
}

test("038 B · humo completo Docker + Caddy HTTPS (cabeceras, cookies, XFF, puertos, flujo completo)", { skip: !activo }, async () => {
  // 1. Salud, portada, /prueba-error 404, /api/v1/metricas 401 y cabeceras de seguridad
  const resSalud = await fetch(`${baseUrl}/api/v1/salud`);
  assert.equal(resSalud.status, 200);
  assert.equal((await resSalud.json()).ok, true);

  const resPortada = await fetch(`${baseUrl}/`);
  assert.equal(resPortada.status, 200);
  assert.ok(resPortada.headers.get("strict-transport-security"));
  assert.ok(resPortada.headers.get("content-security-policy"));
  assert.equal(resPortada.headers.get("x-content-type-options"), "nosniff");

  const resError = await fetch(`${baseUrl}/prueba-error`);
  assert.equal(resError.status, 404);

  const resMetricas = await fetch(`${baseUrl}/api/v1/metricas`);
  assert.equal(resMetricas.status, 401);

  // 2. Puertos directos app1:3001 / app2:3002 cerrados desde el equipo
  for (const puerto of [3001, 3002]) {
    await assert.rejects(() => fetch(`http://127.0.0.1:${puerto}/api/v1/salud`, { signal: AbortSignal.timeout(1500) }));
  }

  if (soloLectura) return;

  // 3. Login Admin con 2FA TOTP real + verificar cookies Secure y HttpOnly
  assert.ok(adminSecreto, "Se requiere QATU_ADMIN_TOTP_SECRETO para el humo 038");
  const resAdminLogin = await fetch(`${baseUrl}/api/v1/admin/sesion`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: adminLogin, password: adminPass, totp: generarTotp(adminSecreto) }),
  });
  assert.equal(resAdminLogin.status, 200, "Admin login con 2FA debe responder 200");
  const setAdminCookie = extraerCookie(resAdminCookie(resAdminLogin), "ayp_admin") || extraerCookie(resAdminLogin, "ayp_admin");
  assert.ok(setAdminCookie.includes("HttpOnly"), "Cookie Admin debe ser HttpOnly");
  assert.ok(setAdminCookie.includes("Secure"), "Cookie Admin sobre HTTPS debe ser Secure");
  const cookieAdmin = setAdminCookie.split(";")[0];

  // 4. Alta guiada de comercio (5 pasos + previsualización CSV + confirmación)
  const resPrevCsv = await fetch(`${baseUrl}/api/v1/piloto/alta-comercio`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      previsualizarCsv: "nombre,precio,categoria,disponible\nPollo a la brasa 1/4,18.00,Fondos,si\nGaseosa 500ml,4.50,Bebidas,si",
    }),
  });
  assert.equal(resPrevCsv.status, 200);
  const prevCsv = await resPrevCsv.json();
  assert.equal(prevCsv.validas.length, 2);

  const resAltaComercio = await fetch(`${baseUrl}/api/v1/piloto/alta-comercio`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      confirmar: true,
      razonSocial: "POLLERIA HUMO 038 S.A.C.",
      rucODni: "20600000038",
      celularCobro: "987654038",
      nombreComercial: "Pollería Humo 038",
      categoria: "Pollería",
      nombreSede: "Sede Centro",
      direccion: "Jr. Asamblea 150, Huamanga",
      horario: "09:00-22:00",
      mediosPago: ["efectivo", "yape"],
      platos: prevCsv.validas,
      aceptoTerminos: true,
    }),
  });
  assert.ok([200, 201].includes(resAltaComercio.status), `alta-comercio status=${resAltaComercio.status}`);

  // Crear comercio operativo vía Admin para probar compra y reparto de principio a fin
  const resComercio = await fetch(`${baseUrl}/api/v1/admin/comercios`, {
    method: "POST",
    headers: { cookie: cookieAdmin, "content-type": "application/json" },
    body: JSON.stringify({
      nombre: "Sazón Humo 038",
      slug: "sazon-humo-038",
      categoria: "Pollería",
      plan: "Básico",
      diseno: "polleria-v1",
      dominio: "sazon-humo-038.test",
      razonSocial: "SAZON HUMO 038 E.I.R.L.",
      ruc: "20600000138",
      sede: { nombre: "Centro", direccion: "Jr. 28 de Julio 120", ciudad: "huamanga", lat: -13.1631, lng: -74.2236 },
      dueno: { nombre: "Dueño Humo", login: "dueno.humo038" },
    }),
  });
  assert.ok([200, 201].includes(resComercio.status), `admin/comercios status=${resComercio.status}`);
  const comData = await resComercio.json();
  const branchId = comData.sede.id;
  const duenoPassTemp = comData.acceso.claveTemporal;

  // Dueño cambia clave temporal, acepta términos comercio y crea plato
  const resGestLogin = await fetch(`${baseUrl}/api/v1/gestion/sesion`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: "dueno.humo038", password: duenoPassTemp }),
  });
  assert.equal(resGestLogin.status, 200);
  const setGestCookie = extraerCookie(resGestLogin, "ayp_gestion");
  assert.ok(setGestCookie.includes("HttpOnly") && setGestCookie.includes("Secure"));
  const cookieGest = setGestCookie.split(";")[0];

  assert.equal((await fetch(`${baseUrl}/api/v1/gestion/clave`, {
    method: "POST",
    headers: { cookie: cookieGest, "content-type": "application/json" },
    body: JSON.stringify({ claveActual: duenoPassTemp, claveNueva: "ClaveComercio038!" }),
  })).status, 200);

  assert.equal((await fetch(`${baseUrl}/api/v1/legales`, {
    method: "POST",
    headers: { cookie: cookieGest, "content-type": "application/json" },
    body: JSON.stringify({ docSlug: "terminos-comercios" }),
  })).status, 200);

  const resProd = await fetch(`${baseUrl}/api/v1/gestion/productos`, {
    method: "POST",
    headers: { cookie: cookieGest, "content-type": "application/json" },
    body: JSON.stringify({ nombre: "Cuarto Humo", precioCentimos: 2000, disponible: true, intento: randomUUID() }),
  });
  assert.equal(resProd.status, 200);
  const prod = await resProd.json();

  // Publicar comercio
  assert.equal((await fetch(`${baseUrl}/api/v1/admin/comercios/${comData.comercio.id}`, {
    method: "PATCH",
    headers: { cookie: cookieAdmin, "content-type": "application/json" },
    body: JSON.stringify({ publicado: true }),
  })).status, 200);

  // 4b. Alta de repartidor, juego completo de 5 documentos, aprobación + capacitación desde Admin, y aceptación de términos
  const resAltaRep = await fetch(`${baseUrl}/api/v1/admin/repartidores`, {
    method: "POST",
    headers: { cookie: cookieAdmin, "content-type": "application/json" },
    body: JSON.stringify({
      operador: "aliado-ensayo",
      nombre: "Repartidor Humo 038",
      usuario: "rep.humo038",
      celular: "987654138",
      vehiculo: "moto",
      placa: "HUM-038",
      tipoDocumento: "DNI",
      documento: "70000138",
      zona: "Centro",
    }),
  });
  assert.equal(resAltaRep.status, 201);
  const repData = await resAltaRep.json();

  const resRepLogin1 = await fetch(`${baseUrl}/api/v1/operador/sesion`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ login: "rep.humo038", password: repData.claveTemporal }),
  });
  assert.equal(resRepLogin1.status, 200);
  const cookieRep = extraerCookie(resRepLogin1, "ayp_aliado").split(";")[0];

  assert.equal((await fetch(`${baseUrl}/api/v1/operador/clave`, {
    method: "POST",
    headers: { cookie: cookieRep, "content-type": "application/json" },
    body: JSON.stringify({ actual: repData.claveTemporal, nueva: "RepartoHumo038!" }),
  })).status, 200);

  const imgDoc = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 120, g: 120, b: 120 } } }).png().toBuffer();
  for (const tipo of ["dni", "foto", "licencia", "soat", "tarjeta_propiedad"]) {
    const fdDoc = new FormData();
    fdDoc.append("tipo", tipo);
    fdDoc.append("archivo", new Blob([imgDoc], { type: "image/png" }), `${tipo}.png`);
    const rDoc = await fetch(`${baseUrl}/api/v1/operador/documentos`, {
      method: "POST",
      headers: { cookie: cookieRep },
      body: fdDoc,
    });
    assert.ok([200, 201].includes(rDoc.status), `subir doc ${tipo} status=${rDoc.status}`);
  }

  assert.equal((await fetch(`${baseUrl}/api/v1/admin/piloto/repartidores/${repData.id}/revisar`, {
    method: "POST",
    headers: { cookie: cookieAdmin, "content-type": "application/json" },
    body: JSON.stringify({ decision: "aprobado" }),
  })).status, 200);

  assert.equal((await fetch(`${baseUrl}/api/v1/admin/piloto/repartidores/${repData.id}/capacitacion`, {
    method: "POST",
    headers: { cookie: cookieAdmin, "content-type": "application/json" },
    body: JSON.stringify({ efectivo: true, seguridad: true, trato: true }),
  })).status, 200);

  assert.equal((await fetch(`${baseUrl}/api/v1/legales`, {
    method: "POST",
    headers: { cookie: cookieRep, "content-type": "application/json" },
    body: JSON.stringify({ docSlug: "terminos-repartidores" }),
  })).status, 200);

  assert.equal((await fetch(`${baseUrl}/api/v1/operador/turno`, {
    method: "POST",
    headers: { cookie: cookieRep, "content-type": "application/json" },
    body: JSON.stringify({ disponible: true, lat: -13.1631, lng: -74.2236 }),
  })).status, 200);

  // 5. X-Forwarded-For falsificado NO evita el límite (11.º fallo en /gestion/sesion -> 429)
  let ultimoStatus = 0;
  for (let i = 0; i < 31; i += 1) {
    const r = await fetch(`${baseUrl}/api/v1/gestion/sesion`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${i + 1}` },
      body: JSON.stringify({ login: `xff.falso.${i}`, password: "mal" }),
    });
    ultimoStatus = r.status;
    if (r.status === 429) break;
  }
  assert.equal(ultimoStatus, 429, "X-Forwarded-For falsificado no debe evadir el rate limit por IP real");

  // 6. Compra en efectivo, cancelación y soporte
  const resEnt = await fetch(`${baseUrl}/api/v1/comercios/sazon-humo-038/entrada?sede=${branchId}`);
  assert.equal(resEnt.status, 200);
  const { entryToken } = await resEnt.json();

  const comprar = async () => {
    const resCart = await fetch(`${baseUrl}/api/v1/carritos`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ branchId, entryToken }),
    });
    assert.ok([200, 201].includes(resCart.status), `carritos status=${resCart.status}`);
    const { cartToken } = await resCart.json();
    const resRev = await fetch(`${baseUrl}/api/v1/carritos/revisar`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cartToken, items: [{ productId: prod.id, quantity: 1 }], medioPago: "efectivo" }),
    });
    assert.equal(resRev.status, 200);
    const { revision } = await resRev.json();
    const resPed = await fetch(`${baseUrl}/api/v1/pedidos`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        cartToken,
        revision,
        intento: randomUUID(),
        nombre: "Comprador Humo",
        contacto: "987654038",
        aceptaTerminos: true,
      }),
    });
    assert.ok([200, 201].includes(resPed.status), `pedidos status=${resPed.status}`);
    return resPed.json();
  };

  // Pedido 1: cancelación gratuita antes de aceptar
  const p1 = await comprar();
  const resCan = await fetch(`${baseUrl}/api/v1/seguimiento/${p1.trackingToken}/cancelar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ motivo: "Cambio de planes" }),
  });
  assert.equal(resCan.status, 200);

  // Pedido 2: entregado y reporte de soporte
  const p2 = await comprar();
  for (const est of ["confirmado", "en preparación", "listo", "recogido"]) {
    assert.equal((await fetch(`${baseUrl}/api/v1/gestion/pedidos/${p2.reference}/estado`, {
      method: "POST",
      headers: { cookie: cookieGest, "content-type": "application/json" },
      body: JSON.stringify({ estado: est, ...(est === "recogido" ? { cobroConfirmado: true } : {}) }),
    })).status, 200);
  }
  const imgPng = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 100, g: 150, b: 200 } } }).png().toBuffer();
  const resSop = await fetch(`${baseUrl}/api/v1/seguimiento/${p2.trackingToken}/soporte`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      motivo: "falta_producto",
      descripcion: "Faltó la crema",
      fotos: [`data:image/png;base64,${imgPng.toString("base64")}`],
    }),
  });
  assert.ok([200, 201].includes(resSop.status), `soporte status=${resSop.status}`);
});

function resAdminCookie(r) { return r; }
