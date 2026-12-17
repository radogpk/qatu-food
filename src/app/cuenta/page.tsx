import { MARCA } from '../../marca';
import { ingresoCompradorActivo } from "../../proveedores/proveedores";
import { Marco } from "../../webs/marco";
import { Cuenta } from "./cuenta";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mi cuenta", robots: { index: false, follow: false } };

export default function PaginaCuenta() {
  const ingresoActivo = ingresoCompradorActivo();
  return <Marco ingresoActivo={ingresoActivo}>
    <main id="principal" className="ayp-limite ayp-libro-pagina">
      <p className="ayp-tipo">{MARCA.nombre}</p>
      <h1>Mi cuenta</h1>
      <Cuenta ingresoActivo={ingresoActivo}/>
    </main>
  </Marco>;
}
