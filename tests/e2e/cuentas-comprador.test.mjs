import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-015");
mkdirSync(evidencia, { recursive: true });

test("015 · ingreso con código, dirección guardada, compra con datos propuestos, historial y volver a pedir", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const contexto = await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE" });
  const p = await contexto.newPage();
  p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
  p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
  const admin = await navegador.newContext({ baseURL: base.href });
  async function codigoSimulado() {
    const r = await admin.request.post("/api/v1/admin/sesion", { data: { login: "admin.ayp", password: "AdminLocal-003!" }, headers: { origin: base.origin } });
    assert.equal(r.status(), 200);
    const { mensajes } = await (await admin.request.get("/api/v1/admin/sms")).json();
    return mensajes.find(m => m.destinatario === "966123456").cuerpo.match(/\b(\d{6})\b/)[1];
  }
  try {
    await p.goto(new URL("/", base).href);
    await p.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Mi cuenta" }).click();
    await p.getByRole("heading", { name: "Ingresa con tu celular" }).waitFor();
    await p.getByRole("textbox", { name: "Celular" }).fill("966 123 456");
    await p.getByRole("button", { name: "Recibir código" }).click();
    const codigo = await codigoSimulado();
    await p.getByRole("textbox", { name: "Código" }).fill(codigo === "000000" ? "111111" : "000000");
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("alert").filter({ hasText: "Código incorrecto" }).waitFor();
    await p.getByRole("textbox", { name: "Código" }).fill(codigo);
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("heading", { name: "Tus datos" }).waitFor();
    await p.getByText("966 123 456").waitFor();

    await p.getByLabel("Nombre para tus pedidos").fill("Rosa Quispe (ficticia)");
    await p.getByRole("button", { name: "Guardar nombre" }).click();
    await p.getByRole("status").filter({ hasText: "Nombre guardado." }).waitFor();
    const nueva = p.getByRole("form", { name: "Nueva dirección" });
    await nueva.getByLabel("Nombre corto").fill("Casa");
    await nueva.getByLabel("Dirección", { exact: true }).fill("Jr. Ficticio 123");
    await nueva.getByLabel(/Referencia/).fill("Puerta verde");
    await nueva.getByRole("button", { name: "Guardar dirección" }).click();
    await p.getByRole("list", { name: "Direcciones guardadas" }).getByText("Jr. Ficticio 123").waitFor();
    await p.screenshot({ path: join(evidencia, "015-cuenta.png"), fullPage: true });

    // Compra: se proponen nombre, celular y la dirección guardada.
    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    await p.getByRole("group", { name: "Direcciones guardadas" }).getByRole("button", { name: "Usar «Casa»" }).click();
    assert.equal(await p.getByLabel("Dirección de entrega").inputValue(), "Jr. Ficticio 123 · Puerta verde");
    await p.getByRole("radio", { name: "Recojo en el local" }).check();
    await p.getByTestId("revisar-carrito").click();
    assert.equal(await p.getByLabel("Nombre", { exact: true }).inputValue(), "Rosa Quispe (ficticia)");
    assert.equal(await p.getByLabel("Contacto", { exact: true }).inputValue(), "966123456");
    await p.getByTestId("confirmar-pedido").click();
    const ref = await p.getByTestId("referencia-pedido").innerText();

    // Historial y volver a pedir.
    await p.goto(new URL("/cuenta", base).href);
    const historial = p.getByRole("list", { name: "Historial de pedidos" });
    await historial.getByText(ref, { exact: false }).waitFor();
    await p.screenshot({ path: join(evidencia, "015-historial.png"), fullPage: true });
    await historial.getByRole("button", { name: `Volver a pedir ${ref}` }).click();
    await p.waitForURL(u => u.pathname === "/vitrina/polleria");
    await p.getByText("Tu carrito está listo para continuar.").waitFor();
    await p.locator("#carrito").getByText("Papas").waitFor();

    // Cerrar sesión: vuelve el ingreso y la compra como invitado sigue disponible.
    await p.goto(new URL("/cuenta", base).href);
    await p.getByRole("button", { name: "Cerrar sesión" }).click();
    await p.getByRole("heading", { name: "Ingresa con tu celular" }).waitFor();
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
