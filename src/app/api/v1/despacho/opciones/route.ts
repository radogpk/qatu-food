import {getPool} from "../../../../../lib/db";
import {opcionesEntrega} from "../../../../../despacho/cotizacion";
import {respond} from "../../../../../compra-servidor/http";
export const dynamic="force-dynamic";
export async function GET(request: Request) {
  return respond(()=>opcionesEntrega(getPool(),new URL(request.url).searchParams.get("sede") ?? ""));
}
