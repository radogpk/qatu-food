"use client";
import { MARCA } from '../marca';

import { type FormEvent, useRef, useState } from "react";
import { ETIQUETA_MEDIO_PAGO, type MedioPago } from "../lib/pagos";
import { nuevoIntento } from "./carrito";

export type PagoSeguimiento = {
  estado: "por_pagar" | "por_confirmar" | "confirmado" | "rechazado";
  billetera: { celular: string; titular: string | null } | null;
  motivoRechazo: string | null;
  ultimoCodigo: string | null;
};

const celular = (n: string) => n.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");
const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

/** Pago con Yape o Plin desde el seguimiento: datos de la billetera del comercio y envío de la constancia. */
export function PagoDigital({ token, medio, total, pago, alEnviar }: {
  token: string; medio: MedioPago; total: number; pago: PagoSeguimiento; alEnviar: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const intento = useRef("");
  const nombre = ETIQUETA_MEDIO_PAGO[medio];

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const codigo = String(datos.get("codigo") ?? "").replace(/[\s-]/g, "");
    const archivo = datos.get("captura");
    const conCaptura = archivo instanceof File && archivo.size > 0;
    if (!codigo && !conCaptura) { setError("Escribe el código de operación o adjunta la captura del pago."); return; }
    if (codigo && !/^\d{4,20}$/.test(codigo)) { setError("El código de operación tiene solo números."); return; }
    if (conCaptura && archivo.size > 5 * 1024 * 1024) { setError("La captura supera los 5 MiB."); return; }
    if (!intento.current) intento.current = nuevoIntento();
    datos.set("intento", intento.current);
    datos.set("codigo", codigo);
    if (!conCaptura) datos.delete("captura");
    setEnviando(true); setError("");
    try {
      const r = await fetch(`/api/v1/seguimiento/${encodeURIComponent(token)}/pago`, { method: "POST", body: datos });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && j.code !== "COMPROBANTE_PENDIENTE") { setError(j.error ?? "No se pudo enviar la constancia."); if (r.status !== 503) intento.current = ""; return; }
      intento.current = "";
      alEnviar();
    } catch {
      setError("Sin conexión. Vuelve a enviar cuando tengas señal; no se duplicará.");
    } finally { setEnviando(false); }
  }

  if (pago.estado === "confirmado") {
    return <section className="ayp-pago-digital confirmado" aria-label={`Pago con ${nombre}`}>
      <h3>Pago con {nombre} confirmado</h3><p>El comercio confirmó tu pago de {soles(total)}. No pagues de nuevo al recibir.</p>
    </section>;
  }
  if (pago.estado === "por_confirmar") {
    return <section className="ayp-pago-digital" aria-label={`Pago con ${nombre}`}>
      <h3>Pago enviado · en revisión</h3>
      <p>El comercio revisará tu constancia{pago.ultimoCodigo ? ` (operación ${pago.ultimoCodigo})` : ""} y confirmará el pago aquí.</p>
    </section>;
  }
  return <section className="ayp-pago-digital" aria-label={`Pago con ${nombre}`}>
    <h3>Paga {soles(total)} con {nombre}</h3>
    {pago.estado === "rechazado" && <p className="ayp-pago-rechazo" role="alert"><b>El comercio no pudo confirmar tu pago.</b> {pago.motivoRechazo} Revisa y vuelve a enviar.</p>}
    {pago.billetera
      ? <p className="ayp-billetera">Envía el pago al <b>{celular(pago.billetera.celular)}</b>{pago.billetera.titular ? <> a nombre de <b>{pago.billetera.titular}</b></> : null}. Luego registra aquí el código de operación o la captura.</p>
      : <p>El comercio te indicará su número de {nombre}. Después de pagar, registra aquí el código de operación o la captura.</p>}
    <form onSubmit={enviar} aria-label="Constancia de pago" className="ayp-formulario">
      <label>Código de operación<input name="codigo" inputMode="numeric" autoComplete="off" maxLength={24} placeholder="Ej.: 12345678"/></label>
      <label><span>Captura del pago <span className="ayp-opcional">(opcional si escribiste el código)</span></span>
        <input name="captura" type="file" accept="image/jpeg,image/png,image/webp"/></label>
      {error && <p className="ayp-pago-rechazo" role="alert">{error}</p>}
      <button className="ayp-boton principal" disabled={enviando}>{enviando ? "Enviando…" : "Enviar constancia"}</button>
    </form>
    <p className="ayp-pago-nota">{MARCA.nombre} no recibe tu dinero: el pago va directo al comercio.</p>
  </section>;
}
