import { PaginaDeComercio } from "../../../webs/pagina-comercio";

export const dynamic = "force-dynamic";

export default async function Tienda({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sede?: string | string[] }> }) {
  const { slug } = await params;
  const { sede } = await searchParams;
  return <PaginaDeComercio slug={slug} sede={typeof sede === "string" ? sede : undefined} canal="directo"/>;
}
