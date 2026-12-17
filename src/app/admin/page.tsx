import type { Metadata } from "next";
import { PanelAdministracion } from "./panel-admin";

export const metadata: Metadata = { title: "Administración", robots: { index: false, follow: false } };

export default function Administracion() {
  return <PanelAdministracion />;
}
