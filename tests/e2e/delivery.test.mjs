import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const url = process.env.QATU_PRUEBAS_URL;
if (!url || !["localhost","127.0.0.1"].includes(new URL(url).hostname) || new URL(url).port === "3000") {
  throw new Error("El ensayo de reparto necesita el servidor local y la base aislada de pruebas.");
}

test("002 y 003 · cotizar, despachar y explicar una diferencia en el laboratorio local", {timeout:120_000}, async () => {
  const browser = await abrirNavegador();
  const contexto = await browser.newContext({baseURL:url, viewport:{width:390,height:844}, locale:"es-PE"});
  const p = await contexto.newPage();
  try {
    await p.goto("/gestion");
    await p.getByLabel("Usuario",{exact:true}).fill("dueno.a");
    await p.getByLabel("Contraseña",{exact:true}).fill("SoloLocal-001!");
    await p.getByRole("button",{name:"Ingresar",exact:true}).click();
    await p.getByRole("link",{name:"Ensayo de reparto",exact:true}).click();
    await p.getByLabel("Producto y sede").selectOption("A-P01");
    await p.getByLabel(/^Zona/).selectOption("Fuera de cobertura");
    await p.getByRole("button",{name:"Cotizar",exact:true}).click();
    await p.getByRole("alert").filter({ hasText:"Fuera de cobertura" }).waitFor();
    await p.getByLabel(/^Zona/).selectOption("Centro");
    await p.getByLabel(/^Franja/).selectOption("Almuerzo");
    await p.getByRole("button",{name:"Cotizar",exact:true}).click();
    await p.getByText("S/ 49.00",{exact:true}).waitFor();
    const promesa = p.waitForResponse(r => r.url().endsWith("/solicitar") && r.request().method()==="POST");
    await p.getByRole("button",{name:"Solicitar reparto de prueba"}).click();
    const creada = await promesa;
    assert.equal(creada.ok(),true);
    const {referencia} = await creada.json();
    const fila = p.getByRole("article").filter({has:p.getByRole("heading",{name:referencia,exact:true})});
    async function accion(etiqueta,datos) {
      await fila.getByRole("button",{name:etiqueta,exact:true}).click();
      if (datos) await datos();
      const [respuesta] = await Promise.all([
        p.waitForResponse(r => r.url().endsWith("/turno/" + referencia) && r.request().method()==="POST"),
        fila.getByRole("button",{name:"Confirmar · " + etiqueta,exact:true}).click(),
      ]);
      assert.equal(respuesta.ok(),true,await respuesta.text());
    }
    await accion("Aceptar viaje");
    await accion("Registrar retiro");
    await accion("Registrar entrega");
    await accion("Registrar rendición",() => fila.getByLabel("Importe rendido en soles").fill("48.00"));
    await fila.getByText("Importes de ensayo",{exact:true}).click();
    await fila.getByText("S/ -1.00",{exact:true}).waitFor();
    await accion("Registrar ajuste",async () => {
      await fila.getByLabel("Motivo",{exact:true}).fill("Rendición ficticia de un sol adicional");
      await fila.getByLabel("Ajuste en soles con signo").fill("1.00");
    });
    await fila.getByText("Rendición ficticia de un sol adicional",{exact:true}).waitFor();
    assert.equal(await fila.locator("dt").filter({hasText:"Diferencia"}).locator("xpath=following-sibling::dd[1]").innerText(),"S/ 0.00");
    const evidencia = process.env.QATU_EVIDENCIA_DIR ?? ".ayp-local/evidencia-001";
    await mkdir(evidencia,{recursive:true});
    await fila.screenshot({path:path.join(evidencia,"delivery-cierre-ficticio.png")});
  } finally {await contexto.close();await browser.close();}
});
