"use client";

import { useEffect, useState } from "react";
import { RepartoEnVivo, type EnVivo } from "../compra/en-vivo";
import { AyudaPedido, type CasoSoporteResumen } from "../soporte/AyudaPedido";
import { ChatPedido } from "../soporte/ChatPedido";
import { Icono, Marco, soles } from "../webs/identidad";
import "./envios.css";

type Envio = { referencia: string; estado: string; descripcion: string; tamano: string; direccionOrigen: string; direccionDestino: string;
  destinatario: string; distanciaM: number; etaMin?: number | null; totalCentimos: number; provisional: boolean; medioPago: string; pagaConCentimos: number | null;
  motivo: string | null; enVivo: EnVivo | null; puedeReportar?: boolean; casos?: CasoSoporteResumen[] };

const ESTADOS: Record<string, string> = { solicitado: "Buscando repartidor", aceptado: "Repartidor en camino al recojo", recogido: "Paquete en camino",
  entregado: "Entregado", rechazado: "El repartidor no pudo tomarlo", cancelado: "Cancelado", incidencia: "Hubo una incidencia" };
const PASOS = ["solicitado", "aceptado", "recogido", "entregado"];
const MEDIO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", plin: "Plin" };

/** 027 · Seguimiento público de un envío punto a punto, con el repartidor en vivo mientras lleva el paquete. */
export function SeguimientoEnvio({ token }: { token: string }) {
  const [datos, setDatos] = useState<Envio | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [cancelando, setCancelando] = useState(false);
  useEffect(() => {
    let activo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    async function leer() {
      try {
        const r = await fetch("/api/v1/envios/seguimiento/" + encodeURIComponent(token), { cache: "no-store" });
        const d = await r.json();
        if (!activo) return;
        if (!r.ok) { setError(d.error ?? "No se pudo consultar el envío."); return; }
        setDatos(d); setError("");
        if (["solicitado", "aceptado", "recogido"].includes(d.estado)) reloj = setTimeout(leer, 10_000);
      } catch { if (activo) setError("No se pudo consultar el envío. Revisa tu conexión."); }
    }
    void leer();
    return () => { activo = false; clearTimeout(reloj); };
  }, [token, version]);
  async function cancelar() {
    setCancelando(true);
    const r = await fetch("/api/v1/envios/seguimiento/" + encodeURIComponent(token), { method: "DELETE" }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    setCancelando(false);
    if (!r?.ok) setError(d?.error ?? "No se pudo cancelar."); else setVersion(v => v + 1);
  }
  const indice = datos ? PASOS.indexOf(datos.estado) : -1;
  const fallo = datos && ["rechazado", "cancelado", "incidencia"].includes(datos.estado);
  return <Marco><main id="principal" className="ayp-limite ayp-seguimiento qf-envios">
    <a className="ayp-enlace ayp-atras" href="/envios"><Icono tipo="volver" size={17}/> Nuevo envío</a><h1>Tu envío</h1>
    {error && <div className="ayp-aviso" role="alert">{error} <button className="ayp-enlace" onClick={() => setVersion(v => v + 1)}>Volver a consultar</button></div>}
    {!error && !datos && <p role="status">Consultando el envío…</p>}
    {datos && <>
      <p className="ayp-direccion">Referencia <b data-testid="referencia-envio">{datos.referencia}</b></p>
      <p role="status" data-testid="estado-envio" className={`ayp-estado ${fallo ? "fallo" : datos.estado === "entregado" ? "listo" : ""}`}>
        <Icono tipo={fallo ? "no" : datos.estado === "entregado" ? "si" : "reloj"}/>{ESTADOS[datos.estado] ?? datos.estado}</p>
      {!fallo && <ol className="qf-pasos" aria-label="Avance del envío">{PASOS.map((p, i) =>
        <li key={p} data-hecho={i <= indice} aria-current={i === indice ? "step" : undefined}>{["Solicitado", "Aceptado", "Recogido", "Entregado"][i]}</li>)}</ol>}
      {datos.motivo && fallo && <p>Motivo: {datos.motivo}</p>}
      {datos.etaMin != null && !datos.enVivo && <p className="ayp-estimado" data-testid="eta-envio">Llega en ~{datos.etaMin} min</p>}
      {datos.enVivo && <RepartoEnVivo datos={datos.enVivo} origen="Recojo" destino="La entrega"/>}
      <section aria-label="Datos del envío">
        <p><Icono tipo="pin"/> Recojo: {datos.direccionOrigen}</p>
        <p><Icono tipo="pin"/> Entrega: {datos.direccionDestino} · para {datos.destinatario}</p>
        <p>{datos.descripcion} · {datos.tamano === "pequeno" ? "pequeño" : datos.tamano} · {(datos.distanciaM / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })} km</p>
      </section>
      <dl className="ayp-totales"><div className="ayp-total"><dt>Total{datos.provisional ? " (tarifa provisional)" : ""}</dt><dd>{soles(datos.totalCentimos)}</dd></div></dl>
      <p className="ayp-pago"><Icono tipo="pago"/> {MEDIO[datos.medioPago] ?? datos.medioPago} al repartidor cuando recoge
        {datos.pagaConCentimos ? ` · pagas con ${soles(datos.pagaConCentimos)}, vuelto ${soles(datos.pagaConCentimos - datos.totalCentimos)}` : ""}</p>
      {datos.estado === "solicitado" && <button className="ayp-boton secundaria" disabled={cancelando} onClick={() => void cancelar()}>Cancelar envío</button>}
      <AyudaPedido tipo="envio" token={token}
        puedeReportar={datos.puedeReportar ?? ["aceptado", "recogido", "entregado", "incidencia"].includes(datos.estado)}
        casos={datos.casos} alActualizar={() => setVersion(v => v + 1)}/>
      <ChatPedido endpoint={`/api/v1/envios/seguimiento/${encodeURIComponent(token)}/chat`} canal="comprador_repartidor"
        titulo="Chat con el repartidor" emisorActual="comprador"/>
      <p className="ayp-direccion">Guarda este enlace para seguir tu envío.</p>
    </>}
  </main></Marco>;
}
