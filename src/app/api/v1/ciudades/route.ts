import { listarCiudades } from '../../../../catalogo/catalogo';

export const dynamic = 'force-dynamic';

/** 023 · Ciudades activas para el selector de la vitrina y de la app. */
export async function GET() {
  return Response.json({ ciudades: await listarCiudades() }, { headers: { 'Cache-Control': 'no-store' } });
}
