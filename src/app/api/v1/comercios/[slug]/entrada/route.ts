import { obtenerComercio } from '../../../../../../catalogo/catalogo';
import { issueEntryToken } from '../../../../../../compra-servidor/entrada';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const carta = await obtenerComercio(slug, new URL(request.url).searchParams.get('sede') ?? undefined);
  if (!carta) return Response.json({ error: 'Comercio no disponible' }, { status: 404 });
  const { branchId } = carta.comercio;
  return Response.json({ branchId, entryToken: await issueEntryToken(branchId, 'marketplace') },
    { headers: { 'Cache-Control': 'private, no-store' } });
}
