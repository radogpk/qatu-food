import type { Metadata, Viewport } from "next";
import { PanelGestion } from "./panel";

// 028 · «Qatu Food Socios»: app instalable del local (dueño, encargado y cocina).
export const metadata: Metadata = {
  title: "Panel del comercio",
  applicationName: "Qatu Food Socios",
  manifest: "/socios.webmanifest",
  icons: { icon: "/marca/qatu-socios-192.png", apple: "/marca/qatu-socios-192.png" },
  appleWebApp: { capable: true, title: "Socios" },
};
export const viewport: Viewport = { themeColor: "#1d1b2f" };

export default function Gestion() {
  return <PanelGestion />;
}
