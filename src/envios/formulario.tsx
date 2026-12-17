"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { recorridoM, type Punto } from "../lib/geo";
import { BuscadorDireccion } from "../mapa/BuscadorDireccion";
import { MapaReal, type MarcadorMapa } from "../mapa/MapaReal";
import { Icono, Marco, soles } from "../webs/identidad";
import { MARCA } from "../marca";
import s from "../compra/entrega.module.css";
import "./envios.css";

type Condiciones = {
  activa: boolean; enTurno?: boolean; provisional: boolean; baseCentimos: number; incluidosM: number; porKmCentimos: number; minimoCentimos: number; maxM: number;
  tamanos: { clave: string; nombre: string; detalle: string; recargoCentimos: number }[]; prohibidos: string[];
};
type Cotizacion = { distanciaM: number; duracionMin?: number; polilinea?: [number, number][]; baseCentimos: number; kmAdicionales: number; porKmCentimos: number; recargoTamanoCentimos: number;
  minimoCentimos: number; totalCentimos: number; provisional: boolean };

const PLAZA = { lat: -13.1604, lng: -74.2257 };
// Referencias aproximadas para orientarse (alternativa accesible sin puntero).
const BARRIOS: [string, number, number][] = [["Carmen Alto", -13.1755, -74.2265], ["San Juan Bautista", -13.1720, -74.2135], ["Jesús Nazareno", -13.1470, -74.2195],
  ["Andrés A. Cáceres", -13.1555, -74.2080], ["Belén", -13.1640, -74.2310], ["Magdalena", -13.1528, -74.2275], ["Santa Ana", -13.1672, -74.2262]];
const LUGARES: [string, number, number][] = [["Centro (Plaza de Armas)", -13.1604, -74.2257], ...BARRIOS];
const km = (m: number) => (m / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 }) + " km";
const nuevoIntento = () => crypto.randomUUID();

