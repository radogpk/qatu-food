import { obtenerComercio } from '../../../../../catalogo/catalogo';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const sede = new URL(request.url).searchParams.get('sede') ?? undefined;
  const carta = await obtenerComercio(slug, sede);
  return carta
    ? Response.json(carta, { headers: { 'Cache-Control': 'no-store' } })
    : Response.json({ error: 'Esta carta no está publicada.' }, { status: 404 });
}
