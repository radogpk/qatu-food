"use client";

import { createContext, useCallback, useContext, useEffect, useState, type FormEvent } from "react";
import { soles } from "../../gestion/modelo";
import s from "../gestion/panel.module.css";
import { operacion } from "./portal";
import { LiquidacionOperador, ReglasDelOperador } from "./liquidacion";

// 029 · Despacho del operador aliado: repartidores con cuenta propia, su estado, alta / suspensión / baja,
// asignación manual, plazo de las ofertas y rendición diaria del efectivo de cada repartidor.

export type Repartidor = { id: string; usuario: string | null; nombre: string; celular: string | null; vehiculo: string; placa: string | null;
  documento: string | null; cuenta: "activo" | "suspendido" | "baja"; capacidad: number; zona: string | null; enTurno: boolean; carga: number;
  ofertasPendientes: number; estado: "disponible" | "no disponible" | "en viaje" | "suspendido" | "baja"; debeCambiarClave: boolean;
  // 030
  tasaAceptacion: number | null; tasaSoltados: number | null; soltadosHoy: number; umbralSoltados: number; alertaSoltados: boolean;
  saldoEfectivoCentimos: number; limiteEfectivoCentimos: number | null; topeEfectivo: boolean };
export type Reglas = { plazoS: number; limiteEfectivoCentimos: number | null; sinEfectivoDesde: string | null; sinEfectivoHasta: string | null;
  umbralSoltados: number; sinEfectivoAhora: boolean };
type Cuadre = { id: string | null; nombre: string; viajes: number; envios: number; gananciaCentimos: number; efectivoCentimos: number; aRendirCentimos: number;
  recibidoCentimos: number | null; cerradoPor: string | null; nota: string | null };

const Contexto = createContext<{ repartidores: Repartidor[]; recargar: () => Promise<void> } | null>(null);
export const RepartidoresProveedor = Contexto.Provider;
export const useRepartidoresDespacho = () => useContext(Contexto);

export function useRepartidores(activo: boolean) {
  const [repartidores, setRepartidores] = useState<Repartidor[]>([]);
  const [plazoS, setPlazoS] = useState(60);
  const [reglas, setReglas] = useState<Reglas | null>(null);
  const recargar = useCallback(async () => {
    if (!activo) return;
    const r = await operacion<{ repartidores: Repartidor[]; plazoS: number; reglas: Reglas }>("repartidores");
    setRepartidores(r.repartidores); setPlazoS(r.plazoS); setReglas(r.reglas);
  }, [activo]);
  useEffect(() => {
    if (!activo) return;
    void recargar().catch(() => undefined);
    const id = setInterval(() => { if (!document.hidden) void recargar().catch(() => undefined); }, 10_000);
    return () => clearInterval(id);
  }, [activo, recargar]);
  return { repartidores, plazoS, reglas, recargar };
}

const desde = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return min < 1 ? "hace un momento" : "hace " + min + " min";
};

