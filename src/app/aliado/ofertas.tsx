"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { soles } from "../../gestion/modelo";
import { ETIQUETA_MEDIO_PAGO, type MedioPago } from "../../lib/pagos";
import s from "../gestion/panel.module.css";
import { IconoPanel } from "../gestion/iconos";
import { operacion } from "./portal";

// 029 · El repartidor recibe UNA oferta a la vez, con el plazo real del servidor. Si no responde, pasa al siguiente.
export type Oferta = { id: string; tipo: "viaje" | "envio"; referencia: string; comercio: string; recojo: string; zona: string | null; franja: string;
  gananciaCentimos: number; distanciaM: number | null; cobrarCentimos: number; medioPago: MedioPago; estadoPago: string | null; restanS: number; plazoS: number };

function Cuenta({ resta, plazo }: { resta: number; plazo: number }) {
  const r = 22, c = 2 * Math.PI * r;
  return <div className={s.cuentaAtras} role="timer" aria-label={resta > 0 ? "Responde en " + resta + " segundos" : "Se acabó el tiempo"}>
    <svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r={r} className={s.anilloFondo}/>
      <circle cx="27" cy="27" r={r} className={s.anillo} strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, resta) / Math.max(1, plazo))}/></svg>
    <b aria-hidden="true">{Math.max(0, resta)}</b>
  </div>;
}

export function OfertasRepartidor({ alCambiar, disponible }: { alCambiar: () => void; disponible: boolean }) {
  const [ofertas, setOfertas] = useState<Oferta[]>([]);
  const [recibidas, setRecibidas] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [rechazando, setRechazando] = useState<string | null>(null);
  const cargar = useCallback(async () => {
    try {
      const r = await operacion<{ ofertas: Oferta[] }>("ofertas");
      setOfertas(r.ofertas); setRecibidas(Date.now());
    } catch { /* el portal muestra el error de sesión */ }
  }, []);
  const conocidas = useRef(new Set<string>());
  useEffect(() => {
    void cargar();
    const id = setInterval(() => { if (!document.hidden) void cargar(); }, 5_000);
    return () => clearInterval(id);
  }, [cargar, disponible]);
  useEffect(() => {
    if (!ofertas.length) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ofertas.length]);
  useEffect(() => {
    for (const o of ofertas) if (!conocidas.current.has(o.id)) {
      conocidas.current.add(o.id);
      if ("vibrate" in navigator) navigator.vibrate?.([200, 100, 200]);
    }
  }, [ofertas]);
  async function responder(o: Oferta, decision: "aceptar" | "rechazar", motivo?: string) {
    setOcupado(true); setMensaje("");
    try {
      await operacion("ofertas/" + o.id, "POST", { decision, ...(motivo ? { motivo } : {}) });
      setMensaje(decision === "aceptar" ? "Aceptaste " + o.referencia + ". Ve a recogerlo." : "Rechazaste la oferta; pasa al siguiente repartidor.");
      setRechazando(null); await cargar(); alCambiar();
    } catch (e) { setMensaje(e instanceof Error ? e.message : "No se pudo responder."); await cargar(); }
    finally { setOcupado(false); }
  }
  return <section aria-labelledby="titulo-ofertas" id="ofertas">
    <div className={s.titulo}><h2 id="titulo-ofertas">Ofertas</h2></div>
    {mensaje && <p role="status" className={s.aviso}>{mensaje}</p>}
    {ofertas.length ? ofertas.map(o => {
      const resta = Math.min(o.plazoS, o.restanS - Math.floor(Math.max(0, ahora - recibidas) / 1000));
      return <article key={o.id} className={s.pedido} data-oferta aria-label={(o.tipo === "viaje" ? "Oferta de viaje " : "Oferta de envío ") + o.referencia}>
        <div className={s.ofertaCabecera}><div><span className={s.insignia}><IconoPanel tipo={o.tipo === "viaje" ? "moto" : "paquete"} size={16}/>
          {o.tipo === "viaje" ? " Viaje para ti" : " Envío para ti"}</span>
          <p className={s.ganancia}>Ganas <b>{soles(o.gananciaCentimos)}</b></p></div><Cuenta resta={resta} plazo={o.plazoS}/></div>
        <header className={s.fila}><div><h3>{o.referencia}</h3><p className={s.aux}>{o.comercio}</p></div></header>
        <ul className={s.ruta}>
          <li><IconoPanel tipo="tienda" size={18}/><div><b>Recoger en</b><span>{o.recojo}</span></div></li>
          <li><IconoPanel tipo="pin" size={18}/><div><b>Entregar {o.zona ? "en " + o.zona : ""}</b><span>{o.distanciaM != null && (o.distanciaM / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km · "}{o.franja}</span></div></li>
        </ul>
        <div className={s.division}><span>{o.estadoPago === "confirmado" ? "Ya pagado · no cobras" : "Cobras (" + ETIQUETA_MEDIO_PAGO[o.medioPago] + ")"}</span>
          <strong>{soles(o.estadoPago === "confirmado" ? 0 : o.cobrarCentimos)}</strong></div>
        <p className={s.aux}>La dirección exacta y el contacto se muestran al aceptar.</p>
        {rechazando === o.id ? <form className={s.confirmar} onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void responder(o, "rechazar", String(new FormData(e.currentTarget).get("motivo") ?? "").trim()); }}>
          <label>Motivo (opcional)<select name="motivo" defaultValue=""><option value="">Sin motivo</option><option>Estoy lejos</option><option>Ya llevo otro pedido</option><option>Problema con el vehículo</option></select></label>
          <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar rechazo</button>
            <button type="button" className={s.secundario} onClick={() => setRechazando(null)}>Volver</button></div></form>
          : <div className={`${s.botones} ${s.accionesGrandes}`}>
            <button className={s.primario} disabled={ocupado || resta <= 0} onClick={() => void responder(o, "aceptar")}>Aceptar {o.tipo === "viaje" ? "viaje" : "envío"}</button>
            <button className={s.secundario} disabled={ocupado} onClick={() => setRechazando(o.id)}>Rechazar</button></div>}
      </article>;
    }) : <p className={s.vacio}>{disponible ? "Esperando ofertas. Te avisaremos con vibración y una tarjeta aquí." : "Activa «Disponible» para recibir ofertas."}</p>}
  </section>;
}

