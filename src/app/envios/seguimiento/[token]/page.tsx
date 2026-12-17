import { SeguimientoEnvio } from "../../../../envios/seguimiento";

export const dynamic = "force-dynamic";
export const metadata = { title: "Seguimiento del envío", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function EstadoEnvio({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SeguimientoEnvio token={token}/>;
}
