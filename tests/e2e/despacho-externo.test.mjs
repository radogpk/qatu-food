import assert from "node:assert/strict";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}

test("010 · solicitar motorizado para venta externa WhatsApp, entregar en aliado y verificar seguimiento", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const erroresConsola = [];
  const fallosPagina = [];

  async function abrir(ruta) {
    const p = await navegador.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    p.on("console", msg => {
      if (msg.type() === "error") erroresConsola.push(`${p.url()}: ${msg.text()}`);
    });
    p.on("pageerror", err => fallosPagina.push(`${p.url()}: ${err.message}`));
    await p.goto(new URL(ruta, base).href);
    return p;
  }

  async function ingresar(ruta, usuario, clave) {
    const p = await abrir(ruta);
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill(clave);
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    return p;
  }

  const tarjeta = (p, ref) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: ref, exact: true }) });

  try {
    const encargado = await ingresar("/gestion", "encargado.a", "SoloLocal-001!");
    await encargado.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await encargado.getByRole("button", { name: "Despacho externo (WhatsApp)", exact: true }).click();
    const form = encargado.getByRole("form", { name: "Despacho externo" });
    await form.getByLabel("Cliente").fill("Carlos Mendoza");
    await form.getByLabel("Contacto").fill("966777888");
    await form.getByLabel("Detalle del pedido").fill("1 Pollo a la brasa + chicha (WhatsApp)");
    await form.getByLabel("Monto de productos (S/)").fill("42.00");
    await form.getByLabel("Dirección de entrega").fill("Av. Arenales 450");
    await form.getByLabel("Medio de pago").selectOption("yape");
    await form.getByRole("button", { name: "Solicitar envío", exact: true }).click();

    const aviso = encargado.getByRole("status").filter({ hasText: "Envío externo creado:" });
    await aviso.waitFor();
    const textoAviso = await aviso.innerText();
    const refMatch = /QF-[A-F0-9]+/.exec(textoAviso);
    const segMatch = /\/seguimiento\/[^\s]+/.exec(textoAviso);
    assert.ok(refMatch && segMatch);
    const referencia = refMatch[0];
    assert.equal(await encargado.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    const seguimiento = await abrir(segMatch[0]);
    await seguimiento.getByTestId("referencia-pedido").filter({ hasText: referencia }).waitFor();
    await seguimiento.getByText("1 × 1 Pollo a la brasa + chicha (WhatsApp)", { exact: true }).waitFor();
    await seguimiento.getByTestId("medio-pago").filter({ hasText: "Yape" }).waitFor();

    const aliado = await ingresar("/aliado", "operador.local", "AliadoLocal-002!");
    await tarjeta(aliado, referencia).getByText(/Medio de pago · Yape/).waitFor();
    await tarjeta(aliado, referencia).getByRole("button", { name: "Aceptar viaje", exact: true }).click();
    await tarjeta(aliado, referencia).getByText("Av. Arenales 450").waitFor();

    assert.deepEqual(erroresConsola.filter(e => !e.includes("Failed to load resource")), []);
    assert.deepEqual(fallosPagina, []);
  } finally {
    await navegador.close();
  }
});
