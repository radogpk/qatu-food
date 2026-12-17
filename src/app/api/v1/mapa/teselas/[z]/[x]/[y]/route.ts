import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";
type Contexto = { params: Promise<{ z: string; x: string; y: string }> };

export async function GET(_request: Request, { params }: Contexto) {
  const { z, x, y } = await params;
  if (!/^(1[3-7])$/.test(z) || !/^\d{1,6}$/.test(x) || !/^\d{1,6}\.png$/.test(y)) {
    return new Response("Tesela no encontrada", { status: 404 });
  }
  const relativa = ["datos", "mapa", "teselas", z, x, y].join(path.sep);
  const ruta = path.resolve(/* turbopackIgnore: true */ process.cwd(), relativa);
  try {
    const buf = await readFile(ruta);
    return new Response(buf, {
      status: 200,
      headers: {
        "content-type": "image/png",
        "cache-control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return new Response("Tesela no encontrada", { status: 404 });
  }
}
