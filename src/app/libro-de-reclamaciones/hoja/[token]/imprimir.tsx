"use client";

export function Imprimir() {
  return <div className="ayp-libro-acciones ayp-no-imprimir">
    <button type="button" className="ayp-boton principal" onClick={() => window.print()}>Imprimir o guardar como PDF</button>
    <a className="ayp-boton secundaria" href="/libro-de-reclamaciones">Registrar otra hoja</a>
  </div>;
}
