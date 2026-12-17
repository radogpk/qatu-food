import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";
const MARCA = JSON.parse(readFileSync(new URL("../../marca.json", import.meta.url), "utf8"));

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-013");
mkdirSync(evidencia, { recursive: true });

test("013 · hoja desde la web del comercio, copia imprimible, respuesta del encargado y textos legales", { timeout: 180_000 }, async () => {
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
    // El pie de la web del comercio lleva al libro con el comercio elegido.
    const cliente = await abrir("/tienda/polleria");
    const pie = cliente.getByRole("navigation", { name: "Información legal" });
    await pie.getByRole("link", { name: "Libro de Reclamaciones" }).click();
    await cliente.getByRole("heading", { name: "Libro de Reclamaciones", level: 1 }).waitFor();
    assert.match(cliente.url(), /comercio=polleria/);
    const hoja = cliente.getByRole("form", { name: "Hoja de reclamación" });
    assert.equal(await hoja.getByLabel("¿A quién diriges la hoja?").inputValue(), "polleria");
    await hoja.getByText("Pollería Prueba S.A.C. (ficticia)").waitFor();
    await hoja.getByText("20000000001").waitFor();

    await hoja.getByLabel("Nombre completo").fill("Rosa Quispe (ficticia)");
    await hoja.getByLabel("Número de documento").fill("40000001");
    await hoja.getByLabel("Domicilio").fill("Jr. Ficticio 123, Huamanga");
    await hoja.getByLabel("Correo electrónico").fill("rosa.ficticia@example.test");
    await hoja.getByRole("radio", { name: "Producto", exact: true }).check();
    await hoja.getByLabel("Descripción").fill("Combo familiar por delivery");
    await hoja.getByLabel(/Monto reclamado/).fill("8.00");
    await hoja.getByRole("radio", { name: /^Reclamo/ }).check();
    await hoja.getByLabel("¿Qué pasó?").fill("El pedido llegó sin las papas del combo.");
    await hoja.getByLabel("¿Qué solicitas al proveedor?").fill("Devolución de S/ 8.00.");
    await cliente.screenshot({ path: join(evidencia, "013-formulario.png"), fullPage: true });

    // Sin la declaración el navegador no envía; con ella se registra.
    await hoja.getByRole("button", { name: "Registrar hoja de reclamación" }).click();
    assert.equal(await cliente.getByRole("status").filter({ hasText: "Hoja registrada" }).count(), 0);
    await hoja.getByLabel("Declaro que los datos consignados son verdaderos.").check();
    await hoja.getByRole("button", { name: "Registrar hoja de reclamación" }).click();
    const hecho = cliente.getByRole("status").filter({ hasText: "Hoja registrada" });
    await hecho.waitFor();
    const numero = (await hecho.getByRole("heading").innerText()).match(/A-\d{6}-\d{4}/)[0];
    await cliente.screenshot({ path: join(evidencia, "013-registrada.png") });

    await cliente.getByRole("link", { name: "Ver mi hoja de reclamación" }).click();
    await cliente.getByRole("heading", { name: `Hoja de reclamación N.° ${numero}` }).waitFor();
    await cliente.getByText(/15 días hábiles improrrogables/).waitFor();
    await cliente.getByRole("button", { name: "Imprimir o guardar como PDF" }).waitFor();
    const enlaceHoja = cliente.url();
    await cliente.emulateMedia({ media: "print" });
    await cliente.screenshot({ path: join(evidencia, "013-hoja-impresion.png"), fullPage: true });
    assert.equal(await cliente.getByRole("button", { name: "Imprimir o guardar como PDF" }).isVisible(), false, "La impresión oculta los controles.");
    await cliente.emulateMedia({ media: "screen" });

    // El encargado ve la hoja y su plazo, y responde una vez.
    const panel = await abrir("/gestion", 1100);
    await panel.getByLabel("Usuario", { exact: true }).fill("encargado.a");
    await panel.getByLabel("Contraseña", { exact: true }).fill("SoloLocal-001!");
    await panel.getByRole("button", { name: "Ingresar", exact: true }).click();
    await panel.getByRole("heading", { name: "Pedidos de la sede" }).waitFor();
    await panel.getByRole("navigation", { name: "Panel del comercio" }).getByRole("button", { name: /^Reclamaciones/ }).click();
    const tarjeta = panel.getByRole("article", { name: "Hoja " + numero });
    await tarjeta.getByText(/Quedan 15 días hábiles/).waitFor();
    await tarjeta.getByRole("button", { name: "Responder" }).click();
    await tarjeta.getByLabel("Respuesta al consumidor").fill("Le devolveremos S/ 8.00 por Yape hoy mismo.");
    await tarjeta.getByRole("button", { name: "Enviar respuesta" }).click();
    await panel.getByRole("status").filter({ hasText: `Respuesta registrada en la hoja ${numero}.` }).waitFor();
    await panel.getByRole("button", { name: "Respondidas", exact: true }).click();
    await panel.getByRole("article", { name: "Hoja " + numero }).getByText(/Le devolveremos S\/ 8\.00/).waitFor();
    await panel.screenshot({ path: join(evidencia, "013-gestion.png"), fullPage: true });

    const consulta = await abrir(new URL(enlaceHoja).pathname);
    await consulta.getByText("Le devolveremos S/ 8.00 por Yape hoy mismo.").waitFor();

    // La copia queda en la bandeja simulada de la administración.
    const adm = await abrir("/admin", 1100);
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña", { exact: true }).fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar", exact: true }).click();
    await adm.getByRole("button", { name: "Correo simulado", exact: true }).click();
    const mensajes = adm.getByRole("list", { name: "Mensajes simulados" });
    await mensajes.getByText(`Copia de tu hoja de reclamación ${numero}`, { exact: false }).waitFor();
    await mensajes.getByText(`Respuesta a tu hoja de reclamación ${numero}`, { exact: false }).waitFor();
    await adm.getByRole("button", { name: "Reclamaciones", exact: true }).click();
    await adm.getByRole("heading", { name: `Libro de Reclamaciones de ${MARCA.nombre}` }).waitFor();

    // Textos legales enlazados en el pie y marcados como borrador.
    for (const [enlace, titulo] of [["Términos y condiciones", "Términos y condiciones"], ["Privacidad", "Política de privacidad"], ["Datos personales", "Tratamiento de datos personales"]]) {
      const p = await abrir("/");
      await p.getByRole("navigation", { name: "Información legal" }).getByRole("link", { name: enlace, exact: true }).click();
      await p.getByRole("heading", { name: titulo, level: 1 }).waitFor();
      await p.getByRole("note").filter({ hasText: "Borrador pendiente de revisión legal" }).waitFor();
    }
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
