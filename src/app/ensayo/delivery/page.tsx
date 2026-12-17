import type { Metadata } from "next";
import { Laboratorio } from "./laboratorio";

export const metadata: Metadata = { title: "Ensayo de reparto", robots: { index: false, follow: false } };
export default function EnsayoDelivery() { return <Laboratorio />; }
