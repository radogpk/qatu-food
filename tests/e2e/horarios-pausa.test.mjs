import assert from "node:assert/strict";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}

test("009 · pausar solo delivery manteniendo recojo y pausar sede completa sin interrumpir pedidos confirmados", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const erroresConsola = [];
  const fallosPagina = [];

  async function abrir(ruta, dominio) {
    const p = await navegador.newPage({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    p.on("console", msg => {
      if (msg.type() === "error") erroresConsola.push(`${p.url()}: ${msg.text()}`);
    });
    p.on("pageerror", err => fallosPagina.push(`${p.url()}: ${err.message}`));
    const destino = new URL(ruta, base);
    if (dominio) destino.hostname = dominio;
    await p.goto(destino.href);
    return p;
  }

  async function ingresar(usuario) {
    const p = await abrir("/gestion");
    await p.getByLabel("Usuario", { exact: true }).fill(usuario);
    await p.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await p.getByRole("button", { name: "Ingresar", exact: true }).click();
    await p.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    return p;
  }

  try {
    // 1) Encargado pausa solo delivery con motivo visible.
    const encargado = await ingresar("encargado.a");
    await encargado.getByRole("button", { name: "Atención", exact: true }).click();
    await encargado.getByRole("heading", { name: "Horarios y pausa de la sede" }).waitFor();
    await encargado.getByLabel("Pausar solo delivery (mantener recojo)").check();
    await encargado.getByLabel("Motivo visible para clientes (opcional)").fill("Sin motorizados por lluvia");
    await encargado.getByRole("button", { name: "Guardar atención", exact: true }).click();
    await encargado.getByText("Atención de la sede actualizada.", { exact: true }).waitFor();

    // 2) Comprador en web directa ve aviso, delivery deshabilitado y completa pedido en recojo.
    const comprador = await abrir("/tienda/polleria?sede=A1", "polleria.test");
    await comprador.getByTestId("estado-atencion").getByText(/Sin motorizados por lluvia/).waitFor();
    await comprador.getByTestId("agregar-A-P01").click();
    assert.equal(await comprador.getByRole("radio", { name: "Delivery a domicilio" }).isDisabled(), true);
    await comprador.getByTestId("revisar-carrito").click();
    await comprador.getByLabel("Nombre", { exact: true }).fill("Lucía Quispe");
    await comprador.getByLabel("Contacto", { exact: true }).fill("966555111");
    await comprador.getByTestId("confirmar-pedido").click();
    const referencia = await comprador.getByTestId("referencia-pedido").innerText();

    // 3) Encargado pausa todos los pedidos nuevos; vitrina muestra sede pausada y bloquea nuevas compras.
    await encargado.getByLabel("Pausar todos los pedidos nuevos").check();
    await encargado.getByLabel("Motivo visible para clientes (opcional)").fill("Cocina saturada por 15 min");
    await encargado.getByRole("button", { name: "Guardar atención", exact: true }).click();
    await encargado.getByText("Atención de la sede actualizada.", { exact: true }).waitFor();

    const vitrina = await abrir("/vitrina/polleria?sede=A1", "vitrina.test");
    await vitrina.getByTestId("estado-atencion").getByText("Pedidos pausados: Cocina saturada por 15 min", { exact: true }).waitFor();
    assert.equal(await vitrina.getByTestId("agregar-A-P01").isDisabled(), true);
    assert.equal(await vitrina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);

    // 4) El pedido ya confirmado sigue avanzando en el panel pese a la pausa activa.
    await encargado.getByRole("button", { name: "Pedidos", exact: true }).click();
    const tarjeta = encargado.getByRole("article").filter({ has: encargado.getByRole("heading", { name: referencia, exact: true }) });
    await tarjeta.getByRole("button", { name: "Aceptar pedido", exact: true }).click();
    await encargado.getByText("Pedido actualizado.", { exact: true }).waitFor();

    // 5) Restaurar atención normal.
    await encargado.getByRole("button", { name: "Atención", exact: true }).click();
    await encargado.getByLabel("Pausar todos los pedidos nuevos").uncheck();
    await encargado.getByLabel("Pausar solo delivery (mantener recojo)").uncheck();
    await encargado.getByLabel("Motivo visible para clientes (opcional)").fill("");
    await encargado.getByRole("button", { name: "Guardar atención", exact: true }).click();
    await encargado.getByText("Atención de la sede actualizada.", { exact: true }).waitFor();

    assert.deepEqual(erroresConsola.filter(e => !e.includes("Failed to load resource")), []);
    assert.deepEqual(fallosPagina, []);
  } finally {
    await navegador.close();
  }
});
