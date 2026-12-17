import type { NextRequest } from 'next/server';
import { leerFoto } from '../../../../gestion/fotos';
import { personalActual, ErrorGestion } from '../../../../gestion/sesion';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, contexto: { params: Promise<{ id: string }> }) {
  const { id } = await contexto.params;
  let comercio = null;
  if (request.cookies.has('ayp_gestion')) {
    try {
      const personal = await personalActual(request);
      if (personal.rol !== 'cocina') comercio = personal.comercio;
    } catch (error) {
      if (!(error instanceof ErrorGestion && (error.status === 401 || error.status === 403))) throw error;
    }
  }
  const contenido = await leerFoto(id, comercio);
  const cache = comercio ? 'private, no-store' : 'public, max-age=31536000, immutable';
  const headers = { 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' };
  if (!contenido) return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  return new Response(new Uint8Array(contenido), { headers: { ...headers, 'Content-Type': 'image/webp' } });
}
