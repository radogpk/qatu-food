import { notFound } from "next/navigation";
import { verIntencion } from "../../../proveedores/pasarela";
import { pasarelaSimuladaPermitida } from "../../../proveedores/proveedores";
import { Marco } from "../../../webs/marco";

export const dynamic = "force-dynamic";
// La política «same-origin» permite que el formulario envíe su origen; el resto del sitio sigue con «no-referrer».
export const metadata = { title: "Pasarela simulada", robots: { index: false }, referrer: "same-origin" as const };

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

/** 024 · Pasarela de pagos simulada: no cobra nada; solo prueba el aviso firmado. */
export default async function PasarelaSimulada({ params }: { params: Promise<{ id: string }> }) {
  if (!pasarelaSimuladaPermitida()) notFound();
  const { id } = await params;
  const i = await verIntencion(id);
  if (!i) notFound();
  const abierta = i.estado === "creada" && !i.vencida;
  return <Marco>
    <main id="principal" className="ayp-limite ayp-libro-pagina">
    <p className="ayp-borrador" role="note"><b>Pasarela simulada · no se cobra nada.</b> Esta página reemplaza a una pasarela real durante las pruebas locales.</p>
    <section className="ayp-hoja" aria-labelledby="titulo-pasarela">
      <h1 id="titulo-pasarela">Pago de mensualidad</h1>
      <dl>
        <div><dt>Comercio</dt><dd>{i.comercio}</dd></div>
        <div><dt>Mes</dt><dd>{i.periodo}</dd></div>
        <div><dt>Importe</dt><dd className="tabular">{soles(i.importe)}</dd></div>
      </dl>
      {abierta
        ? <form method="post" action={`/api/v1/pasarela-simulada/${id}`} className="ayp-libro-acciones">
            <button className="ayp-boton principal" name="decision" value="aprobar">Aprobar pago simulado</button>
            <button className="ayp-boton secundaria" name="decision" value="rechazar">Rechazar pago simulado</button>
          </form>
        : <p role="status">{i.vencida ? "Esta intención de pago venció. Vuelve al panel y empieza otra." : "Esta intención de pago ya se resolvió."}</p>}
      <p><a href="/gestion?vista=plan">Volver al panel</a></p>
    </section>
  </main></Marco>;
}
