import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { env } from "../../lib/entorno";
import { Demostracion } from "./demostracion";

// 028 · Página de demostración: solo existe con QATU_DEMO=1, que la comprobación de publicación (025) bloquea en producción.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demostración · todos los modos", robots: { index: false, follow: false } };

export default function Demo() {
  if (env("DEMO") !== "1") notFound();
  return <Demostracion/>;
}
