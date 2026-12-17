import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-022");
mkdirSync(evidencia, { recursive: true });

test("022 · el administrador emite la mensualidad y registra un pago; el dueño ve su saldo", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    const adm = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await adm.goto(new URL("/admin", base).href);
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar", exact: true }).click();
    await adm.getByRole("navigation", { name: "Administración" }).getByRole("button", { name: "Comercios", exact: true }).click();
    const tarjeta = adm.getByRole("article", { name: "Pollería Prueba" });
    await tarjeta.getByRole("button", { name: "Activar acompañamiento (S/ 100 al mes)" }).click();
    await adm.getByRole("status").filter({ hasText: "Acompañamiento activado." }).waitFor();
    await tarjeta.getByRole("button", { name: "Retirar acompañamiento" }).waitFor();

    const nav = adm.getByRole("navigation").filter({ has: adm.getByRole("button", { name: "Mensualidades" }) });
    await nav.getByRole("button", { name: "Mensualidades" }).click();
    const emitir = adm.getByRole("form", { name: "Emitir estado de cuenta" });
    await emitir.getByLabel("Comercio").selectOption({ label: "Pollería Prueba" });
    const periodo = await emitir.getByLabel("Mes").inputValue();
    const mesTexto = (t => t.charAt(0).toUpperCase() + t.slice(1))(new Date(periodo + "-15T12:00:00Z").toLocaleDateString("es-PE", { month: "long", year: "numeric", timeZone: "UTC" }));
    await emitir.getByRole("button", { name: "Emitir estado" }).click();
    const estado = adm.getByRole("article", { name: `Pollería Prueba · ${mesTexto}` });
    await estado.getByText("Pendiente", { exact: true }).waitFor();
    assert.match(await estado.innerText(), /Total del mes\s*S\/\s?199\.00/);

    const pago = adm.getByRole("form", { name: `Registrar pago de Pollería Prueba ${mesTexto}` });
    await pago.getByLabel("Importe (S/)").fill("100");
    await pago.getByLabel("Medio").selectOption("yape");
    await pago.getByLabel("Referencia").fill("OP-0001");
    await pago.getByRole("button", { name: "Registrar pago" }).click();
    await estado.getByText("Pago parcial", { exact: true }).waitFor();
    await adm.screenshot({ path: join(evidencia, "022-admin-mensualidades.png"), fullPage: true });

    const panel = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await panel.goto(new URL("/gestion", base).href);
    await panel.getByLabel("Usuario", { exact: true }).fill("dueno.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Plan" }).click();
    await panel.getByRole("heading", { name: "Plan y mensualidad" }).waitFor();
    const mes = panel.getByRole("article", { name: mesTexto });
    await mes.getByText("Pago parcial", { exact: true }).waitFor();
    assert.match(await mes.innerText(), /Saldo\s*S\/\s?99\.00/);
    await panel.screenshot({ path: join(evidencia, "022-gestion-plan.png"), fullPage: true });
    assert.deepEqual(errores, []);
  } finally { await navegador.close(); }
});
