import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import pg from "pg";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-023");
mkdirSync(evidencia, { recursive: true });

test("023 · el administrador abre Huanta y el comprador pide allí desde el móvil", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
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
    await adm.getByRole("button", { name: "Ciudades", exact: true }).click();
    const nueva = adm.getByRole("form", { name: "Nueva ciudad" });
    await nueva.getByLabel("Identificador").fill("huanta");
    await nueva.getByLabel("Nombre").fill("Huanta");
    await nueva.getByRole("button", { name: "Crear ciudad" }).click();
    await adm.getByRole("status").filter({ hasText: "Ciudad Huanta creada en preparación." }).waitFor();
    const lista = adm.getByRole("list", { name: "Ciudades de la plataforma" });
    await lista.getByText(/Huanta · Ayacucho · huanta · En preparación/).waitFor();

    // Con Huanta en preparación la vitrina no ofrece selector.
    const cli = vigilar(await (await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 844 }, locale: "es-PE" })).newPage());
    await cli.goto(new URL("/", base).href);
    await cli.getByTestId("comercio-pizzeria").waitFor();
    assert.equal(await cli.getByRole("form", { name: "Elegir ciudad" }).count(), 0);

    // La sede de la pizzería pasa a Huanta (no hay traslado de sedes en la interfaz: es dato de ensayo).
    await db.query("UPDATE branches SET city='huanta' WHERE id='B1'");
    await lista.getByRole("button", { name: "Activar Huanta" }).click();
    await adm.getByRole("status").filter({ hasText: "Huanta activa." }).waitFor();
    await adm.screenshot({ path: join(evidencia, "023-admin-ciudades.png"), fullPage: true });

    await cli.goto(new URL("/", base).href);
    const elegir = cli.getByRole("form", { name: "Elegir ciudad" });
    await elegir.getByLabel("Ciudad").selectOption("huanta");
    await elegir.getByRole("button", { name: "Cambiar" }).click();
    await cli.waitForURL(/ciudad=huanta/);
    await cli.getByText("Huanta, Ayacucho").first().waitFor();
    assert.equal(await cli.getByTestId("comercio-polleria").count(), 0);
    await cli.screenshot({ path: join(evidencia, "023-vitrina-huanta-390.png"), fullPage: true });
    await cli.getByTestId("comercio-pizzeria").click();
    await cli.getByRole("heading", { name: "Pizzería Prueba", exact: true }).waitFor();
    await cli.getByTestId("agregar-B-P01").click();
    await cli.getByTestId("revisar-carrito").click();
    await cli.getByLabel("Nombre", { exact: true }).fill("Compra en Huanta");
    await cli.getByLabel("Contacto", { exact: true }).fill("900000000");
    await cli.getByRole("button", { name: "Confirmar pedido", exact: true }).click();
    await cli.waitForURL(/\/seguimiento\//);
    assert.equal(await cli.getByTestId("estado-pedido").innerText(), "Recibido");
    await cli.screenshot({ path: join(evidencia, "023-seguimiento-huanta-390.png"), fullPage: true });

    // Huamanga sigue mostrando solo sus comercios.
    await cli.goto(new URL("/?ciudad=huamanga", base).href);
    await cli.getByTestId("comercio-polleria").waitFor();
    assert.equal(await cli.getByTestId("comercio-pizzeria").count(), 0);
    assert.deepEqual(errores, []);
  } finally {
    // Devuelve la base compartida al estado de partida para los demás archivos.
    await db.query("UPDATE branches SET city='huamanga' WHERE id='B1'").catch(() => {});
    await db.query("UPDATE cities SET active=false WHERE slug='huanta'").catch(() => {});
    await db.end();
    await navegador.close();
  }
});