/** Quién tiene el viaje ahora y, para el despachador, la asignación manual. */
export function AsignacionViaje({ tipo, referencia, estado, repartidor, ofrecidoA, sinRepartidorDesde, alCambiar }: { tipo: "viajes" | "envios";
  referencia: string; estado: string; repartidor?: string | null; ofrecidoA?: string | null; sinRepartidorDesde?: string | null; alCambiar: () => void }) {
  const ctx = useRepartidoresDespacho();
  const [elegido, setElegido] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  if (!ctx || !ctx.repartidores.some(r => r.cuenta !== "baja")) return null;
  const nombre = (id?: string | null) => ctx.repartidores.find(r => r.id === id)?.nombre ?? "otro repartidor";
  const activos = ctx.repartidores.filter(r => r.cuenta === "activo");
  const asignable = estado === "solicitado" || estado === "aceptado";
  const enCamino = (estado === "retirado" || estado === "recogido") && !!repartidor;
  async function asignar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!elegido) return;
    setOcupado(true); setMensaje("");
    try {
      await operacion(tipo + "/" + encodeURIComponent(referencia) + "/asignar", "POST", { repartidor: elegido });
      setMensaje("Asignado a " + nombre(elegido) + "."); setElegido("");
      alCambiar(); await ctx!.recargar();
    } catch (err) { setMensaje(err instanceof Error ? err.message : "No se pudo asignar."); }
    finally { setOcupado(false); }
  }
  return <div className={s.asignacion}>
    {estado === "solicitado" && sinRepartidorDesde
      ? <p role="alert" className={s.alertaSuave}><b>Sin repartidor</b> {desde(sinRepartidorDesde)}: nadie aceptó o no hay nadie disponible. Asígnalo a mano.</p>
      : estado === "solicitado" && ofrecidoA ? <p className={s.aux}>Ofrecido a <b>{nombre(ofrecidoA)}</b>, esperando respuesta.</p>
        : repartidor ? <p className={s.aux}>Repartidor: <b>{nombre(repartidor)}</b></p> : null}
    {asignable && <form onSubmit={asignar} className={s.asignarForm} aria-label={"Asignar " + referencia}>
      <label>{repartidor ? "Reasignar a" : "Asignar a"}<select value={elegido} onChange={e => setElegido(e.target.value)} required>
        <option value="">Elige un repartidor</option>
        {activos.filter(r => r.id !== repartidor).map(r => <option key={r.id} value={r.id} disabled={r.carga >= r.capacidad}>
          {r.nombre} · {r.estado}{r.carga >= r.capacidad ? " (sin cupo)" : ""}</option>)}
      </select></label>
      <button className={s.secundario} disabled={ocupado || !elegido}>Asignar</button>
    </form>}
    {enCamino && <ReasignarEnCamino tipo={tipo} referencia={referencia} repartidor={repartidor!} activos={activos} nombre={nombre}
      alHecho={m => { setMensaje(m); alCambiar(); void ctx.recargar(); }}/>}
    {mensaje && <p role="status" className={s.aux}>{mensaje}</p>}
  </div>;
}

