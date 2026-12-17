import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server.js";
import { baseTemporal } from "./base-temporal.mjs";
import { demoMerchants, importMerchants } from "../../scripts/db.mjs";

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { getPool } = await import("../../src/lib/db.ts");
const { excedeLimite } = await import("../../src/lib/limite.ts");
const { obtenerOCrearDispositivo } = await import("../../src/lib/dispositivo.ts");
const cuenta = await import("../../src/app/api/v1/cuenta/[...ruta]/route.ts");
resolver.deregister();

let base;
before(async () => {
  base = await baseTemporal();
  process.env.DATABASE_URL = base.databaseUrl;
  const db = await base.pool.connect();
  try { await importMerchants(db, await demoMerchants(), false); } finally { db.release(); }
});
after(async () => {
  await getPool().end().catch(() => {});
  await base?.close();
});

test("036 A1 · con 0 proxies y sin cabeceras, dos qf_dev distintos no se bloquean entre sí", async () => {
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  const prevSin = process.env.QATU_SIN_LIMITE;
  process.env.QATU_PROXIES_CONFIABLES = "0";
  delete process.env.QATU_SIN_LIMITE;
  try {
    const devA = obtenerOCrearDispositivo(new NextRequest("http://127.0.0.1/")).valorCookie;
    const devB = obtenerOCrearDispositivo(new NextRequest("http://127.0.0.1/")).valorCookie;
    const reqA = new NextRequest("http://127.0.0.1/", { headers: { cookie: `qf_dev=${devA}` } });
    const reqB = new NextRequest("http://127.0.0.1/", { headers: { cookie: `qf_dev=${devB}` } });

    for (let i = 0; i < 3; i += 1) assert.equal(await excedeLimite(reqA, "a1-dev-test", 3, 60_000), false);
    assert.equal(await excedeLimite(reqA, "a1-dev-test", 3, 60_000), true, "Dispositivo A debe llegar al tope");
    assert.equal(await excedeLimite(reqB, "a1-dev-test", 3, 60_000), false, "Dispositivo B no debe quedar bloqueado por A");

    // Sin IP ni dispositivo usa balde global 50x (1 -> 50)
    const reqAnon = new NextRequest("http://127.0.0.1/");
    for (let i = 0; i < 10; i += 1) assert.equal(await excedeLimite(reqAnon, "a1-global-test", 1, 60_000), false);
  } finally {
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
    if (prevSin !== undefined) process.env.QATU_SIN_LIMITE = prevSin;
  }
});

test("036 A1 · mismo celular recibe 429 al 4.º código aunque cambie la IP", async () => {
  const prevProxies = process.env.QATU_PROXIES_CONFIABLES;
  const prevSin = process.env.QATU_SIN_LIMITE;
  process.env.QATU_PROXIES_CONFIABLES = "1";
  delete process.env.QATU_SIN_LIMITE;
  try {
    const estados = [];
    for (let i = 1; i <= 4; i += 1) {
      const req = new NextRequest("http://localhost/api/v1/cuenta/codigo", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `10.36.1.${i}` },
        body: JSON.stringify({ telefono: "966360001" }),
      });
      const r = await cuenta.POST(req, { params: Promise.resolve({ ruta: ["codigo"] }) });
      estados.push(r.status);
    }
    assert.deepEqual(estados, [200, 200, 200, 429]);
  } finally {
    if (prevProxies === undefined) delete process.env.QATU_PROXIES_CONFIABLES;
    else process.env.QATU_PROXIES_CONFIABLES = prevProxies;
    if (prevSin !== undefined) process.env.QATU_SIN_LIMITE = prevSin;
  }
});

test("036 A1 · comprobar-publicacion bloquea QATU_PROXIES_CONFIABLES=0 en producción", () => {
  const dir = mkdtempSync(join(tmpdir(), "ayp-036-a1-"));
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
      "QATU_RUC=20000000001",
      "QATU_RAZON_SOCIAL=AYP Ficticia S.A.C.",
      "QATU_DOMICILIO=Jr. Ficticio 123, Huamanga",
      "QATU_PROXIES_CONFIABLES=0",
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
    assert.match(salida, /QATU_PROXIES_CONFIABLES: en producción debe haber al menos 1 proxy/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
