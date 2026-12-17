import { MARCA } from '../marca';
import type { ReactNode } from "react";
import { Marco } from "./marco";

export const VERSION_TEXTOS_LEGALES = "Borrador 1 · 6 de diciembre de 2026";

/** Página de texto legal. Todo texto se publica como borrador hasta la revisión de un abogado. */
export function PaginaLegal({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <Marco>
    <main id="principal" className="ayp-limite ayp-legal-pagina">
      <p className="ayp-borrador" role="note"><b>Borrador pendiente de revisión legal.</b> Este texto aún no está vigente y puede cambiar
        antes de que {MARCA.nombre} opere con clientes reales. {VERSION_TEXTOS_LEGALES}.</p>
      <h1>{titulo}</h1>
      <div className="ayp-legal-texto">{children}</div>
    </main>
  </Marco>;
}
