"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { nuevoIntento } from "../../compra/carrito";
import { soles } from "../../gestion/modelo";
import s from "../gestion/panel.module.css";
import { CompartirUbicacion, operacion } from "./portal";
import { AsignacionViaje } from "./despacho";
import { AyudaEnCamino, SoltarViaje } from "./ofertas";

// 027 · Envíos punto a punto en el portal del aliado: aceptar, recoger (cobrar), entregar o informar una incidencia.
type Envio = { referencia: string; estado: string; descripcion: string; tamano: string; direccionOrigen: string; direccionDestino: string;
  destinatario: string; distanciaM: number; totalCentimos: number; aliadoCentimos: number; provisional: boolean; medioPago: string;
  pagaConCentimos: number | null; vueltoCentimos: number | null; remitente: string | null; contactoRemitente: string | null;
  contactoDestinatario: string | null; origenPunto: { lat: number; lng: number }; destinoPunto: { lat: number; lng: number } | null;
  repartidor?: string | null; ofrecidoA?: string | null; sinRepartidorDesde?: string | null };
type Accion = "aceptado" | "rechazado" | "recogido" | "entregado" | "incidencia";
const ETIQUETA: Record<Accion, string> = { aceptado: "Aceptar envío", rechazado: "Rechazar envío", recogido: "Registrar recojo y cobro",
  entregado: "Registrar entrega", incidencia: "Informar incidencia" };
const SIGUIENTES: Record<string, Accion[]> = { solicitado: ["aceptado", "rechazado"], aceptado: ["recogido", "incidencia"], recogido: ["entregado", "incidencia"] };
const MEDIO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", plin: "Plin" };
const km = (m: number) => (m / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km";

function TarjetaEnvio({ e, ocupado, actuar, alCambiar, esRepartidor }: { e: Envio; ocupado: boolean; actuar: (ref: string, a: Accion, motivo: string) => Promise<boolean>;
  alCambiar: () => void; esRepartidor: boolean }) {
  const [pendiente, setPendiente] = useState<Accion | null>(null);
  const siguientes = (SIGUIENTES[e.estado] ?? []).filter(a => !(esRepartidor && a === "incidencia"));
  async function confirmar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (pendiente && await actuar(e.referencia, pendiente, String(new FormData(ev.currentTarget).get("motivo") ?? "").trim())) setPendiente(null);
  }
  return <article className={s.pedido} aria-label={"Envío " + e.referencia}>
    <header className={s.fila}><div><h3>{e.referencia}</h3><p className={s.aux}>Envío punto a punto · {km(e.distanciaM)}</p></div><strong className={s.estado}>{e.estado}</strong></header>
    <p><b>Recoger en</b><br/>{e.direccionOrigen}{e.remitente && <><br/>{e.remitente} · {e.contactoRemitente}</>}</p>
    <p><b>Entregar en</b><br/>{e.direccionDestino}<br/>{e.destinatario}{e.contactoDestinatario && <> · {e.contactoDestinatario}</>}</p>
    <p>{e.descripcion} · {e.tamano === "pequeno" ? "pequeño" : e.tamano}</p>
    <AsignacionViaje tipo="envios" referencia={e.referencia} estado={e.estado} repartidor={e.repartidor} ofrecidoA={e.ofrecidoA} sinRepartidorDesde={e.sinRepartidorDesde} alCambiar={alCambiar}/>
    {e.destinoPunto && <p className={s.aux}>Puntos marcados: recojo {e.origenPunto.lat.toFixed(5)}, {e.origenPunto.lng.toFixed(5)} · entrega {e.destinoPunto.lat.toFixed(5)}, {e.destinoPunto.lng.toFixed(5)}</p>}
    {(e.estado === "aceptado" || e.estado === "recogido") && <CompartirUbicacion key={e.referencia} referencia={e.referencia} recurso="envios"/>}
    <div className={s.division}><span>Cobrar al recoger ({MEDIO[e.medioPago] ?? e.medioPago}){e.provisional ? " · tarifa provisional" : ""}</span><strong>{soles(e.totalCentimos)}</strong></div>
    {e.vueltoCentimos !== null && <p className={s.aux}>Paga con {soles(e.pagaConCentimos ?? 0)} · vuelto {soles(e.vueltoCentimos)}</p>}
    <p className={s.aux}>Tu parte: {soles(e.aliadoCentimos)} · rindes {soles(e.totalCentimos - e.aliadoCentimos)} a la plataforma al liquidar.</p>
    {siguientes.length > 0 && <div className={s.botones}>{siguientes.map((a, i) =>
      <button key={a} className={i === 0 ? s.primario : s.secundario} disabled={ocupado}
        onClick={() => { if (a === "aceptado") void actuar(e.referencia, a, ""); else setPendiente(a); }}>{ETIQUETA[a]}</button>)}</div>}
    {esRepartidor && e.estado === "aceptado" && <SoltarViaje tipo="envios" referencia={e.referencia} alCambiar={alCambiar}/>}
    {esRepartidor && e.estado === "recogido" && <AyudaEnCamino/>}
    {pendiente && <form className={s.confirmar} onSubmit={confirmar}>
      {pendiente === "recogido" ? <label className={s.check}><input type="checkbox" required/> Revisé el paquete y cobré {soles(e.totalCentimos)} ({MEDIO[e.medioPago] ?? e.medioPago}).</label>
        : pendiente === "entregado" ? <label className={s.check}><input type="checkbox" required/> Entregué el paquete a {e.destinatario}.</label>
          : <label>Motivo<input name="motivo" required maxLength={250}/></label>}
      <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar</button>
        <button type="button" className={s.secundario} onClick={() => setPendiente(null)}>Volver</button></div></form>}
  </article>;
}

