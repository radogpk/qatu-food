import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { abrirNavegador } from "./navegador.mjs";

const url = process.env.QATU_PRUEBAS_URL;
if (!url || !["localhost","127.0.0.1"].includes(new URL(url).hostname) || new URL(url).port === "3000") {
  throw new Error("Ejecuta el turno con la URL local del servidor de pruebas aislado.");
}

test("T010 · del carrito de ambos canales al cobro en el panel con tres roles", { timeout: 180_000 }, async () => {
  const navegador = await abrirNavegador();
  const sesiones = [];
  const evidencia = process.env.QATU_EVIDENCIA_DIR ?? ".ayp-local/evidencia-001";
  async function abrir(ruta) {
    const contexto = await navegador.newContext({ baseURL: url, viewport: { width: 390, height: 844 }, locale: "es-PE" });
    sesiones.push(contexto);
    const p = await contexto.newPage();
    await p.goto(ruta);
    return p;
  }
  async function comprar(ruta) {
    const p = await abrir(ruta);
    if (ruta === "/") await p.getByTestId("comercio-polleria").click();
    await p.getByTestId("agregar-A-P01").click();
    await p.getByTestId("revisar-carrito").click();
    await p.getByLabel("Nombre",{exact:true}).fill("Comprador de ensayo");
    await p.getByLabel("Contacto",{exact:true}).fill("Contacto de prueba");
    await p.getByTestId("confirmar-pedido").click();
    const referencia = await p.getByTestId("referencia-pedido").innerText();
    return { referencia, pagina: p };
  }
  async function ingresar(usuario) {
    const p = await abrir("/gestion");
    await p.getByLabel("Usuario",{exact:true}).fill(usuario);
    await p.getByLabel("Contraseña",{exact:true}).fill("SoloLocal-001!");
    await p.getByRole("button",{name:"Ingresar",exact:true}).click();
    await p.getByRole("heading",{name:"Pedidos de la sede"}).waitFor();
    return p;
  }
  function tarjeta(p, referencia) {
    return p.getByRole("article").filter({ has: p.getByRole("heading",{ name:referencia, exact:true }) });
  }
  async function cambiar(p, referencia, etiqueta) {
    const [resp] = await Promise.all([
      p.waitForResponse(r => r.url().includes("/gestion/pedidos/" + referencia + "/estado") && r.request().method() === "POST"),
      tarjeta(p, referencia).getByRole("button", {name:etiqueta,exact:true}).click(),
    ]);
    assert.equal(resp.status(),200,await resp.text());
  }
  async function importes(p) {
    const res = await p.request.get("/api/v1/gestion/resumen");
    assert.equal(res.status(),200);
    return res.json();
  }
  try {
    const directo = await comprar("/r/polleria");
    const vitrina = await comprar("/");
    const encargado = await ingresar("encargado.a");
    const dueno = await ingresar("dueno.a");
    const base = await importes(dueno);
    for (const {referencia} of [directo,vitrina]) await cambiar(encargado,referencia,"Aceptar pedido");
    const cocina = await ingresar("cocina.a");
    assert.equal(await cocina.getByRole("button",{name:"Cierre",exact:true}).count(),0);
    for (const {referencia} of [directo,vitrina]) {
      await cambiar(cocina,referencia,"Empezar preparación");
      await cambiar(cocina,referencia,"Marcar listo");
    }
    await encargado.getByRole("button",{name:"Actualizar",exact:true}).click();
    await tarjeta(encargado,directo.referencia).getByText("listo",{exact:false}).first().waitFor();
    await mkdir(evidencia,{recursive:true});
    const pares = await tarjeta(encargado,directo.referencia).evaluate(article => {
      const luminancia = css => {
        const canales = css.match(/[\d.]+/g).slice(0,3).map(n => Number(n)/255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        return .2126*canales[0] + .7152*canales[1] + .0722*canales[2];
      };
      return [[article.querySelector("header span[aria-hidden]"), "Icono y estado"], [article.querySelector("button"), "Botón de cobro"]].map(([el,uso]) => {
        const texto = getComputedStyle(el).color;
        let fondo = el;
        while (getComputedStyle(fondo).backgroundColor === "rgba(0, 0, 0, 0)") fondo = fondo.parentElement;
        const base = getComputedStyle(fondo).backgroundColor;
        const luces = [luminancia(texto),luminancia(base)].sort((a,b)=>b-a);
        return {uso,texto,fondo:base,contraste:Number(((luces[0]+.05)/(luces[1]+.05)).toFixed(2))};
      });
    });
    assert.ok(pares.every(par => par.contraste >= 4.5), JSON.stringify(pares));
    await writeFile(path.join(evidencia,"panel-contrastes.json"), JSON.stringify(pares,null,2));
    await encargado.screenshot({path:path.join(evidencia,"panel-turno.png")});
    for (const {referencia,pagina} of [directo,vitrina]) {
      const fila = tarjeta(encargado,referencia);
      await fila.getByRole("button",{name:"Registrar pago y recojo",exact:true}).click();
      await fila.getByRole("checkbox").check();
      await cambiar(encargado,referencia,"Confirmar");
      await pagina.reload();
      assert.equal(await pagina.getByTestId("estado-pedido").innerText(),"Recogido");
    }
    await dueno.getByRole("button",{name:"Cerrados",exact:true}).click();
    await dueno.getByRole("button",{name:"Actualizar",exact:true}).click();
    for (const [pedido,origen,comision] of [[directo,"Canal directo","S/ 0.00"],[vitrina,"Vitrina común","S/ 1.60"]]) {
      const fila = tarjeta(dueno,pedido.referencia);
      await fila.getByText("Datos del pedido",{exact:true}).click();
      assert.ok((await fila.innerText()).includes(origen));
      assert.ok((await fila.innerText()).includes("Comisión devengada · " + comision));
    }
    await dueno.getByRole("button",{name:"Cierre",exact:true}).click();
    await dueno.getByText("Cobrado en el local",{exact:true}).waitFor();
    const final = await importes(dueno);
    assert.equal(final.pagadoLocalCentimos-base.pagadoLocalCentimos,8000);
    assert.equal(final.comisionCentimos-base.comisionCentimos,160);
    assert.ok((await dueno.locator("main").innerText()).includes("S/ " + (final.pagadoLocalCentimos/100).toFixed(2)));
    await dueno.screenshot({path:path.join(evidencia,"panel-cierre.png")});
  } finally {
    await Promise.all(sesiones.map(c => c.close()));
    await navegador.close();
  }
});
