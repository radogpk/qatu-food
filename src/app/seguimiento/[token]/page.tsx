import { Seguimiento } from "../../../compra/seguimiento";

export const dynamic = "force-dynamic";
export const metadata = { title: "Seguimiento del pedido", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function EstadoPedido({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <Seguimiento token={token}/>;
}
