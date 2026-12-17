import { notFound } from "next/navigation";
import { ErrorGestion } from "../../../../gestion/sesion";
import { getPool } from "../../../../lib/db";
import { hojaPorToken, PLAZO_DIAS_HABILES } from "../../../../reclamaciones/libro";
import { soles } from "../../../../webs/identidad";
import { Marco } from "../../../../webs/marco";
import { Imprimir } from "./imprimir";

export const dynamic = "force-dynamic";
export const metadata = { title: "Hoja de reclamación", robots: { index: false, follow: false }, referrer: "no-referrer" };

const fecha = (dia: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "long", timeZone: "UTC" }).format(new Date(dia.slice(0, 10) + "T12:00:00Z"));

export default async function Hoja({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let h;
  try { h = await hojaPorToken(getPool(), token); } catch (error) { if (error instanceof ErrorGestion) notFound(); throw error; }
  const p = h.proveedor, c = h.consumidor;
  return <Marco>
    <main id="principal" className="ayp-limite ayp-libro-pagina">
      <article className="ayp-hoja" aria-labelledby="titulo-hoja">
        <header>
          <p className="ayp-tipo">Libro de Reclamaciones · {h.tipo === "reclamo" ? "Reclamo" : "Queja"}</p>
          <h1 id="titulo-hoja">Hoja de reclamación N.° {h.numero}</h1>
          <p>Registrada el {h.registradaEl} (hora de Lima)</p>
        </header>
        <section><h2>1. Proveedor</h2><dl>
          <div><dt>Razón social</dt><dd>{p.razonSocial}{p.nombreComercial && p.nombreComercial !== p.razonSocial ? ` (${p.nombreComercial})` : ""}</dd></div>
          <div><dt>RUC</dt><dd>{p.ruc ?? "Pendiente de registro"}</dd></div>
          <div><dt>Domicilio</dt><dd>{p.domicilio}</dd></div>
        </dl></section>
        <section><h2>2. Consumidor reclamante</h2><dl>
          <div><dt>Nombre</dt><dd>{c.nombre}</dd></div>
          <div><dt>Documento</dt><dd>{c.documentoTipo} {c.documentoNumero}</dd></div>
          <div><dt>Domicilio</dt><dd>{c.domicilio}</dd></div>
          <div><dt>Correo</dt><dd>{c.email}</dd></div>
          {c.telefono && <div><dt>Teléfono</dt><dd>{c.telefono}</dd></div>}
          {c.menorDeEdad && <div><dt>Padre, madre o apoderado</dt><dd>{c.apoderado}</dd></div>}
        </dl></section>
        <section><h2>3. Bien contratado</h2><dl>
          <div><dt>Tipo</dt><dd>{h.bienTipo === "producto" ? "Producto" : "Servicio"}</dd></div>
          <div><dt>Descripción</dt><dd>{h.descripcionBien}</dd></div>
          <div><dt>Monto reclamado</dt><dd>{h.montoCentimos == null ? "No indicado" : soles(h.montoCentimos)}</dd></div>
          {h.pedidoReferencia && <div><dt>Pedido</dt><dd>{h.pedidoReferencia}</dd></div>}
        </dl></section>
        <section><h2>4. Detalle</h2>
          <p className="ayp-hoja-texto">{h.detalle}</p>
          <h3>Pedido del consumidor</h3>
          <p className="ayp-hoja-texto">{h.pedido}</p>
        </section>
        <section><h2>5. Respuesta del proveedor</h2>
          {h.respuesta
            ? <><p className="ayp-hoja-texto">{h.respuesta}</p><p>Respondida el {h.respondidaEl}.</p></>
            : <p>Pendiente. El proveedor debe responder en {PLAZO_DIAS_HABILES} días hábiles improrrogables, a más tardar el <b>{fecha(h.venceEl)}</b>.</p>}
        </section>
        <footer>
          <p>La formulación del reclamo no impide acudir a otras vías de solución de controversias ni es requisito previo para interponer una denuncia ante el INDECOPI.</p>
          <p><b>Reclamo:</b> disconformidad relacionada a los productos o servicios. <b>Queja:</b> disconformidad no relacionada a los productos o servicios, o malestar o descontento respecto a la atención al público.</p>
          <p>Este enlace es privado: compártelo solo con quien deba ver tu hoja.</p>
        </footer>
      </article>
      <Imprimir/>
    </main>
  </Marco>;
}
