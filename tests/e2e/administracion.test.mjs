import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-012");
mkdirSync(evidencia, { recursive: true });

test("012 · alta de comercio desde /admin, primer ingreso del dueño, publicación y auditoría", { timeout: 180_000 }, async () => {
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
  try {
    const adm = await abrir("/admin", 1100);
    await adm.getByRole("heading", { name: "Administración de la plataforma" }).waitFor();
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar", exact: true }).click();
    // 028 · La administración abre en el resumen del día.
    await adm.getByRole("heading", { name: "Resumen de hoy", exact: true }).waitFor();
    await adm.getByRole("navigation", { name: "Administración" }).getByRole("button", { name: "Comercios", exact: true }).click();
    await adm.getByRole("heading", { name: "Comercios", exact: true }).waitFor();
    await adm.getByRole("heading", { name: "Pollería Prueba", exact: true }).waitFor();

    await adm.getByRole("button", { name: "Nuevo comercio", exact: true }).click();
    const alta = adm.getByRole("form", { name: "Alta de comercio" });
    await alta.getByLabel("Nombre comercial").fill("Caldos E2E");
    await alta.getByLabel("Identificador web").fill("caldos-e2e");
    await alta.getByLabel("Categoría").fill("Caldos");
    await alta.getByLabel("Plan").selectOption("Profesional");
    await alta.getByLabel("Dirección de la sede").fill("Jr. Ensayo 45");
    await alta.getByLabel("Usuario del dueño").fill("dueno.caldos");
    await alta.getByLabel("Razón social").fill("Caldos E2E S.A.C. (ficticia)");
    await alta.getByLabel("RUC").fill("20999999992");
    await alta.getByRole("button", { name: "Crear comercio", exact: true }).click();
    const clave = await adm.getByTestId("clave-temporal").innerText();
    assert.match(clave, /^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/);
    await adm.screenshot({ path: join(evidencia, "012-alta-comercio.png") });
    await adm.getByRole("button", { name: "Ya la entregué", exact: true }).click();
    const tarjeta = adm.getByRole("article", { name: "Caldos E2E" });
    await tarjeta.getByText("Borrador", { exact: true }).waitFor();

    // Publicar sin carta muestra lo que falta.
    await tarjeta.getByRole("button", { name: "Publicar", exact: true }).click();
    await adm.getByRole("alert").filter({ hasText: "plato disponible" }).waitFor();

    // Primer ingreso del dueño: cambio de clave obligatorio y carta.
    const dueno = await abrir("/gestion");
    await dueno.getByLabel("Usuario", { exact: true }).fill("dueno.caldos");
    await dueno.getByLabel("Contraseña", { exact: true }).fill(clave);
    await dueno.getByRole("button", { name: "Ingresar", exact: true }).click();
    const cambio = dueno.getByRole("form", { name: "Cambio de clave" });
    await cambio.getByLabel("Clave temporal").fill(clave);
    await cambio.getByLabel("Nueva clave", { exact: true }).fill("CaldosLocal-2026!");
    await cambio.getByLabel("Repite la nueva clave").fill("CaldosLocal-2026!");
    await cambio.getByRole("button", { name: "Guardar clave", exact: true }).click();
    await dueno.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    const plato = await dueno.request.post("/api/v1/gestion/productos", { data: {
      nombre: "Caldo de cabeza", precioCentimos: 1600, disponible: true, imagen: null, intento: randomUUID() } });
    assert.equal(plato.status(), 200);

    // Publicación y vitrina.
    await tarjeta.getByRole("button", { name: "Publicar", exact: true }).click();
    await adm.getByRole("status").filter({ hasText: "Caldos E2E publicado." }).waitFor();
    await tarjeta.getByText("Publicado", { exact: true }).waitFor();
    const tienda = await abrir("/tienda/caldos-e2e");
    await tienda.getByText("Caldo de cabeza").first().waitFor();

    // Restablecer acceso entrega una nueva clave temporal.
    await tarjeta.getByRole("button", { name: "Restablecer acceso de dueno.caldos", exact: true }).click();
    assert.notEqual(await adm.getByTestId("clave-temporal").innerText(), clave);
    await adm.getByRole("button", { name: "Ya la entregué", exact: true }).click();

    await adm.getByRole("button", { name: "Auditoría", exact: true }).click();
    const lista = adm.getByRole("list", { name: "Eventos de auditoría" });
    for (const texto of ["Alta de comercio", "Alta de sede", "Alta de personal", "Publicación", "Restablecimiento de acceso"]) {
      await lista.getByText(texto, { exact: true }).first().waitFor();
    }
    await adm.screenshot({ path: join(evidencia, "012-auditoria.png") });
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
