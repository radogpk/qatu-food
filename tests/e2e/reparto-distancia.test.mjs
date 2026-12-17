import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const base = new URL(process.env.QATU_PRUEBAS_URL);
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.port === "3000") {
  throw new Error("Usa el servidor aislado de tests/e2e/ejecutar.mjs.");
}
const evidencia = resolve(".ayp-local/evidencia-016");
mkdirSync(evidencia, { recursive: true });
// Puntos ficticios en Huamanga (seed de 016): la sede A1 está en -13.16, -74.225.
const LEJOS = { latitude: -13.175, longitude: -74.21 };

test("016 · tarifa por distancia en /admin, ubicación en el croquis, por coordenadas y por GPS, desglose y compra", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const errores = [];
  const vigilar = p => {
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errores.push(p.url() + ": " + m.text()); });
    p.on("pageerror", e => errores.push(p.url() + ": " + e.message));
  };
  try {
    // Administración: activar la tarifa por distancia y un recargo.
    const adm = await (await navegador.newContext({ baseURL: base.href, viewport: { width: 1100, height: 900 }, locale: "es-PE" })).newPage();
    vigilar(adm);
    await adm.goto(new URL("/admin", base).href);
    await adm.getByLabel("Usuario", { exact: true }).fill("admin.ayp");
    await adm.getByLabel("Contraseña").fill("AdminLocal-003!");
    await adm.getByRole("button", { name: "Ingresar" }).click();
    await adm.getByRole("navigation", { name: "Administración" }).getByRole("button", { name: "Reparto" }).click();
    const tarifa = adm.getByRole("form", { name: "Tarifa por distancia de aliado-demo" });
    await tarifa.getByLabel("Cobrar el envío por distancia").check();
    await tarifa.getByLabel("Km incluidos").fill("2");
    await tarifa.getByLabel("Precio por km adicional (S/)").fill("1.50");
    await tarifa.getByLabel("Distancia máxima (km)").fill("6");
    await tarifa.getByRole("button", { name: "Guardar tarifa" }).click();
    await adm.getByText("Tarifa guardada.").waitFor();
    const nuevo = adm.getByRole("form", { name: "Nuevo recargo de aliado-demo" });
    await nuevo.getByLabel("Nombre del recargo").fill("Lluvia");
    await nuevo.getByLabel("Monto (S/)").fill("2");
    await nuevo.getByRole("button", { name: "Crear recargo" }).click();
    await adm.getByRole("button", { name: "Activar Lluvia" }).click();
    await adm.getByRole("list", { name: "Recargos de aliado-demo" }).getByText("activo", { exact: false }).waitFor();
    await adm.getByText("Lluvia · S/ 2.00 · todas las franjas · activo").waitFor();
    await adm.screenshot({ path: join(evidencia, "016-admin-reparto.png"), fullPage: true });

    // Comprador con ubicación simulada por el navegador de prueba (ningún servicio externo).
    const contexto = await navegador.newContext({ baseURL: base.href, viewport: { width: 390, height: 900 }, locale: "es-PE",
      permissions: ["geolocation"], geolocation: LEJOS });
    const p = await contexto.newPage();
    vigilar(p);
    await p.goto(new URL("/vitrina/polleria", base).href);
    await p.getByTestId("agregar-A-P02").click();
    await p.getByRole("radio", { name: "Delivery a domicilio" }).check();
    const ubicacion = p.getByRole("group", { name: "Ubicación de entrega" });
    await ubicacion.getByRole("region", { name: /Mapa de Huamanga/ }).waitFor();
    // Un punto fuera del polígono de Centro avisa que está fuera de cobertura.
    await ubicacion.getByLabel("Latitud").fill("-13.1300");
    await ubicacion.getByLabel("Longitud").fill("-74.2200");
    await p.getByText("Ese punto está fuera de las zonas de reparto.", { exact: false }).waitFor();
    // Coordenadas escritas: dentro de Centro y cerca del local.
    await ubicacion.getByLabel("Latitud").fill("-13.1605");
    await ubicacion.getByLabel("Longitud").fill("-74.2255");
    await p.getByTestId("estimado-distancia").filter({ hasText: "incluidos" }).waitFor();
    // GPS del navegador: lejos del local, con km adicionales.
    await ubicacion.getByRole("button", { name: "Usar mi ubicación" }).click();
    await p.getByTestId("estimado-distancia").filter({ hasText: "km adicionales" }).waitFor();
    assert.equal(await ubicacion.getByLabel("Latitud").inputValue(), "-13.175");
    await p.getByLabel("Dirección de entrega").fill("Jr. Ficticio 789");
    await p.getByTestId("revisar-carrito").click();
    const desglose = p.getByTestId("desglose-envio");
    await desglose.getByText("km adicionales", { exact: false }).waitFor();
    await desglose.getByText("Lluvia +S/ 2.00", { exact: false }).waitFor();
    await p.screenshot({ path: join(evidencia, "016-compra-desglose.png"), fullPage: true });
    await p.getByLabel("Nombre", { exact: true }).fill("Compra Ficticia");
    await p.getByLabel("Contacto", { exact: true }).fill("966000444");
    await p.getByTestId("confirmar-pedido").click();
    await p.getByTestId("referencia-pedido").waitFor();
    assert.deepEqual(errores, []);
  } finally {
    await navegador.close();
  }
});
