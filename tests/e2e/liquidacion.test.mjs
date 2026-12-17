import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const baseURL = process.env.QATU_PRUEBAS_URL;
if (!baseURL || !["localhost","127.0.0.1"].includes(new URL(baseURL).hostname) || new URL(baseURL).port === "3000")
  throw new Error("Para esta prueba usa el entorno temporal creado por tests/e2e/ejecutar.mjs.");

async function post(request, url, data) {
  const respuesta = await request.post(url, { data });
  const valor = await respuesta.json();
  assert.ok(respuesta.ok(), url + " · " + JSON.stringify(valor));
  return valor;
}

test("003 · rendir una entrega del operador, explicar un sol y descargar la constancia desde gestión", { timeout:120_000 }, async () => {
  const browser = await abrirNavegador();
  const dueno = await browser.newContext({ baseURL, viewport:{width:390,height:844}, locale:"es-PE" });
  const aliado = await browser.newContext({ baseURL });
  const p = await dueno.newPage();
  try {
    const sinSesion = await dueno.request.get("/api/v1/liquidaciones");
    assert.equal(sinSesion.status(),401);
    await p.goto("/gestion");
    await p.getByLabel("Usuario",{exact:true}).fill("dueno.a");
    await p.getByLabel("Contraseña",{exact:true}).fill("SoloLocal-001!");
    await p.getByRole("button",{name:"Ingresar",exact:true}).click();
    const acceso = p.getByRole("link",{name:"Liquidaciones de reparto",exact:true});
    await acceso.waitFor();

    const entrada = await (await dueno.request.get("/api/v1/comercios/polleria/entrada?sede=A1")).json();
    const { cartToken } = await post(dueno.request,"/api/v1/carritos",entrada);
    const { opciones } = await (await dueno.request.get("/api/v1/despacho/opciones?sede=A1")).json();
    const disponible = opciones.find(o=>o.franja==="Ensayo local" && o.disponibles>0);
    assert.ok(disponible);
    const { zona, franja, fecha } = disponible;
    const { revision } = await post(dueno.request,"/api/v1/carritos/revisar", {
      cartToken, items:[{productId:"A-P01",quantity:1}], entrega:{zona,franja,fecha,direccion:"Calle de ensayo 123"},
    });
    const { reference } = await post(dueno.request,"/api/v1/pedidos",{
      cartToken,revision,intento:randomUUID(),nombre:"Compra de ensayo",contacto:"000000000",
    });
    for (const estado of ["confirmado","en preparación","listo"])
      await post(dueno.request,"/api/v1/gestion/pedidos/" + reference + "/estado",{estado});
    await post(aliado.request,"/api/v1/operador/sesion",{login:"operador.local",password:"AliadoLocal-002!"});
    for (const estado of ["aceptado","retirado","entregado"])
      await post(aliado.request,"/api/v1/operador/viajes/" + reference,{estado,intento:randomUUID()});

    await acceso.click();
    const fila=p.getByRole("article").filter({has:p.getByRole("heading",{name:reference,exact:true})});
    await fila.getByLabel("Importe rendido en soles").fill("48,00");
    await fila.getByRole("button",{name:"Registrar rendición"}).click();
    await fila.getByText("Saldo por rendir · S/ 1.00").waitFor();
    assert.equal(await p.getByRole("button",{name:"Cerrar corte de 1 entrega"}).isEnabled(),false);
    await fila.getByLabel("Ajuste en soles con signo").fill("+1.00");
    await fila.getByLabel("Motivo del ajuste").fill("Se rindió un sol adicional en el ensayo");
    await fila.getByRole("button",{name:"Registrar ajuste"}).click();
    await fila.getByText("Saldo por rendir · S/ 0.00").waitFor();
    await p.getByRole("button",{name:"Cerrar corte de 1 entrega"}).click();
    const corte = p.getByRole("article").filter({has:p.getByRole("heading",{name:"Corte 1",exact:true})});
    const resumen = corte.locator(":scope > dl");
    await resumen.getByText("S/ 38.40",{exact:true}).waitFor();
    await resumen.getByText("S/ 8.00",{exact:true}).waitFor();
    await resumen.getByText("S/ 2.60",{exact:true}).waitFor();
    const [descarga] = await Promise.all([p.waitForEvent("download"),corte.getByRole("link",{name:"Descargar constancia del corte 1"}).click()]);
    assert.match(descarga.suggestedFilename(),/^liquidacion-\d{4}-\d{2}-\d{2}-1\.json$/);
    const evidencia=process.env.QATU_EVIDENCIA_DIR || ".ayp-local/evidencia-003";
    await mkdir(evidencia,{recursive:true});
    const ruta=join(evidencia,"003-constancia.json");
    await descarga.saveAs(ruta);
    const constancia = JSON.parse(await readFile(ruta,"utf8"));
    assert.equal(constancia.sede,"A1");
    assert.equal(constancia.lineas[0].referencia,reference);
    assert.deepEqual(constancia.totales,{esperado:4900,comercio:3840,operador:800,plataforma:260,promocion:0,rendido:4800,ajuste:100,saldo:0});
    await corte.screenshot({path:join(evidencia,"003-corte-cerrado.png")});

    const otra = await browser.newContext({baseURL});
    try {
      await post(otra.request,"/api/v1/gestion/sesion",{login:"dueno.b",password:"SoloLocal-001!"});
      assert.equal((await otra.request.get("/api/v1/liquidaciones?dia="+constancia.dia+"&corte="+constancia.id)).status(),404);
    } finally { await otra.close(); }
  } finally { await aliado.close(); await dueno.close(); await browser.close(); }
});
