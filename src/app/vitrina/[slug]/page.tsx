import { PaginaDeComercio } from "../../../webs/pagina-comercio";
import { VitrinaInstalable } from "../../../vitrina/instalable";
import { metadataVitrina } from "../../../vitrina/metadatos";

export const dynamic = "force-dynamic";
export const metadata = metadataVitrina;

export default async function TiendaEnVitrina({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sede?: string | string[] }> }) {
  const { slug } = await params;
  const { sede } = await searchParams;
  return <><VitrinaInstalable/><PaginaDeComercio slug={slug} sede={typeof sede === "string" ? sede : undefined} canal="marketplace"/></>;
}
