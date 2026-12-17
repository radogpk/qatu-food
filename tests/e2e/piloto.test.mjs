import assert from "node:assert/strict";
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

async function auditarAxe(page, nombre) {
  await page.addScriptTag({ path: motorAxe });
  const violaciones = await page.evaluate(async () => {
    const r = await window.axe.run(document);
    return r.violations.map(v => `${v.id}: ${v.help} (${v.nodes.map(n => n.target.join(" ")).join(", ")})`);
  });
  assert.deepEqual(violaciones, [], `axe en ${nombre}: ${violaciones.join("; ")}`);
}

test("036 · error 035, alta comercio 5 pasos + CSV, repartidor, fuera de zona, legales y admin Piloto/2FA + axe + capturas", { timeout: 150_000 }, async () => {
  const navegador = await abrirNavegador();
  const externas = [];
  const errores = [];
  const vigilar = page => {
    page.on("request", req => {
      const u = req.url();
      if (u.startsWith("data:") || u.startsWith("blob:")) return;
      const host = new URL(u).hostname;
      if (!["127.0.0.1", "localhost"].includes(host)) externas.push(`${page.url()} -> ${u}`);
    });
    page.on("console", m => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource") && !(page.url().includes("/prueba-error") && m.text().includes("#441"))) {
        errores.push(`${page.url()}: ${m.text()}`);
      }
    });
    page.on("pageerror", e => {
      if (!e.message.includes("035-error.png")) errores.push(`${page.url()}: ${e.message}`);
    });
  };

  try {
    const ctx = await navegador.newContext({ viewport: { width: 412, height: 915 }, locale: "es-PE" });
    const page = await ctx.newPage();
    vigilar(page);

    // 1. A3 · Captura 035-error.png en ruta controlada /prueba-error
    await page.goto(new URL("/prueba-error", base).toString(), { waitUntil: "networkidle" });
    await page.waitForSelector('text=Ocurrió un inconveniente');
    await auditarAxe(page, "error-412");
    await page.screenshot({ path: join(modosDir, "035-error.png"), fullPage: true });

    // 2. Alta guiada de comercio (5 pasos + importador CSV 40 filas con 3 errores)
    await page.goto(new URL("/alta-comercio", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input >> nth=0', "Bodega Piloto S.A.C.");
    await page.fill('input >> nth=1', "20999888777");
    await page.fill('input >> nth=2', "966111222");
    await page.fill('input >> nth=3', "191-12345678-0-99");
    await auditarAxe(page, "alta-comercio-412");
    await page.screenshot({ path: join(modosDir, "036-alta-comercio.png"), fullPage: true });
    await page.click('button:has-text("Continuar al paso 2")');

    await page.fill('input >> nth=0', "Sazón Ayacuchana");
    await page.fill('input >> nth=3', "Jr. Asamblea 220");
    await page.click('button:has-text("Continuar al paso 3")');

    const filas = ["nombre,precio_soles,categoria,descripcion,foto"];
    for (let i = 1; i <= 37; i += 1) filas.push(`Plato ${i},${(10 + i * 0.5).toFixed(2)},Fondos,Desc ${i},p${i}.webp`);
    filas.push(",15.00,Fondos,Sin nombre,", "Plato malo,-5,Fondos,Negativo,", "Plato cero,0,Fondos,Cero,");
    await page.fill("textarea", filas.join("\n"));
    await page.click('button:has-text("Previsualizar carta")');
    await page.waitForSelector('text=Filas con error:');
    await auditarAxe(page, "importar-carta-412");
    await page.screenshot({ path: join(modosDir, "036-importar-carta.png"), fullPage: true });

    await page.click('button:has-text("Continuar al paso 4")');
    await page.click('button:has-text("Continuar al paso 5")');
    await page.check('input[type="checkbox"]');
    await page.click('button:has-text("Confirmar alta guiada")');
    await page.waitForSelector('text=Registro enviado como borrador');

    // 3. Alta repartidor + axe + captura
    await page.goto(new URL("/alta-repartidor", base).toString(), { waitUntil: "networkidle" });
    await auditarAxe(page, "alta-repartidor-412");
    await page.screenshot({ path: join(modosDir, "036-alta-repartidor.png"), fullPage: true });

    // 4. Fuera de zona + lista de espera + axe + captura
    await page.goto(new URL("/zona-piloto", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input >> nth=0', "966444555");
    await page.fill('input >> nth=1', "Carmen Alto Sector 3");
    await auditarAxe(page, "fuera-de-zona-412");
    await page.click('button:has-text("Anotarme en la lista de espera")');
    await page.waitForSelector('text=¡Anotado en la lista de espera!');
    await page.screenshot({ path: join(modosDir, "036-fuera-de-zona.png"), fullPage: true });

    // 5. Páginas legales + axe + captura
    await page.goto(new URL("/legales", base).toString(), { waitUntil: "networkidle" });
    await auditarAxe(page, "legales-412");
    await page.screenshot({ path: join(modosDir, "036-legales.png"), fullPage: true });

    // 6. Admin Piloto (documentos + lista de espera + 2FA TOTP) + axe 412/360 + capturas
    await page.goto(new URL("/admin", base).toString(), { waitUntil: "networkidle" });
    await page.fill('input[name="login"]', "admin.ayp");
    await page.fill('input[name="password"]', "AdminLocal-003!");
    await page.click('button:has-text("Ingresar")');
    await page.waitForSelector('button:has-text("Piloto")');
    await page.click('button:has-text("Piloto")');
    await page.waitForSelector('text=Piloto en Huamanga y seguridad');
    await auditarAxe(page, "admin-piloto-412");
    await page.screenshot({ path: join(modosDir, "036-admin-documentos.png"), fullPage: true });

    await page.click('button:has-text("Activar 2FA TOTP")');
    await page.waitForSelector('text=Códigos de recuperación');
    await page.screenshot({ path: join(modosDir, "036-admin-2fa.png"), fullPage: true });

    // Revisar 360px en /alta-comercio y /legales
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(new URL("/alta-comercio", base).toString(), { waitUntil: "networkidle" });
    await auditarAxe(page, "alta-comercio-360");
    await page.goto(new URL("/legales", base).toString(), { waitUntil: "networkidle" });
    await auditarAxe(page, "legales-360");

    assert.deepEqual(externas, [], `Peticiones externas detectadas: ${externas.join(", ")}`);
    assert.deepEqual(errores, [], `Errores de consola: ${errores.join(", ")}`);
  } finally {
    await navegador.close();
  }
});
