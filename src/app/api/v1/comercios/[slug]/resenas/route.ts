import { getPool } from "../../../../../../lib/db";
import { resenasPublicas } from "../../../../../../resenas/resenas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 018 · Promedio y opiniones visibles del comercio, sin datos del comprador.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const datos = /^[a-z0-9-]{2,60}$/.test(slug) ? await resenasPublicas(getPool(), slug) : null;
    if (!datos) return Response.json({ error: "Comercio no encontrado." }, { status: 404 });
    return Response.json(datos, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (error) {
    console.error("Reseñas no disponibles", error instanceof Error ? error.name : "error");
    return Response.json({ error: "Las reseñas no están disponibles ahora." }, { status: 503 });
  }
}
