import type { Metadata } from "next";
import { diaEnLima } from "../../../liquidaciones/modelo";
import Panel from "./panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Liquidaciones de reparto" };

export default function Pagina() {
  return <Panel diaInicial={diaEnLima(new Date())} />;
}
