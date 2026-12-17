"use client";

import { ETIQUETA_MEDIO_PAGO, type MedioPago } from "../lib/pagos";
import s from "./entrega.module.css";

export function OpcionesDePago({ habilitados, medio, pagaCon, bloqueado, cambiarMedio, cambiarPagaCon }: {
  habilitados: MedioPago[];
  medio: MedioPago;
  pagaCon: string;
  bloqueado: boolean;
  cambiarMedio: (m: MedioPago) => void;
  cambiarPagaCon: (valor: string) => void;
}) {
  return <fieldset className={s.metodo} disabled={bloqueado}>
    <legend>¿Cómo pagarás?</legend>
    <div className={s.alternativas}>
      {habilitados.map((opcion) => (
        <label key={opcion}>
          <input
            name="medioPago"
            type="radio"
            checked={medio === opcion}
            onChange={() => cambiarMedio(opcion)}
          />{" "}
          {ETIQUETA_MEDIO_PAGO[opcion]}
        </label>
      ))}
    </div>
    {medio === "efectivo" && (
      <div className={s.campos}>
        <label>
          ¿Con cuánto pagarás? (opcional, S/)
          <input
            inputMode="decimal"
            maxLength={12}
            placeholder="Monto exacto"
            value={pagaCon}
            onChange={(e) => cambiarPagaCon(e.target.value)}
          />
        </label>
      </div>
    )}
  </fieldset>;
}
