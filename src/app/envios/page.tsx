import { SolicitarEnvio } from "../../envios/formulario";

export const dynamic = "force-dynamic";
export const metadata = { title: "Envíos", description: "Encargos punto a punto en Huamanga con precio por distancia." };

export default function Envios() {
  return <SolicitarEnvio/>;
}
