import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-024");
mkdirSync(evidencia, { recursive: true });
const mesAnterior = (() => {
  const [a, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
})();

test("024 · el dueño paga su mensualidad en la pasarela simulada y ve su comprobante simulado", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // AYP emite el estado del mes anterior (idempotente si ya existe).
    const adm = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    assert.equal((await adm.request.post("/api/v1/admin/sesion", { data: { login: "admin.ayp", password: "AdminLocal-003!" } })).status(), 200);
    const { comercios } = await (await adm.request.get("/api/v1/admin/comercios")).json();
    const polleria = comercios.find(c => c.nombre === "Pollería Prueba");
    assert.equal((await adm.request.post("/api/v1/admin/estados", { data: { comercio: polleria.id, periodo: mesAnterior } })).status(), 200);

    const panel = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await panel.goto(new URL("/gestion", base).href);
    await panel.getByLabel("Usuario", { exact: true }).fill("dueno.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Plan" }).click();
    await panel.getByRole("button", { name: /^Pagar S\/ [\d.]+ en línea$/ }).first().click();

    await panel.waitForURL(/\/pasarela-simulada\//);
    await panel.getByText("Pasarela simulada · no se cobra nada.").waitFor();
    await panel.getByRole("heading", { name: "Pago de mensualidad" }).waitFor();
    await panel.screenshot({ path: join(evidencia, "024-pasarela-simulada-390.png"), fullPage: true });
    await panel.getByRole("button", { name: "Aprobar pago simulado" }).click();

    await panel.waitForURL(/\/gestion\?vista=plan&pago=aprobada/);
    await panel.getByRole("status").filter({ hasText: "Pago aprobado en la pasarela simulada." }).waitFor();
    const mes = panel.getByRole("article").first();
    await mes.getByText("Pagado", { exact: true }).waitFor();
    assert.match(await mes.innerText(), /Factura F001-\d{8} · simulado/);
    assert.equal(await mes.getByRole("button", { name: /en línea$/ }).count(), 0);
    await panel.screenshot({ path: join(evidencia, "024-plan-pagado-390.png"), fullPage: true });

    // Una intención ya resuelta no se vuelve a pagar.
    await panel.goBack();
    await panel.getByText("Esta intención de pago ya se resolvió.").waitFor();
    assert.equal(await panel.getByRole("button", { name: "Aprobar pago simulado" }).count(), 0);

    // El administrador ve el pago por pasarela con su comprobante y la bandeja push.
    await adm.goto(new URL("/admin", base).href);
    await adm.getByRole("button", { name: "Mensualidades" }).click();
    await adm.getByText(/Pasarela simulada · SIM-[0-9A-F]{12}/).first().waitFor();
    await adm.getByRole("button", { name: "Correo simulado" }).click();
    await adm.getByRole("heading", { name: "Push simulados" }).waitFor();
    await adm.screenshot({ path: join(evidencia, "024-admin-push-390.png"), fullPage: true });
    assert.deepEqual(errores, []);
  } catch (error) {
    for (const [i, c] of navegador.contexts().entries()) for (const p of c.pages())
      await p.screenshot({ path: join(evidencia, `fallo-${i}.png`), fullPage: true }).catch(() => {});
    console.error("URL al fallar:", navegador.contexts().flatMap(c => c.pages().map(p => p.url())), errores);
    throw error;
  } finally { await navegador.close(); }
});
