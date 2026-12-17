import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-014");
mkdirSync(evidencia, { recursive: true });

test("014 · billetera del comercio, constancia Yape, rechazo, reenvío con captura y confirmación", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  async function abrir(ruta, ancho = 390) {
    const contexto = await navegador.newContext({ baseURL: base.href, viewport: { width: ancho, height: 900 }, locale: "es-PE" });
    const p = await contexto.newPage();
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
    await p.goto(new URL(ruta, base).href);
    return p;
  }
  async function ingresar(usuario) {
    const p = await abrir("/gestion", 1100);
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    return p;
  }
  const tarjeta = (p, ref) => p.getByRole("article").filter({ has: p.getByRole("heading", { name: ref, exact: true }) });
  try {
    // El dueño registra la billetera de la sede.
    const dueno = await ingresar("dueno.a");
    await dueno.getByRole("button", { name: "Configuración", exact: true }).click();
    await dueno.getByLabel("Celular", { exact: true }).fill("987654321");
    await dueno.getByLabel("Titular", { exact: true }).fill("Pollería Prueba (ficticia)");
    await dueno.getByRole("button", { name: "Guardar configuración", exact: true }).click();
    await dueno.getByText("Configuración guardada.", { exact: true }).waitFor();

    // Compra de recojo con Yape: la página del pedido muestra a quién pagar.
    const comprador = await abrir("/vitrina/polleria");
    await comprador.getByTestId("agregar-A-P02").click();
    await comprador.getByRole("radio", { name: "Yape" }).check();
    await comprador.getByTestId("revisar-carrito").click();
    await comprador.getByLabel("Nombre", { exact: true }).fill("Cliente Yape (ficticio)");
    await comprador.getByLabel("Contacto", { exact: true }).fill("900333444");
    await comprador.getByTestId("confirmar-pedido").click();
    const ref = await comprador.getByTestId("referencia-pedido").innerText();
    const pago = comprador.getByRole("region", { name: "Pago con Yape" });
    await pago.getByText("987 654 321").waitFor();
    await pago.getByText("Pollería Prueba (ficticia)").waitFor();
    await pago.getByRole("button", { name: "Enviar constancia" }).click();
    await pago.getByRole("alert").filter({ hasText: "código de operación o adjunta" }).waitFor();
    await pago.getByLabel("Código de operación").fill("31415926");
    await pago.getByRole("button", { name: "Enviar constancia" }).click();
    await pago.getByRole("heading", { name: "Pago enviado · en revisión" }).waitFor();
    await comprador.screenshot({ path: join(evidencia, "014-comprador-en-revision.png"), fullPage: true });

    // El encargado no encuentra la operación y la rechaza con motivo.
    const encargado = await ingresar("encargado.a");
    const t = tarjeta(encargado, ref);
    await t.getByText("Yape · Constancia por revisar").waitFor();
    await t.getByText("31415926").waitFor();
    await t.getByRole("button", { name: "Rechazar constancia" }).click();
    await t.getByLabel("Motivo para el comprador").fill("No encuentro esa operación en mi Yape.");
    await t.getByRole("button", { name: "Confirmar rechazo", exact: true }).click();
    await encargado.getByRole("status").filter({ hasText: "Constancia rechazada" }).waitFor();

    // El comprador ve el motivo y reenvía con una captura.
    await comprador.getByRole("button", { name: "Actualizar estado" }).click();
    await pago.getByText("No encuentro esa operación en mi Yape.").waitFor();
    const captura = await sharp({ create: { width: 360, height: 640, channels: 3, background: "#742284" } }).png().toBuffer();
    await pago.getByLabel(/Captura del pago/).setInputFiles({ name: "yape.png", mimeType: "image/png", buffer: captura });
    await pago.getByRole("button", { name: "Enviar constancia" }).click();
    await pago.getByRole("heading", { name: "Pago enviado · en revisión" }).waitFor();

    // El encargado abre la captura y confirma.
    await encargado.getByRole("button", { name: "Actualizar" }).first().click();
    await t.getByText("Yape · Constancia por revisar").waitFor();
    const enlace = t.getByRole("link", { name: "Ver captura" });
    const respuesta = await encargado.request.get(await enlace.getAttribute("href"));
    assert.equal(respuesta.headers()["content-type"], "image/webp");
    await encargado.screenshot({ path: join(evidencia, "014-gestion-constancia.png"), fullPage: true });
    await t.getByRole("button", { name: "Confirmar pago", exact: true }).click();
    await t.getByText("Yape · Pago confirmado").waitFor();

    await comprador.getByRole("button", { name: "Actualizar estado" }).click();
    await comprador.getByRole("region", { name: "Pago con Yape" }).getByRole("heading", { name: "Pago con Yape confirmado" }).waitFor();
    await comprador.getByText("Pago confirmado", { exact: true }).waitFor();
    await comprador.screenshot({ path: join(evidencia, "014-comprador-confirmado.png"), fullPage: true });

    // En Cierre aparece como confirmado.
    await dueno.getByRole("button", { name: "Cierre", exact: true }).click();
    await dueno.getByRole("heading", { name: "Yape y Plin" }).waitFor();
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