export function EnviosDelAliado({ esRepartidor = false }: { esRepartidor?: boolean }) {
  const [envios, setEnvios] = useState<Envio[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const intentos = useRef(new Map<string, string>());
  const cargar = useCallback(async () => {
    try { setEnvios((await operacion<{ envios: Envio[] }>("envios")).envios); } catch (e) { setMensaje(e instanceof Error ? e.message : "No se pudieron leer los envíos."); }
  }, []);
  useEffect(() => {
    void cargar();
    const id = setInterval(() => { if (!document.hidden) void cargar(); }, 15_000);
    return () => clearInterval(id);
  }, [cargar]);
  async function actuar(ref: string, estado: Accion, motivo: string) {
    const clave = JSON.stringify([ref, estado, motivo]);
    const intento = intentos.current.get(clave) ?? nuevoIntento();
    intentos.current.set(clave, intento);
    setOcupado(true); setMensaje("");
    try {
      await operacion("envios/" + encodeURIComponent(ref), "POST", { estado, intento, ...(motivo ? { motivo } : {}) });
      intentos.current.delete(clave); setMensaje("Envío actualizado."); await cargar(); return true;
    } catch (e) { setMensaje(e instanceof Error ? e.message : "No se pudo actualizar el envío."); return false; }
    finally { setOcupado(false); }
  }
  const enCurso = envios?.filter(e => SIGUIENTES[e.estado]) ?? [];
  return <section aria-labelledby="titulo-envios-aliado">
    <div className={s.titulo}><h2 id="titulo-envios-aliado">Envíos punto a punto</h2></div>
    {mensaje && <p role="status" className={s.aux}>{mensaje}</p>}
    {envios === null ? <p role="status">Consultando envíos…</p> : enCurso.length
      ? <div className={s.rejilla}>{enCurso.map(e => <TarjetaEnvio key={e.referencia} e={e} ocupado={ocupado} actuar={actuar} alCambiar={() => void cargar()} esRepartidor={esRepartidor}/>)}</div>
      : <p className={s.vacio}>No hay envíos en curso.</p>}
  </section>;
}