const MOTIVOS = [["moto_averiada", "Vehículo averiado"], ["accidente", "Accidente"], ["demora_local", "Demora en el local"], ["otro", "Otro motivo"]] as const;
/** 030 · Incidencia en el camino: solo el despachador reasigna y decide quién cobra el viaje. */
function ReasignarEnCamino({ tipo, referencia, repartidor, activos, nombre, alHecho }: { tipo: "viajes" | "envios"; referencia: string; repartidor: string;
  activos: Repartidor[]; nombre: (id?: string | null) => string; alHecho: (m: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError("");
    try {
      await operacion(tipo + "/" + encodeURIComponent(referencia) + "/asignar", "POST", { repartidor: f.get("repartidor"), motivo: f.get("motivo"),
        pago: f.get("pago"), ...(String(f.get("nota") ?? "").trim() ? { nota: String(f.get("nota")).trim() } : {}) });
      setAbierto(false); alHecho("Incidencia registrada: ahora lo lleva " + nombre(String(f.get("repartidor"))) + ".");
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo reasignar."); }
  }
  if (!abierto) return <button type="button" className={s.secundario} onClick={() => setAbierto(true)}>Reasignar por incidencia</button>;
  return <form className={s.confirmar} onSubmit={enviar} aria-label={"Incidencia de " + referencia}>
    <p className={s.aux}>El pedido ya fue recogido por {nombre(repartidor)}. Quien lo entregue cobra el efectivo; tú decides quién gana el viaje.</p>
    <label>Motivo<select name="motivo" required value={motivo} onChange={e => setMotivo(e.target.value)}><option value="" disabled>Elige el motivo</option>
      {MOTIVOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    {motivo === "otro" && <label>Qué pasó<input name="nota" required maxLength={300}/></label>}
    <label>Lo lleva ahora<select name="repartidor" required defaultValue=""><option value="" disabled>Elige un repartidor</option>
      {activos.filter(r => r.id !== repartidor).map(r => <option key={r.id} value={r.id} disabled={r.carga >= r.capacidad}>{r.nombre} · {r.estado}{r.carga >= r.capacidad ? " (sin cupo)" : ""}</option>)}</select></label>
    <fieldset className={s.opciones}><legend>¿Quién gana este viaje?</legend>
      <label className={s.check}><input type="radio" name="pago" value="nuevo" required defaultChecked/> Quien lo entrega</label>
      <label className={s.check}><input type="radio" name="pago" value="anterior"/> {nombre(repartidor)}, que lo recogió</label></fieldset>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.botones}><button className={s.primario}>Registrar y reasignar</button>
      <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Volver</button></div>
  </form>;
}

const ETIQUETA_ESTADO: Record<Repartidor["estado"], string> = { disponible: "Disponible", "no disponible": "No disponible", "en viaje": "En viaje",
  suspendido: "Suspendido", baja: "De baja" };

function FichaRepartidor({ r, alCambiar }: { r: Repartidor; alCambiar: () => Promise<void> }) {
  const [accion, setAccion] = useState<"" | "suspender" | "baja">("");
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function hacer(datos: Record<string, unknown>) {
    setOcupado(true); setMensaje("");
    try { await operacion("repartidores/" + r.id, "POST", datos); setAccion(""); await alCambiar(); }
    catch (e) { setMensaje(e instanceof Error ? e.message : "No se pudo completar la acción."); }
    finally { setOcupado(false); }
  }
  return <li className={s.ficha} data-estado={r.estado} aria-label={"Repartidor " + r.nombre}>
    <div className={s.fila}><div><b>{r.nombre}</b><p className={s.aux}>{r.vehiculo}{r.placa && " · " + r.placa} · {r.usuario ?? "sin acceso"}</p></div>
      <span className={s.chipEstado} data-estado={r.estado}>{ETIQUETA_ESTADO[r.estado]}</span></div>
    {r.cuenta !== "baja" && <p className={s.aux}>Celular {r.celular} · {r.documento ? "Doc. " + r.documento : ""} · {r.carga}/{r.capacidad} viaje{r.capacidad > 1 ? "s" : ""} a la vez
      {r.ofertasPendientes > 0 && " · oferta pendiente"}{r.debeCambiarClave && " · aún no cambia su clave temporal"}</p>}
    {r.cuenta !== "baja" && <dl className={s.mini} aria-label={"Indicadores de " + r.nombre}>
      <div><dt>Aceptación (7 días)</dt><dd>{r.tasaAceptacion === null ? "—" : r.tasaAceptacion + "%"}</dd></div>
      <div><dt>Soltados hoy</dt><dd>{r.soltadosHoy}{r.tasaSoltados !== null ? " · " + r.tasaSoltados + "% en 7 días" : ""}</dd></div>
      <div><dt>Efectivo en mano</dt><dd>{soles(r.saldoEfectivoCentimos)}{r.limiteEfectivoCentimos !== null ? " de " + soles(r.limiteEfectivoCentimos) : ""}</dd></div></dl>}
    {r.alertaSoltados && <p role="alert" className={s.alertaSuave}><b>Soltó {r.soltadosHoy} viajes hoy</b> · conversa con {r.nombre.split(" ")[0]}. No hay castigo automático.</p>}
    {r.topeEfectivo && <p role="alert" className={s.alertaSuave}><b>Llegó al tope de efectivo</b> · no recibe pedidos en efectivo hasta rendir; sí Yape, Plin y pagados.</p>}
    {r.cuenta !== "baja" && <div className={s.botones}>
      {r.cuenta === "activo" ? <button className={s.secundario} disabled={ocupado} onClick={() => setAccion("suspender")}>Suspender</button>
        : <button className={s.secundario} disabled={ocupado} onClick={() => void hacer({ accion: "reactivar" })}>Reactivar</button>}
      <label className={s.enLinea}>Capacidad<select value={r.capacidad} disabled={ocupado} onChange={e => void hacer({ accion: "capacidad", capacidad: Number(e.target.value) })}>
        {[1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <button className={s.secundario} disabled={ocupado} onClick={() => setAccion("baja")}>Dar de baja</button></div>}
    {accion && <form className={s.confirmar} onSubmit={e => { e.preventDefault(); void hacer({ accion, motivo: String(new FormData(e.currentTarget).get("motivo") ?? "").trim() }); }}>
      {accion === "baja" && <p className={s.aux}>La baja es definitiva: se borran su acceso, celular, documento y placa. Su nombre queda en el historial de entregas.</p>}
      <label>Motivo<input name="motivo" required maxLength={300}/></label>
      <div className={s.botones}><button className={s.primario} disabled={ocupado}>{accion === "baja" ? "Confirmar baja" : "Confirmar suspensión"}</button>
        <button type="button" className={s.secundario} onClick={() => setAccion("")}>Volver</button></div></form>}
    {mensaje && <p role="alert" className={s.error}>{mensaje}</p>}
  </li>;
}

function AltaRepartidor({ alCrear }: { alCrear: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [vehiculo, setVehiculo] = useState("moto");
  const [resultado, setResultado] = useState<{ usuario: string; claveTemporal: string } | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setOcupado(true); setError("");
    try {
      const r = await operacion<{ usuario: string; claveTemporal: string }>("repartidores", "POST", { nombre: f.nombre, usuario: f.usuario, celular: f.celular,
        vehiculo, placa: f.placa || null, tipoDocumento: f.tipoDocumento, documento: f.documento, capacidad: Number(f.capacidad) });
      setResultado(r); setAbierto(false); await alCrear();
    } catch (err) { setError(err instanceof Error ? err.message : "No se pudo dar de alta."); }
    finally { setOcupado(false); }
  }
  return <div>
    {resultado && <div role="status" className={s.aviso}><p>Cuenta creada: usuario <b>{resultado.usuario}</b> · clave temporal <code>{resultado.claveTemporal}</code></p>
      <p className={s.aux}>Entrégala en persona. Solo se muestra esta vez y deberá cambiarla al entrar.</p>
      <button className={s.secundario} onClick={() => setResultado(null)}>Ya la entregué</button></div>}
    {!abierto ? <button className={s.primario} onClick={() => { setAbierto(true); setResultado(null); }}>Dar de alta un repartidor</button>
      : <form className={s.formulario} onSubmit={enviar} aria-label="Alta de repartidor">
        <p className={s.aux}>Solo los datos necesarios para operar (Ley 29733). El comprador nunca ve el celular ni el documento del repartidor.</p>
        <label>Nombre y apellido<input name="nombre" required minLength={2} maxLength={80} autoComplete="off"/></label>
        <label>Usuario<input name="usuario" required pattern="[a-z0-9][a-z0-9._\-]{2,39}" autoCapitalize="none" autoComplete="off"/></label>
        <label>Celular<input name="celular" required inputMode="numeric" pattern="9[0-9]{8}" autoComplete="off"/></label>
        <label>Vehículo<select name="vehiculo" value={vehiculo} onChange={e => setVehiculo(e.target.value)}>
          <option value="moto">Moto</option><option value="bicicleta">Bicicleta</option><option value="auto">Auto</option><option value="a pie">A pie</option></select></label>
        {(vehiculo === "moto" || vehiculo === "auto") && <label>Placa<input name="placa" required maxLength={10} autoCapitalize="characters" autoComplete="off"/></label>}
        <label>Documento<select name="tipoDocumento" defaultValue="DNI"><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option></select></label>
        <label>Número de documento<input name="documento" required maxLength={12} autoComplete="off"/></label>
        <label>Viajes a la vez<select name="capacidad" defaultValue="1"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label>
        {error && <p role="alert" className={s.error}>{error}</p>}
        <div className={s.botones}><button className={s.primario} disabled={ocupado}>Crear cuenta</button>
          <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Cancelar</button></div>
      </form>}
  </div>;
}

function RendicionDelDia({ alCerrar }: { alCerrar?: () => void }) {
  const [cuadre, setCuadre] = useState<{ fecha: string; repartidores: Cuadre[] } | null>(null);
  const [mensaje, setMensaje] = useState("");
  const cargar = useCallback(async () => { setCuadre(await operacion("cuadre")); }, []);
  useEffect(() => { void cargar().catch(() => undefined); }, [cargar]);
  async function cerrar(e: FormEvent<HTMLFormElement>, c: Cuadre) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const recibido = Math.round(Number(String(f.get("recibido")).replace(",", ".")) * 100);
    try {
      await operacion("cuadre", "POST", { repartidor: c.id, fecha: cuadre!.fecha, recibidoCentimos: recibido, nota: String(f.get("nota") ?? "").trim() || null });
      setMensaje("Rendición de " + c.nombre + " registrada."); await cargar(); alCerrar?.();
    } catch (err) { setMensaje(err instanceof Error ? err.message : "No se pudo registrar."); }
  }
  if (!cuadre) return null;
  const filas = cuadre.repartidores.filter(c => c.id && (c.viajes > 0 || c.envios > 0 || c.recibidoCentimos !== null));
  return <section aria-labelledby="titulo-rendicion" className={s.bloque}>
    <div className={s.titulo}><h2 id="titulo-rendicion">Rendición de hoy</h2></div>
    <p className={s.aux}>Cada repartidor cobra el efectivo (pedidos en efectivo: productos + envío; Envíos en efectivo), se queda con lo que ganó hoy y te rinde el resto. Si ganó más de lo que cobró, el despacho le paga la diferencia.</p>
    {mensaje && <p role="status" className={s.aux}>{mensaje}</p>}
    {filas.length ? <ul className={s.listaFichas}>{filas.map(c => <li key={c.id} className={s.ficha} aria-label={"Rendición de " + c.nombre}>
      <div className={s.fila}><b>{c.nombre}</b><span>{c.viajes} {c.viajes === 1 ? "viaje" : "viajes"} · {c.envios} {c.envios === 1 ? "envío" : "envíos"}</span></div>
      <dl className={s.mini}><div><dt>Cobró en efectivo</dt><dd>{soles(c.efectivoCentimos)}</dd></div><div><dt>Ganó (se lo queda)</dt><dd>{soles(c.gananciaCentimos)}</dd></div>
        <div><dt>{c.aRendirCentimos >= 0 ? "A rendir" : "Le pagas"}</dt><dd>{soles(Math.abs(c.aRendirCentimos))}</dd></div>
        {c.recibidoCentimos !== null && <div><dt>Recibido</dt><dd>{soles(c.recibidoCentimos)}</dd></div>}</dl>
      {c.recibidoCentimos === null ? <form className={s.asignarForm} onSubmit={e => void cerrar(e, c)}>
        <label>Recibí (S/)<input name="recibido" inputMode="decimal" required defaultValue={(Math.max(0, c.aRendirCentimos) / 100).toFixed(2)} pattern="[0-9]+([.,][0-9]{1,2})?"/></label>
        <label>Nota<input name="nota" maxLength={300} placeholder="Solo si hay diferencia"/></label>
        <button className={s.secundario}>Registrar rendición</button></form>
        : <p className={s.aux}>Cerrado por {c.cerradoPor}{c.nota && " · " + c.nota}</p>}
    </li>)}</ul> : <p className={s.vacio}>Aún no hay entregas de repartidores hoy.</p>}
  </section>;
}

export function PanelDespacho({ repartidores, plazoS, reglas, recargar }: { repartidores: Repartidor[]; plazoS: number; reglas: Reglas | null; recargar: () => Promise<void> }) {
  const [version, setVersion] = useState(0);
  const vigentes = repartidores.filter(r => r.cuenta !== "baja"), bajas = repartidores.filter(r => r.cuenta === "baja");
  const cuenta = (e: Repartidor["estado"]) => vigentes.filter(r => r.estado === e).length;
  return <section id="equipo" aria-labelledby="titulo-equipo" className={s.bloque}>
    <div className={s.titulo}><h2 id="titulo-equipo">Repartidores</h2></div>
    <dl className={s.kpis} aria-label="Estado del equipo">
      <div data-tono="hoja"><dt>Disponibles</dt><dd>{cuenta("disponible")}</dd></div>
      <div data-tono="ocre"><dt>En viaje</dt><dd>{cuenta("en viaje")}</dd></div>
      <div><dt>No disponibles</dt><dd>{cuenta("no disponible")}</dd></div>
      <div><dt>Suspendidos</dt><dd>{cuenta("suspendido")}</dd></div>
    </dl>
    <p className={s.aux}>Cada viaje se ofrece al repartidor disponible más cercano (o de su zona), con menos carga y que más espera. Tiene {plazoS} segundos para responder;
      si rechaza o no responde, pasa al siguiente. Si nadie acepta, verás la alerta «Sin repartidor» y el local también.</p>
    {reglas ? <ReglasDelOperador reglas={reglas} recargar={recargar}/> : null}
    <AltaRepartidor alCrear={recargar}/>
    {vigentes.length ? <ul className={s.listaFichas}>{vigentes.map(r => <FichaRepartidor key={r.id} r={r} alCambiar={recargar}/>)}</ul>
      : <p className={s.vacio}>Aún no hay repartidores. Mientras tanto, tú aceptas y llevas los viajes desde este portal.</p>}
    {bajas.length > 0 && <details><summary>De baja ({bajas.length})</summary><ul className={s.listaFichas}>{bajas.map(r => <FichaRepartidor key={r.id} r={r} alCambiar={recargar}/>)}</ul></details>}
    <RendicionDelDia alCerrar={() => setVersion(v => v + 1)}/>
    <LiquidacionOperador version={version}/>
  </section>;
}
