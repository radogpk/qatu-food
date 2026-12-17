import type { NextRequest } from 'next/server';
import { elegirCiudad, listarComercios } from '../../../../catalogo/catalogo';

export const dynamic = 'force-dynamic';

// 023 · `?ciudad=` filtra por ciudad activa; sin ella, o con una desconocida, responde la ciudad inicial.
export async function GET(request: NextRequest) {
  const ciudad = await elegirCiudad(request.nextUrl.searchParams.get('ciudad'));
  return Response.json({ ciudad: ciudad?.slug ?? null, comercios: ciudad ? await listarComercios(ciudad.slug) : [] },
    { headers: { 'Cache-Control': 'no-store' } });
}
