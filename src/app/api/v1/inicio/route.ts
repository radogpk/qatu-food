import type { NextRequest } from 'next/server';
import { elegirCiudad } from '../../../../catalogo/catalogo';
import { portada } from '../../../../catalogo/inicio';

export const dynamic = 'force-dynamic';

// 026 · Portada del comprador: verticales, cocinas, promociones y locales con los datos de su tarjeta.
export async function GET(request: NextRequest) {
  const ciudad = await elegirCiudad(request.nextUrl.searchParams.get('ciudad'));
  if (!ciudad) return Response.json({ ciudad: null, verticales: [], cocinas: [], promociones: [], enviosGratis: [], busquedasPopulares: [], comercios: [] });
  return Response.json({ ciudad: ciudad.slug, ...(await portada(ciudad.slug)) }, { headers: { 'Cache-Control': 'no-store' } });
}
