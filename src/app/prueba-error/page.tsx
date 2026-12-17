import { notFound } from "next/navigation";
import { env } from "../../lib/entorno";

export const dynamic = "force-dynamic";

export default function PaginaPruebaError() {
  if (!env("PRUEBAS_URL")) notFound();
  throw new Error("Error controlado de prueba para captura 035-error.png");
}
