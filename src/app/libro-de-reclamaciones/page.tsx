import { Marco } from "../../webs/marco";
import { getPool } from "../../lib/db";
import { proveedores } from "../../reclamaciones/libro";
import { FormularioReclamacion } from "./formulario";

export const dynamic = "force-dynamic";
export const metadata = { title: "Libro de Reclamaciones" };

export default async function LibroDeReclamaciones({ searchParams }: { searchParams: Promise<{ comercio?: string | string[] }> }) {
  const { comercio } = await searchParams;
  const datos = await proveedores(getPool());
  const elegido = typeof comercio === "string" && datos.comercios.some(c => c.slug === comercio) ? comercio : "AYP";
  return <Marco comercio={elegido === "AYP" ? undefined : elegido}>
    <main id="principal" className="ayp-limite ayp-libro-pagina">
      <p className="ayp-tipo">Conforme al Código de Protección y Defensa del Consumidor</p>
      <h1>Libro de Reclamaciones</h1>
      <p className="ayp-libro-intro">Registra aquí tu reclamo o queja. Recibirás el número de tu hoja y una copia. El proveedor
        responde en un plazo máximo de 15 días hábiles. Presentar una hoja no te impide acudir a otras vías ni es requisito
        previo para denunciar ante el INDECOPI.</p>
      <FormularioReclamacion plataforma={datos.plataforma} comercios={datos.comercios} inicial={elegido}/>
    </main>
  </Marco>;
}
