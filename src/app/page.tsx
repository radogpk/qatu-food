import { elegirCiudad, listarCiudades } from "../catalogo/catalogo";
import { portada } from "../catalogo/inicio";
import { ingresoCompradorActivo } from "../proveedores/proveedores";
import { VitrinaInstalable } from "../vitrina/instalable";
import { metadataVitrina } from "../vitrina/metadatos";
import { Portada } from "../vitrina/portada";

export const dynamic = "force-dynamic";
export const metadata = metadataVitrina;

// 026 · La portada trae verticales, cocinas, promociones y locales en una sola consulta.
export default async function Inicio({ searchParams }: { searchParams: Promise<{ ciudad?: string | string[] }> }) {
  const pedida = (await searchParams).ciudad;
  const ciudades = await listarCiudades();
  const ciudad = await elegirCiudad(typeof pedida === "string" ? pedida : null, ciudades);
  const datos = ciudad ? await portada(ciudad.slug) : { verticales: [], cocinas: [], promociones: [], enviosGratis: [], busquedasPopulares: [], comercios: [] };
  return <><VitrinaInstalable/><Portada datos={datos} ciudades={ciudades} ciudad={ciudad} ingresoActivo={ingresoCompradorActivo()}/></>;
}