export function SolicitarEnvio() {
  const [cond, setCond] = useState<Condiciones | null>(null);
  const [error, setError] = useState("");
  const [marcando, setMarcando] = useState<"origen" | "destino">("origen");
  const [origen, setOrigen] = useState<Punto | null>(null);
  const [destino, setDestino] = useState<Punto | null>(null);
  const [barrioOrigen, setBarrioOrigen] = useState("");
  const [barrioDestino, setBarrioDestino] = useState("");
  const [tamano, setTamano] = useState("pequeno");
  const [medio, setMedio] = useState("efectivo");
  const [cotizacion, setCotizacion] = useState<Cotizacion | null>(null);
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const intento = useRef("");

  useEffect(() => {
    fetch("/api/v1/envios", { cache: "no-store" }).then(r => r.ok ? r.json() : Promise.reject())
      .then(setCond).catch(() => setError("No se pudo cargar Envíos. Vuelve a intentarlo."));
  }, []);
  useEffect(() => {
    setCotizacion(null);
    if (!origen || !destino) return;
    let activo = true;
    const reloj = setTimeout(async () => {
      const r = await fetch("/api/v1/envios/cotizacion", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ origen, destino, tamano }) }).catch(() => null);
      const d = r ? await r.json().catch(() => null) : null;
      if (!activo) return;
      if (r?.ok) { setCotizacion(d); setAviso(""); } else setAviso(d?.error ?? "No se pudo cotizar el envío.");
    }, 250);
    return () => { activo = false; clearTimeout(reloj); };
  }, [origen, destino, tamano]);

  function marcar(p: Punto) {
    intento.current = "";
    if (marcando === "origen") { setOrigen(p); setBarrioOrigen(""); if (!destino) setMarcando("destino"); } else { setDestino(p); setBarrioDestino(""); }
  }
  /** Alternativa sin puntero al mapa: el centro del barrio elegido. */
  function elegirBarrio(esOrigen: boolean, nombre: string) {
    const b = LUGARES.find(([n]) => n === nombre);
    intento.current = "";
    if (esOrigen) { setBarrioOrigen(nombre); setOrigen(b ? { lat: b[1], lng: b[2] } : null); if (b && !destino) setMarcando("destino"); }
    else { setBarrioDestino(nombre); setDestino(b ? { lat: b[1], lng: b[2] } : null); }
  }
  const marcadores = useMemo<MarcadorMapa[]>(() => {
    const lista: MarcadorMapa[] = [];
    if (origen) lista.push({ id: "origen", punto: origen, tipo: "origen", etiqueta: "Recojo" });
    if (destino) lista.push({ id: "destino", punto: destino, tipo: "destino", etiqueta: "Entrega" });
    return lista;
  }, [origen, destino]);
  function miUbicacion() {
    if (!("geolocation" in navigator)) { setAviso("Este navegador no comparte la ubicación. Marca el punto en el croquis."); return; }
    setAviso("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(
      p => { setAviso(""); marcar({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }); },
      () => setAviso("No se pudo obtener tu ubicación. Marca el punto en el croquis."), { enableHighAccuracy: true, timeout: 10_000 });
  }
  async function enviar(form: HTMLFormElement) {
    const f = new FormData(form);
    if (!origen || !destino || !cotizacion) { setAviso("Marca el recojo y la entrega en el croquis o elige sus barrios para ver el precio."); return; }
    if (!intento.current) intento.current = nuevoIntento();
    const pagaCon = String(f.get("pagaCon") ?? "").trim().replace(",", ".");
    setEnviando(true); setAviso("");
    try {
      const r = await fetch("/api/v1/envios", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        intento: intento.current, remitente: f.get("remitente"), contactoRemitente: f.get("contactoRemitente"), direccionOrigen: f.get("direccionOrigen"), origen,
        destinatario: f.get("destinatario"), contactoDestinatario: f.get("contactoDestinatario"), direccionDestino: f.get("direccionDestino"), destino,
        descripcion: f.get("descripcion"), tamano, medioPago: medio, pagaConCentimos: medio === "efectivo" && pagaCon ? Math.round(Number(pagaCon) * 100) : null,
        declaraPermitido: f.get("declara") === "on", totalCentimos: cotizacion.totalCentimos }) });
      const d = await r.json();
      if (!r.ok) {
        if (d.code === "TARIFA_CAMBIO" && typeof d.totalCentimos === "number") setCotizacion({ ...cotizacion, totalCentimos: d.totalCentimos });
        if (d.code !== "INTENTO_USADO") intento.current = "";
        setAviso(d.error ?? "No se pudo registrar el envío."); return;
      }
      try {
        const guardados = JSON.parse(localStorage.getItem("qatu-envios") ?? "[]");
        localStorage.setItem("qatu-envios", JSON.stringify([{ referencia: d.referencia, token: d.seguimiento }, ...guardados].slice(0, 10)));
      } catch { /* sin almacenamiento local */ }
      location.assign("/envios/seguimiento/" + d.seguimiento);
    } catch { setAviso("No se pudo registrar el envío. Revisa tu conexión."); }
    finally { setEnviando(false); }
  }

  const distancia = cotizacion?.distanciaM ?? (origen && destino ? recorridoM(origen, destino) : null);
  return <Marco><main id="principal" className="ayp-limite qf-envios">
    <a className="ayp-enlace ayp-atras" href="/"><Icono tipo="volver" size={17}/> Volver al inicio</a>
    <h1>Envíos</h1>
    <p className="qf-envios-lema">Un repartidor de {MARCA.nombre} recoge tu paquete y lo lleva a otra dirección de Huamanga. Pagas por distancia.</p>
    {error && <div className="ayp-aviso" role="alert">{error}</div>}
    {!cond && !error && <p role="status">Cargando Envíos…</p>}
    {cond && !cond.activa && <div className="ayp-aviso" role="status">Envíos está pausado por ahora. Vuelve a intentarlo más tarde.</div>}
    {cond && cond.activa && cond.enTurno === false && <div className="ayp-aviso" role="status">Ahora no hay repartidores en turno. Puedes preparar tu envío; al pedirlo te avisaremos si sigue sin haber uno disponible.</div>}
    {cond && cond.activa && <form className="ayp-formulario qf-envios-form" aria-label="Solicitar un envío" onSubmit={e => { e.preventDefault(); void enviar(e.currentTarget); }}>
      {cond.provisional && <p className="qf-provisional" role="note"><b>Tarifa provisional.</b> {soles(cond.baseCentimos)} incluye {km(cond.incluidosM)};
        luego {soles(cond.porKmCentimos)} por km (mínimo {soles(cond.minimoCentimos)}, hasta {km(cond.maxM)}). Puede cambiar antes del lanzamiento.</p>}

      <fieldset className={s.ubicacion}>
        <legend>1. Recojo y entrega</legend>
        <div className="qf-alterna" role="group" aria-label="Qué punto marcas en el mapa">
          <button type="button" aria-pressed={marcando === "origen"} onClick={() => setMarcando("origen")}>Recojo {origen ? "✓" : ""}</button>
          <button type="button" aria-pressed={marcando === "destino"} onClick={() => setMarcando("destino")}>Entrega {destino ? "✓" : ""}</button>
        </div>
        <BuscadorDireccion
          etiqueta={`Buscar ${marcando === "origen" ? "punto de recojo" : "punto de entrega"}`}
          alElegir={l => marcar(l.punto)}
        />
        <MapaReal
          centro={marcando === "origen" ? (origen ?? PLAZA) : (destino ?? origen ?? PLAZA)}
          marcadores={marcadores}
          ruta={cotizacion?.polilinea ?? null}
          alClic={marcar}
          alto={240}
          etiqueta={`Mapa de Huamanga. Toca para marcar el punto de ${marcando === "origen" ? "recojo" : "entrega"}.`}
        />
        <button type="button" className="ayp-boton secundaria" onClick={miUbicacion}>Usar mi ubicación como {marcando === "origen" ? "recojo" : "entrega"}</button>
        <div className="qf-barrios">
          <label>Barrio de recojo<select value={barrioOrigen} onChange={e => elegirBarrio(true, e.target.value)}>
            <option value="">{origen && !barrioOrigen ? "En el mapa" : "Elige un barrio"}</option>{LUGARES.map(([n]) => <option key={n}>{n}</option>)}</select></label>
          <label>Barrio de entrega<select value={barrioDestino} onChange={e => elegirBarrio(false, e.target.value)}>
            <option value="">{destino && !barrioDestino ? "En el mapa" : "Elige un barrio"}</option>{LUGARES.map(([n]) => <option key={n}>{n}</option>)}</select></label>
        </div>
        {distancia !== null && <p className={s.estimado} data-testid="distancia-envio">Ruta por calles {km(distancia)}{cotizacion?.duracionMin ? ` (~${cotizacion.duracionMin} min)` : ""}</p>}
        <label>Dirección de recojo<input name="direccionOrigen" required minLength={4} maxLength={240} autoComplete="street-address" placeholder="Jr. Callao 123, Centro"/></label>
        <label>Dirección de entrega<input name="direccionDestino" required minLength={4} maxLength={240} placeholder="Av. Independencia 456"/></label>
      </fieldset>

      <fieldset className="qf-bloque">
        <legend>2. ¿Qué envías?</legend>
        <label>Descripción<input name="descripcion" required minLength={3} maxLength={160} placeholder="Llaves, documentos, un regalo…"/></label>
        <div className="qf-tamanos" role="radiogroup" aria-label="Tamaño del paquete">{cond.tamanos.map(t =>
          <label key={t.clave} className="qf-opcion"><input type="radio" name="tamano" value={t.clave} checked={tamano === t.clave} onChange={() => setTamano(t.clave)}/>
            <span><b>{t.nombre}{t.recargoCentimos ? <span className="qf-recargo"> +{soles(t.recargoCentimos)}</span> : null}</b><small>{t.detalle}</small></span></label>)}</div>
        <details className="qf-prohibidos" open><summary>No se envían</summary><ul>{cond.prohibidos.map(p => <li key={p}>{p}</li>)}</ul></details>
        <label className="qf-check"><input type="checkbox" name="declara" required/> Declaro que el paquete no contiene artículos prohibidos. El repartidor puede revisarlo y rechazarlo.</label>
      </fieldset>

      <fieldset className="qf-bloque">
        <legend>3. Contactos</legend>
        <label>Tu nombre<input name="remitente" required minLength={2} maxLength={80} autoComplete="name"/></label>
        <label>Tu teléfono<input name="contactoRemitente" required inputMode="tel" pattern="[+0-9][0-9 \-]{5,39}" autoComplete="tel"/></label>
        <label>Quién recibe<input name="destinatario" required minLength={2} maxLength={80}/></label>
        <label>Teléfono de quien recibe<input name="contactoDestinatario" required inputMode="tel" pattern="[+0-9][0-9 \-]{5,39}"/></label>
      </fieldset>

      <fieldset className="qf-bloque">
        <legend>4. Pago al repartidor cuando recoge</legend>
        <div className="qf-tamanos" role="radiogroup" aria-label="Medio de pago">{[["efectivo", "Efectivo"], ["yape", "Yape"], ["plin", "Plin"]].map(([v, n]) =>
          <label key={v} className="qf-opcion"><input type="radio" name="medio" value={v} checked={medio === v} onChange={() => setMedio(v)}/><span><b>{n}</b></span></label>)}</div>
        {medio === "efectivo" && <label>¿Con cuánto pagas? (opcional, S/)<input name="pagaCon" inputMode="decimal" placeholder="20"/></label>}
      </fieldset>

      <dl className="ayp-totales" aria-live="polite">
        {cotizacion ? <>
          <div><dt>Tarifa base (incluye {km(cond.incluidosM)})</dt><dd>{soles(cotizacion.baseCentimos)}</dd></div>
          {cotizacion.kmAdicionales > 0 && <div><dt>{cotizacion.kmAdicionales} km adicionales × {soles(cotizacion.porKmCentimos)}</dt><dd>{soles(cotizacion.kmAdicionales * cotizacion.porKmCentimos)}</dd></div>}
          {cotizacion.recargoTamanoCentimos > 0 && <div><dt>Tamaño</dt><dd>{soles(cotizacion.recargoTamanoCentimos)}</dd></div>}
          <div className="ayp-total" data-testid="total-envio"><dt>Total{cotizacion.provisional ? " (provisional)" : ""}</dt><dd>{soles(cotizacion.totalCentimos)}</dd></div>
        </> : <div><dt>Precio</dt><dd>Marca recojo y entrega</dd></div>}
      </dl>
      {aviso && <p className="ayp-aviso" role="alert">{aviso}</p>}
      <button className="ayp-boton principal" disabled={enviando || !cotizacion}>{enviando ? "Enviando…" : cotizacion ? `Pedir repartidor · ${soles(cotizacion.totalCentimos)}` : "Pedir repartidor"}</button>
    </form>}
  </main></Marco>;
}
