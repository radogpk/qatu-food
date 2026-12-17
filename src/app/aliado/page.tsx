import type { Metadata, Viewport } from "next";
import { PortalAliado } from "./portal";

// 028 · «Qatu Food Repartidor»: app instalable del turno de reparto.
export const metadata: Metadata = {
  title: "Turno de reparto",
  applicationName: "Qatu Food Repartidor",
  manifest: "/repartidor.webmanifest",
  icons: { icon: "/marca/qatu-repartidor-192.png", apple: "/marca/qatu-repartidor-192.png" },
  appleWebApp: { capable: true, title: "Repartidor" },
};
export const viewport: Viewport = { themeColor: "#f28c1b" };

export default function Aliado() {
  return <PortalAliado/>;
}
