import assert from "node:assert/strict";
import { after, test } from "node:test";
import { NextRequest, NextResponse } from "next/server.js";

const { clienteIp, excedeLimite } = await import("../../src/lib/limite.ts");
const { obtenerOCrearDispositivo, ponerCookieDispositivo, verificarCookieDispositivo } = await import("../../src/lib/dispositivo.ts");
const { getPool } = await import("../../src/lib/db.ts");

after(async () => {
  await getPool().end().catch(() => {});
});

test("035 A4 · QATU_PROXIES_CONFIABLES=0 ignora X-Forwarded-For y llega igual a 429", async () => {
  const prevSin = process.env.QATU_SIN_LIMITE;
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  delete process.env.QATU_SIN_LIMITE;
  process.env.QATU_PROXIES_CONFIABLES = "0";
  const clave = `test-a4-${Date.now()}`;

  try {
    let bloqueadas = 0;
    for (let i = 0; i < 100; i += 1) {
      const req = new NextRequest("http://127.0.0.1:3000/api/v1/buscar", {
        headers: { "x-forwarded-for": `198.51.100.${i + 1}`, "x-real-ip": `203.0.113.${i + 1}`, "x-qf-device": "dispositivo_a4_prueba_01" },
      });
      if (await excedeLimite(req, clave, 10, 60_000)) bloqueadas += 1;
    }
    assert.equal(bloqueadas, 90, "Con proxies=0, 100 peticiones con distinta X-Forwarded-For deben compartir límite y bloquear 90");

    process.env.QATU_PROXIES_CONFIABLES = "1";
    const reqProxy = new NextRequest("http://127.0.0.1:3000/api/v1/buscar", {
      headers: { "x-forwarded-for": "10.0.0.1, 198.51.100.77" },
    });
    assert.equal(clienteIp(reqProxy), "198.51.100.77");
  } finally {
    if (prevSin !== undefined) process.env.QATU_SIN_LIMITE = prevSin;
    if (prevProxies !== undefined) process.env.QATU_PROXIES_CONFIABLES = prevProxies;
    else delete process.env.QATU_PROXIES_CONFIABLES;
  }
});

test("035 A5 · Cookie qf_dev firmada con HMAC, HttpOnly y rechaza manipulación", () => {
  const req1 = new NextRequest("http://127.0.0.1:3000/api/v1/carritos/revisar");
  const d1 = obtenerOCrearDispositivo(req1);
  assert.equal(d1.esNuevo, true);
  assert.equal(verificarCookieDispositivo(d1.valorCookie), d1.id);

  const res = NextResponse.json({ ok: true });
  ponerCookieDispositivo(res, req1, d1.valorCookie);
  const setCookie = res.headers.get("set-cookie") ?? "";
  assert.ok(setCookie.includes("qf_dev="));
  assert.ok(setCookie.toLowerCase().includes("httponly"));

  // Cookie manipulada es rechazada y genera una nueva
  const reqBad = new NextRequest("http://127.0.0.1:3000/api/v1/pedidos", {
    headers: { cookie: `qf_dev=${d1.id}.firma-falsa` },
  });
  const d2 = obtenerOCrearDispositivo(reqBad);
  assert.equal(d2.esNuevo, true);
  assert.notEqual(d2.id, d1.id);
});
