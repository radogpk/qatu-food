import { NextResponse, type NextRequest } from "next/server";
import { getPool } from "../../../../../../../lib/db";
import { obtenerImagenBanner } from "../../../../../../../marketing/banners";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-fA-F-]{36}$/.test(id)) {
    return NextResponse.json({ error: "Banner inválido." }, { status: 400 });
  }
  const bytes = await obtenerImagenBanner(getPool(), id);
  if (!bytes) return NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
