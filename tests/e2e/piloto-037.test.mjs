import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const motorAxe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const modosDir = resolve(".ayp-local/modos");
mkdirSync(modosDir, { recursive: true });

function generarTotpLocal(secretoBase32) {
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
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

async function auditarAxe(page, nombre) {
  await page.addScriptTag({ path: motorAxe });
  const violaciones = await page.evaluate(async () => {
    const r = await window.axe.run(document);
    return r.violations.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(" ")).join(", ")})`);
  });
  assert.deepEqual(violaciones, [], `axe en ${nombre}: ${violaciones.join("; ")}`);
}

test("037 · 2FA en 2 pasos, códigos recuperación, aceptar términos en compra y documentos incompletos + axe 360/412 + capturas", { timeout: 150_000 }, async () => {
  const navegador = await abrirNavegador();
  const externas = [];
  const errores = [];
  try {
    const ctx = await navegador.newContext({ viewport: { width: 412, height: 915 } });
    const page = await ctx.newPage();
    page.on("request", req => {
      const u = req.url();
      if (u.startsWith("data:") || u.startsWith("blob:")) return;
      const host = new URL(u).hostname;
      if (!["127.0.0.1", "localhost"].includes(host)) externas.push(`${page.url()} -> ${u}`);
    });
    page.on("console", m => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) {
        errores.push(`${page.url()}: ${m.text()}`);
      }
    });

    // 1. Comprador: casilla legal en checkout y error 409 ACEPTAR_TERMINOS si se desmarca
    await page.goto(new URL("/r/polleria", base).toString(), { waitUntil: "networkidle" });
    await page.getByTestId("agregar-A-P02").click();
    await page.getByTestId("revisar-carrito").waitFor();
    await page.getByTestId("revisar-carrito").click();
    await page.getByTestId("acepta-terminos").waitFor();
    await page.fill('input[name="nombre"]', "Lucía Quispe");
    await page.fill('input[name="contacto"]', "987654321");
    await page.uncheck('[data-testid="acepta-terminos"]');
    await page.getByTestId("confirmar-pedido").click();
    await page.waitForSelector('text=Acepta los Términos y la Política de privacidad vigentes');
    await auditarAxe(page, "aceptar-terminos-412");
    await page.screenshot({ path: join(modosDir, "037-aceptar-terminos.png"), fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "aceptar-terminos-360");
    await page.setViewportSize({ width: 412, height: 915 });

    // 2. Crear repartidor sin documentos completos vía operador
    const ctxOp = await navegador.newContext();
    const resOpLogin = await ctxOp.request.post(new URL("/api/v1/operador/sesion", base).toString(), {
      data: { login: "operador.local", password: "AliadoLocal-002!" },
    });
    assert.equal(resOpLogin.status(), 200);
    const resRep = await ctxOp.request.post(new URL("/api/v1/operador/repartidores", base).toString(), {
      data: {
        nombre: "Pedro Incompleto 037",
        usuario: "pedro.037",
        celular: "988111037",
        vehiculo: "moto",
        placa: "INC-037",
        tipoDocumento: "DNI",
        documento: "71110037",
        zona: "Centro",
      },
    });
    assert.equal(resRep.status(), 201);
    await ctxOp.close();

    // 3. Admin Piloto: 2FA en 2 pasos (configura -> confirma -> códigos recuperación) + documentos incompletos
    await page.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input[name="login"]', "admin.ayp");
    await page.fill('input[name="password"]', "AdminLocal-003!");
    await page.click('button:has-text("Ingresar")');
    await page.waitForSelector('button:has-text("Piloto")');
    await page.click('button:has-text("Piloto")');
    await page.waitForSelector('text=Piloto en Huamanga y seguridad');

    // Aprobar repartidor sin documentos completos -> error visible
    await page.locator('button:has-text("Aprobar")').first().click();
    await page.waitForSelector('text=faltan');
    await auditarAxe(page, "documentos-incompletos-412");
    await page.screenshot({ path: join(modosDir, "037-documentos-incompletos.png"), fullPage: true });

    // 2FA Paso 1: generar secreto y mostrar paso de confirmación
    await page.click('button:has-text("Activar 2FA TOTP")');
    await page.waitForSelector('text=Secreto Base32:');
    await auditarAxe(page, "admin-configura-2fa-412");
    await page.screenshot({ path: join(modosDir, "037-admin-configura-2fa.png"), fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
    await auditarAxe(page, "admin-configura-2fa-360");
    await page.setViewportSize({ width: 412, height: 915 });

    // Leer secreto de pantalla y confirmar Paso 2 -> muestra los 10 códigos de recuperación
    const secretoTxt = await page.locator('code').first().innerText();
    const codigo = generarTotpLocal(secretoTxt);
    await page.getByLabel("Código de 6 dígitos").fill(codigo);
    await page.click('button:has-text("Confirmar 2FA")');
    await page.waitForSelector('text=Códigos de recuperación');
    await auditarAxe(page, "admin-codigos-recuperacion-412");
    await page.screenshot({ path: join(modosDir, "037-admin-codigos-recuperacion.png"), fullPage: true });

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola: ${errores.join(", ")}`);
  } finally {
    await navegador.close();
  }
});
