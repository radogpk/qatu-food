import type { NextRequest } from 'next/server';
import { elegirCiudad } from '../../../../catalogo/catalogo';
import { buscar } from '../../../../catalogo/inicio';
import { excedeLimite } from '../../../../lib/limite';

export const dynamic = 'force-dynamic';

// 026 · Búsqueda global agrupada en locales, platos y productos.
export async function GET(request: NextRequest) {
  if (await excedeLimite(request, 'buscar', 120, 60_000)) {
    return Response.json({ code: 'DEMASIADOS_INTENTOS', error: 'Espera un momento antes de volver a buscar.' }, { status: 429 });
  }
  const q = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 60);
  const ciudad = await elegirCiudad(request.nextUrl.searchParams.get('ciudad'));
  if (!ciudad) return Response.json({ consulta: q, locales: [], platos: [], productos: [] });
  return Response.json(await buscar(q, ciudad.slug), { headers: { 'Cache-Control': 'no-store' } });
}
