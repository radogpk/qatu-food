import { obtenerComercio } from '../../../catalogo/catalogo';
import { issueEntryToken } from '../../../compra-servidor/entrada';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const sede = new URL(request.url).searchParams.get('sede');
  const carta = await obtenerComercio(slug, sede ?? undefined);
  if (!carta) return new Response('Comercio no disponible', { status: 404 });
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Accept' };
  if (request.headers.get('accept')?.split(',').some(tipo => tipo.trim() === 'application/json')) {
    const { branchId } = carta.comercio;
    return Response.json({ branchId, entryToken: await issueEntryToken(branchId, 'directo') }, { headers });
  }
  const destino = '/tienda/' + encodeURIComponent(slug) + (sede ? '?' + new URLSearchParams({ sede }).toString() : '');
  return new Response(null, { status: 307, headers: { ...headers, Location: destino } });
}
