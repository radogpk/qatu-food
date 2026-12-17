import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-020");
mkdirSync(evidencia, { recursive: true });

test("020 · el dueño crea un cupón y el comprador lo usa en la revisión", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    return p;
  };
  try {
    // El dueño crea el cupón desde «Cupones».
    const panel = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 1100, height: 900 }, locale: "es-PE" })).newPage());
    await panel.goto(new URL("/gestion", base).href);
    await panel.getByLabel("Usuario", { exact: true }).fill("dueno.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Cupones" }).click();
    const alta = panel.getByRole("form", { name: "Nuevo cupón" });
    await alta.getByLabel("Código").fill("PRUEBA20");
    await alta.getByLabel("Porcentaje (1 a 50)").fill("20");
    await alta.getByLabel("Hasta").fill("2099-12-31");
    await alta.getByRole("button", { name: "Crear cupón" }).click();
    await panel.getByRole("status").filter({ hasText: "Cupón PRUEBA20 creado." }).waitFor();
    await panel.getByRole("table", { name: "Cupones del comercio" }).getByRole("rowheader", { name: "PRUEBA20" }).waitFor();
    await panel.screenshot({ path: join(evidencia, "020-gestion-cupones.png"), fullPage: true });

    // El comprador lo usa en la web del comercio.
    const p = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" })).newPage());
    await p.goto(new URL("/tienda/polleria", base).href);
    await p.getByTestId("agregar-A-P01").click();
    await p.getByLabel(/Cupón de descuento/).fill("prueba20");
    await p.getByTestId("revisar-carrito").click();
    await p.getByTestId("descuento-cupon").filter({ hasText: "PRUEBA20" }).waitFor();
    const descuento = await p.getByTestId("descuento-cupon").innerText();
    assert.match(descuento, /S\/\s?8\.00/, "20 % de S/ 40.00.");
    await p.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await p.getByLabel("Contacto", { exact: true }).fill("966000999");
    await p.getByTestId("confirmar-pedido").click();
    await p.getByTestId("referencia-pedido").waitFor();
    await p.getByTestId("descuento-pedido").filter({ hasText: "8.00" }).waitFor();
    await p.screenshot({ path: join(evidencia, "020-compra-con-cupon.png"), fullPage: true });

    // El panel refleja el uso.
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Pedidos" }).click();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: "Cupones" }).click();
    await panel.getByRole("row", { name: /PRUEBA20/ }).getByRole("cell", { name: "1", exact: true }).waitFor();
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