export function CambioClave({ alListo }: { alListo: () => void }) {
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("nueva") !== f.get("repite")) { setError("Las dos claves nuevas no coinciden."); return; }
    setOcupado(true); setError("");
    try { await operacion("clave", "POST", { actual: f.get("actual"), nueva: f.get("nueva") }); alListo(); }
    catch (err) { setError(err instanceof Error ? err.message : "No se pudo cambiar la clave."); }
    finally { setOcupado(false); }
  }
  return <section className={s.login} aria-labelledby="titulo-clave">
    <div className={s.loginIntro}><h1 id="titulo-clave">Crea tu clave</h1><p>Entraste con la clave temporal que te dio tu despachador. Elige una propia para empezar a recibir viajes.</p></div>
    <form onSubmit={enviar} className={s.formulario}>
      <label>Clave temporal<input name="actual" type="password" required autoComplete="current-password"/></label>
      <label>Clave nueva<input name="nueva" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
      <label>Repite la clave nueva<input name="repite" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
      <p className={s.aux}>De 12 a 128 caracteres, con letras y números o símbolos.</p>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <button className={s.primario} disabled={ocupado}>Guardar clave</button>
    </form>
  </section>;
}

// 030 · Soltar un viaje aceptado, solo antes de recogerlo (como en las grandes apps). El pedido no se cancela: vuelve a
// ofrecerse con prioridad a otro repartidor y se avisa al local. No se cobra nada de ese viaje.
const MOTIVOS_SOLTAR = [["moto_averiada", "Vehículo averiado"], ["accidente", "Accidente"], ["demora_local", "Demora en el local"], ["otro", "Otro motivo"]] as const;
export function SoltarViaje({ tipo, referencia, alCambiar }: { tipo: "viajes" | "envios"; referencia: string; alCambiar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  async function soltar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setOcupado(true); setMensaje("");
    try {
      await operacion(tipo + "/" + encodeURIComponent(referencia) + "/soltar", "POST",
        { motivo: String(datos.get("motivo")), ...(String(datos.get("nota") ?? "").trim() ? { nota: String(datos.get("nota")).trim() } : {}) });
      setAbierto(false); alCambiar();
    } catch (err) { setMensaje(err instanceof Error ? err.message : "No se pudo soltar el viaje."); }
    finally { setOcupado(false); }
  }
  if (!abierto) return <div className={s.botones}><button type="button" className={s.secundario} onClick={() => setAbierto(true)}>Soltar viaje</button></div>;
  return <form className={s.confirmar} onSubmit={soltar} aria-label={"Soltar " + referencia}>
    <p className={s.aux}>Solo antes de recoger. El pedido sigue en pie y pasa a otro repartidor; no cobras este viaje. Tu despachador ve cuántos viajes sueltas.</p>
    <label>Motivo<select name="motivo" required value={motivo} onChange={e => setMotivo(e.target.value)}>
      <option value="" disabled>Elige el motivo</option>
      {MOTIVOS_SOLTAR.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    {motivo === "otro" && <label>Qué pasó<input name="nota" required maxLength={300}/></label>}
    {mensaje && <p role="alert" className={s.aux}>{mensaje}</p>}
    <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar y soltar</button>
      <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Volver</button></div>
  </form>;
}

/** 030 · Después del recojo el repartidor no cancela: su despachador registra la incidencia y reasigna. */
export function AyudaEnCamino() {
  return <p className={s.aux}>¿Un problema en el camino? Avisa a tu despachador: él registra la incidencia y pasa el pedido a otro repartidor.</p>;
}
