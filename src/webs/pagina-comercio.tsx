import { notFound } from "next/navigation";
import { obtenerComercio } from "../catalogo/catalogo";
import { issueEntryToken } from "../compra-servidor/entrada";
import { Carta } from "../compra/carta";

export async function PaginaDeComercio({ slug, sede, canal }: { slug: string; sede?: string; canal: "directo" | "marketplace" }) {
  const datos = await obtenerComercio(slug, sede);
  if (!datos) notFound();
  const entryToken = await issueEntryToken(datos.comercio.branchId, canal);
  return <Carta key={`${slug}-${datos.comercio.branchId}-${canal}`} {...datos} canal={canal} entryToken={entryToken}/>;
}
