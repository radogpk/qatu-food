"use client";
import { MARCA } from '../../marca';
import { AvisosPush } from "../../avisos/push-cliente";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { nuevoIntento } from "../../compra/carrito";
import { fechaCorta } from "../../compra/entrega";
import { soles } from "../../gestion/modelo";
import { describirPago, ETIQUETA_MEDIO_PAGO, type MedioPago } from "../../lib/pagos";
import { ControlesAvisos, useAvisos } from "../../avisos/cliente";
import s from "../gestion/panel.module.css";
import { EnviosDelAliado } from "./envios";
import { IconoPanel } from "../gestion/iconos";
import { CroquisRuta } from "./croquis-ruta";
import { AsignacionViaje, PanelDespacho, RepartidoresProveedor, useRepartidores } from "./despacho";
import { AyudaEnCamino, CambioClave, OfertasRepartidor, SoltarViaje } from "./ofertas";
import { ChatPedido } from "../../soporte/ChatPedido";

type Viaje = { referencia: string; sede: string; comercio: string; origen: string; estado: string; estadoPedido: string; fecha: string;
  zona: string; franja: string; direccion: string | null; comprador: string | null; contacto: string | null; recojo: string; totalCentimos: number;
  medioPago?: MedioPago; pagaConCentimos?: number | null; vueltoCentimos?: number | null; estadoPago?: string | null;
  inicioRetiro: string; puedeRetirarAhora: boolean; destinoPunto?: { lat: number; lng: number } | null;
  recojoPunto?: { lat: number; lng: number } | null; gananciaCentimos?: number; solicitadoEn?: string;
  repartidor?: string | null; repartidorNombre?: string | null; ofrecidoA?: string | null; sinRepartidorDesde?: string | null };
type Sesion = { login: string; rol: "despachador" | "repartidor"; nombre: string; debeCambiarClave: boolean };
type Destino = "aceptado" | "rechazado" | "retirado" | "entregado" | "incidencia";
const acciones: Record<Destino, string> = { aceptado: "Aceptar viaje", rechazado: "Rechazar viaje", retirado: "Registrar retiro", entregado: "Registrar entrega", incidencia: "Informar incidencia" };
const terminal = (estado: string) => ["entregado", "rechazado", "incidencia", "cancelado"].includes(estado);

function transiciones(v: Viaje): Destino[] {
  if (v.estado === "solicitado") return ["aceptado", "rechazado"];
  if (v.estado === "aceptado") return v.estadoPedido === "listo" && v.puedeRetirarAhora ? ["retirado", "incidencia"] : ["incidencia"];
  return v.estado === "retirado" ? ["entregado", "incidencia"] : [];
}

class FalloOperador extends Error {
  constructor(readonly status: number, mensaje: string) { super(mensaje); }
}
export async function operacion<T>(ruta: string, method = "GET", datos?: Record<string, unknown>): Promise<T> {
  const respuesta = await fetch("/api/v1/operador/" + ruta, { method, cache: "no-store", credentials: "same-origin",
    headers: datos ? { "Content-Type": "application/json" } : undefined, body: datos ? JSON.stringify(datos) : undefined });
  const json = await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new FalloOperador(respuesta.status, json?.error ?? "No se pudo completar la operación del turno.");
  return json;
}

type Enviar = (ref: string, estado: Destino, motivo: string) => Promise<boolean>;

/** 017 · Comparte la ubicación del navegador mientras el viaje está aceptado o en camino (un punto cada 10 s como máximo). */
export function CompartirUbicacion({ referencia, recurso = "viajes" }: { referencia: string; recurso?: "viajes" | "envios" }) {
  const [activo, setActivo] = useState(false);
  const [estado, setEstado] = useState("");
  const ultimoEnvio = useRef(0);
  useEffect(() => {
    if (!activo) return;
    if (!("geolocation" in navigator)) { setEstado("Este navegador no comparte la ubicación."); setActivo(false); return; }
    const id = navigator.geolocation.watchPosition(async p => {
      if (Date.now() - ultimoEnvio.current < 10_000) return;
      ultimoEnvio.current = Date.now();
      try {
        await operacion(recurso + "/" + encodeURIComponent(referencia) + "/posicion", "POST",
          { lat: p.coords.latitude, lng: p.coords.longitude, precisionM: p.coords.accuracy ?? null });
        setEstado("Ubicación enviada a las " + new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) + ".");
      } catch (e) { setEstado(e instanceof Error ? e.message : "No se pudo enviar la ubicación."); }
    }, () => { setEstado("No se pudo obtener la ubicación. Revisa el permiso del navegador."); setActivo(false); },
    { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [activo, referencia, recurso]);
  return <div className={s.confirmar} aria-label={"Ubicación en vivo de " + referencia} role="group">
    <p className={s.aux}>{recurso === "envios" ? "El remitente verá tu último punto solo mientras llevas el paquete." : "El comprador verá tu último punto solo mientras el pedido está en camino."} Se borra 24 horas después de cerrar el viaje.</p>
    <button type="button" className={activo ? s.secundario : s.primario} aria-pressed={activo} onClick={() => { setActivo(a => !a); if (activo) setEstado("Dejaste de compartir tu ubicación."); }}>
      {activo ? "Dejar de compartir ubicación" : "Compartir mi ubicación"}</button>
    {estado && <p role="status" className={s.aux}>{estado}</p>}
  </div>;
}
const VENTANA_S = 60;
const PASOS = [["aceptado", "Aceptado"], ["retirado", "Recogido"], ["entregado", "Entregado"]] as const;
function Pasos({ estado }: { estado: string }) {
  const actual = PASOS.findIndex(([e]) => e === estado);
  return <ol className={s.pasos} aria-label="Avance del viaje">{PASOS.map(([e, nombre], i) =>
    <li key={e} data-hecho={i <= actual || undefined} aria-current={i === actual ? "step" : undefined}><i aria-hidden="true">{i < actual ? "✓" : i + 1}</i>{nombre}</li>)}</ol>;
}
/** 028 · Viaje entrante: cuenta regresiva orientativa para responder rápido; no rechaza solo, el viaje sigue disponible. */
function CuentaRegresiva({ desde, ahora }: { desde: number; ahora: number }) {
  const resta = Math.max(0, VENTANA_S - Math.floor((ahora - desde) / 1000));
  const r = 22, c = 2 * Math.PI * r;
  return <div className={s.cuentaAtras} role="timer" aria-label={resta ? "Responde en " + resta + " segundos" : "Sigue disponible"}>
    <svg viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r={r} className={s.anilloFondo}/>
      <circle cx="27" cy="27" r={r} className={s.anillo} strokeDasharray={c} strokeDashoffset={c * (1 - resta / VENTANA_S)}/></svg>
    <b aria-hidden="true">{resta || "¡Ya!"}</b>
  </div>;
}
function TarjetaDeViaje({ v, bloqueado, enviar, ahora, vistoEn, conEquipo, alCambiar, esRepartidor = false }: { v: Viaje; bloqueado: boolean; enviar: Enviar; ahora: number; vistoEn: number;
  conEquipo: boolean; alCambiar: () => void; esRepartidor?: boolean }) {
  const [pendiente, setPendiente] = useState<Destino | null>(null);
  // 030 · El repartidor no registra incidencias (no cancela pedidos): suelta antes del recojo o pide ayuda al despacho.
  const siguientes = transiciones(v).filter(a => !(esRepartidor && a === "incidencia"));
  async function confirmar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pendiente) return;
    const datos = new FormData(e.currentTarget);
    if (await enviar(v.referencia, pendiente, String(datos.get("motivo") ?? "").trim())) setPendiente(null);
  }
  const oferta = v.estado === "solicitado";
  const pagado = v.estadoPago === "confirmado";
  return <article className={s.pedido} data-oferta={oferta || undefined} data-estado={v.estado} aria-label={(oferta ? "Viaje entrante " : "Viaje ") + v.referencia}>
    {oferta && <div className={s.ofertaCabecera}><div><span className={s.insignia}><IconoPanel tipo="moto" size={16}/> Viaje entrante</span>
      <p className={s.ganancia}>{conEquipo ? "El repartidor gana" : "Ganas"} <b>{soles(v.gananciaCentimos ?? 0)}</b></p></div>{!conEquipo && <CuentaRegresiva desde={vistoEn} ahora={ahora}/>}</div>}
    <header className={s.fila}><div><h3>{v.referencia}</h3><p className={s.aux}>{v.comercio} · {v.sede}</p></div>
      <strong className={s.estado}>{v.estado}</strong></header>
    {!oferta && !terminal(v.estado) && <Pasos estado={v.estado}/>}
    {!terminal(v.estado) && <AsignacionViaje tipo="viajes" referencia={v.referencia} estado={v.estado} repartidor={v.repartidor} ofrecidoA={v.ofrecidoA}
      sinRepartidorDesde={v.sinRepartidorDesde} alCambiar={alCambiar}/>}
    <ul className={s.ruta}>
      <li><IconoPanel tipo="tienda" size={18}/><div><b>Recoger en</b><span>{v.recojo}</span></div></li>
      <li><IconoPanel tipo="pin" size={18}/><div><b>Entregar en {v.zona}</b><span>{v.direccion && <>{v.direccion} · </>}{fechaCorta(v.fecha)} · {v.franja}</span></div></li>
    </ul>
    {!oferta && <CroquisRuta recojo={v.recojoPunto ?? null} entrega={v.destinoPunto ?? null}/>}
    {(v.comprador || v.contacto) && <p className={s.contacto}><IconoPanel tipo="persona" size={16}/> {v.comprador}{v.contacto && <> · <a className={s.enlaceTexto} href={"tel:" + v.contacto.replace(/[^0-9+]/g, "")}>{v.contacto}</a></>}</p>}
    {v.destinoPunto && <p className={s.aux}>Punto marcado por el comprador: {v.destinoPunto.lat.toFixed(5)}, {v.destinoPunto.lng.toFixed(5)}</p>}
    {(v.estado === "aceptado" || v.estado === "retirado") && <CompartirUbicacion key={v.referencia} referencia={v.referencia}/>}
    {pagado
      ? <div className={s.division}><span>Pagado por {v.medioPago ? ETIQUETA_MEDIO_PAGO[v.medioPago] : "Yape"} · no cobres</span><strong>{soles(0)}</strong></div>
      : <div className={s.division}><span>Total contra entrega</span><strong>{soles(v.totalCentimos)}</strong></div>}
    {v.medioPago && <p className={s.aux}>Medio de pago · {describirPago(v.medioPago, v.pagaConCentimos ?? null, v.totalCentimos)}</p>}
    {!oferta && <p className={s.aux}>Estado del pedido · {v.estadoPedido}{v.gananciaCentimos !== undefined && <> · tu parte {soles(v.gananciaCentimos)}</>}</p>}
    {v.estado === "aceptado" && v.estadoPedido !== "listo" && <p className={s.aux}>Podrás registrar el retiro cuando cocina marque el pedido listo.</p>}
    {v.estado === "aceptado" && v.estadoPedido === "listo" && !v.puedeRetirarAhora && <p className={s.aux}>Retiro programado para el {new Intl.DateTimeFormat("es-PE", {day:"numeric", month:"short", hour:"2-digit", minute:"2-digit", timeZone:"America/Lima"}).format(new Date(v.inicioRetiro))}.</p>}
    {siguientes.length > 0 && <div className={`${s.botones} ${s.accionesGrandes}`}>{siguientes.map((accion, i) =>
      <button key={accion} className={i === 0 && !(conEquipo && oferta) ? s.primario : s.secundario} disabled={bloqueado} onClick={() => {
        if (accion === "aceptado" || accion === "retirado") void enviar(v.referencia, accion, "");
        else setPendiente(accion);
      }}>{conEquipo && accion === "aceptado" ? "Llevarlo yo" : acciones[accion]}</button>)}</div>}
    {esRepartidor && v.estado === "aceptado" && <SoltarViaje tipo="viajes" referencia={v.referencia} alCambiar={alCambiar}/>}
    {esRepartidor && v.estado === "retirado" && <AyudaEnCamino/>}
    {!oferta && <ChatPedido endpoint={`/api/v1/operador/viajes/${encodeURIComponent(v.referencia)}/chat`} canal="comprador_repartidor" titulo="Chat con el comprador" emisorActual="repartidor"/>}
    {pendiente && siguientes.includes(pendiente) && <form key={pendiente} className={s.confirmar} onSubmit={confirmar}>
      {pendiente === "entregado" ? <label className={s.check}><input type="checkbox" required/> {pagado
        ? <>Entregué el pedido, ya pagado por {v.medioPago ? ETIQUETA_MEDIO_PAGO[v.medioPago] : "Yape"}.</>
        : <>Entregué el pedido ({v.medioPago ? ETIQUETA_MEDIO_PAGO[v.medioPago] : "Efectivo"}) y recibí {soles(v.totalCentimos)}.</>}</label> :
        <label>Motivo<input name="motivo" required maxLength={250}/></label>}
      <div className={s.botones}><button className={s.primario} disabled={bloqueado}>Confirmar {pendiente === "entregado" ? "entrega" : pendiente === "rechazado" ? "rechazo" : "incidencia"}</button>
        <button type="button" className={s.secundario} onClick={() => setPendiente(null)}>Volver</button></div></form>}
  </article>;
}

type Turno = { disponible: boolean; desde: string | null; hoy: { viajes: number; envios: number; gananciaCentimos: number; efectivoCentimos: number } };

/** 028 · Interruptor de turno y lo hecho hoy, como en las apps de conductor. */
function TurnoRepartidor({ turno, ocupado, cambiar, rol }: { turno: Turno | null; ocupado: boolean; cambiar: (d: boolean) => void; rol: Sesion["rol"] }) {
  if (!turno) return null;
  return <section className={s.turno} id="hoy" aria-label="Tu turno de hoy">
    <div className={s.interruptor} data-activo={turno.disponible || undefined}>
      <div><b>{turno.disponible ? "Disponible" : "No disponible"}</b>
        <p>{rol === "repartidor"
          ? turno.disponible ? "Recibes ofertas de viajes y Envíos." : "No recibes ofertas. Lo que ya llevas sigue."
          : turno.disponible ? "El operador recibe viajes de sus sedes y Envíos." : "Tus sedes no ofrecen delivery y no recibes Envíos. Lo que ya llevas sigue."}</p></div>
      <button type="button" role="switch" aria-checked={turno.disponible} aria-label="Disponible para viajes" disabled={ocupado} onClick={() => cambiar(!turno.disponible)}><i aria-hidden="true"/></button>
    </div>
    <dl className={s.kpis} aria-label="Lo hecho hoy">
      <div data-tono="tinta"><dt>Ganado hoy</dt><dd>{soles(turno.hoy.gananciaCentimos)}</dd></div>
      <div><dt>Viajes</dt><dd>{turno.hoy.viajes}</dd></div>
      <div><dt>Envíos</dt><dd>{turno.hoy.envios}</dd></div>
      <div data-tono="ocre"><dt>{rol === "repartidor" ? "Efectivo que llevas" : "Efectivo del equipo"}</dt><dd>{soles(turno.hoy.efectivoCentimos)}</dd>
        <p>{rol === "repartidor" ? "Lo rindes a tu despachador al cerrar el día." : "Lo rindes al liquidar."}</p></div>
    </dl>
  </section>;
}

export function PortalAliado() {
  const [viajes, setViajes] = useState<Viaje[] | null>(null);
  const [turno, setTurno] = useState<Turno | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [cerrados, setCerrados] = useState(false);
  const [ahora, setAhora] = useState(() => Date.now());
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [legalPendiente, setLegalPendiente] = useState(false);
  const [docsEstado, setDocsEstado] = useState<{
    estadoDocs: string;
    motivo: string | null;
    capacitacionCompleta: boolean;
    documentos: Array<{ tipo: string; estado: string }>;
  } | null>(null);
  const [subiendoDoc, setSubiendoDoc] = useState<string | null>(null);
  const cargarRequisitos = useCallback(() => {
    if (!sesion || sesion.rol !== "repartidor" || sesion.debeCambiarClave) {
      setLegalPendiente(false);
      setDocsEstado(null);
      return;
    }
    operacion<{
      estadoDocs: string;
      motivo: string | null;
      capacitacionCompleta: boolean;
      documentos: Array<{ tipo: string; estado: string }>;
      legalVigente?: boolean;
    }>("documentos").then(d => {
      setDocsEstado(d);
      if (typeof d.legalVigente === "boolean") setLegalPendiente(!d.legalVigente);
    }).catch(() => {});
  }, [sesion]);
  useEffect(() => { cargarRequisitos(); }, [cargarRequisitos]);
  const bloqueado = useRef(false);
  const consulta = useRef(0);
  const pendientes = useRef(new Map<string, string>());
  const vistos = useRef(new Map<string, number>());
  const limpiar = useCallback(() => { ++consulta.current; setViajes(null); setTurno(null); setSesion(null); setAviso(""); pendientes.current.clear(); }, []);
  const actualizar = useCallback(async () => {
    const vuelta = ++consulta.current;
    try {
      const quien = await operacion<Sesion>("sesion");
      if (quien.debeCambiarClave) { if (vuelta === consulta.current) { setSesion(quien); setViajes([]); setError(""); } return; }
      const [datos, t] = await Promise.all([operacion<{ viajes: Viaje[] }>("viajes"), operacion<Turno>("turno")]);
      if (vuelta === consulta.current) { setSesion(quien); setViajes(datos.viajes); setTurno(t); setError(""); }
    } catch (e) {
      if (vuelta !== consulta.current) return;
      if (e instanceof FalloOperador && e.status === 401) limpiar();
      else setError(e instanceof Error ? e.message : "No se pudo actualizar el turno.");
    } finally { setCargando(false); }
  }, [limpiar]);
  const conectado = viajes !== null && !sesion?.debeCambiarClave;
  const despachador = sesion?.rol === "despachador";
  const equipo = useRepartidores(conectado && despachador);
  const conEquipo = despachador && equipo.repartidores.some(r => r.cuenta !== "baja");
  // Viajes por aceptar: el aviso no incluye dirección ni contacto (el portal tampoco los muestra antes de aceptar).
  const avisos = useAvisos<Viaje>({
    activo: conectado,
    consultar: async () => {
      const vigente = consulta.current;
      const datos = await operacion<{ viajes: Viaje[] }>("viajes");
      // No pisar una sesión cerrada ni una consulta más reciente del turno.
      if (vigente === consulta.current && !bloqueado.current) setViajes(datos.viajes);
      return datos.viajes.filter(v => v.estado === "solicitado");
    },
    clave: v => v.referencia,
    alcance: "/aliado",
    describir: nuevos => ({
      titulo: nuevos.length === 1 ? "Nuevo viaje por aceptar" : nuevos.length + " viajes nuevos por aceptar",
      cuerpo: nuevos.map(v => v.referencia + " · " + v.comercio + " · " + v.zona + " · " + v.franja).join("\n"),
    }),
    alNuevos: () => setCerrados(false),
    alError: e => { if (e instanceof FalloOperador && e.status === 401) limpiar(); },
  });
  const avisosVigentes = avisos.nuevos.filter(n => avisos.pendientes.some(p => p.referencia === n.referencia));
  useEffect(() => { void actualizar(); return () => { ++consulta.current; }; }, [actualizar]);
  useEffect(() => {
    if (!conectado) return;
    const id = setInterval(() => { if (!document.hidden && !bloqueado.current) void actualizar(); }, 15000);
    return () => clearInterval(id);
  }, [actualizar, conectado]);
  const hayOfertas = viajes?.some(v => v.estado === "solicitado") ?? false;
  useEffect(() => {
    if (!hayOfertas) return;
    const id = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hayOfertas]);
  useEffect(() => {
    for (const v of viajes ?? []) if (v.estado === "solicitado" && !vistos.current.has(v.referencia)) vistos.current.set(v.referencia, Date.now());
  }, [viajes]);
  async function ejecutar(accion: () => Promise<void>) {
    if (bloqueado.current) return false;
    bloqueado.current = true; setOcupado(true); setError(""); setAviso("");
    try { await accion(); return true; }
    catch (e) {
      if (e instanceof FalloOperador && e.status === 401) limpiar();
      setError(e instanceof FalloOperador ? e.message : "No se recibió la respuesta. Actualiza el turno o repite la misma acción.");
      return false;
    } finally { bloqueado.current = false; setOcupado(false); }
  }
  async function ingresar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    await ejecutar(async () => { await operacion("sesion", "POST", { login: f.get("usuario"), password: f.get("clave") }); setCerrados(false); await actualizar(); });
  }
  const enviar: Enviar = (ref, estado, motivo) => ejecutar(async () => {
    const operacionLocal = JSON.stringify([ref, estado, motivo]);
    const intento = pendientes.current.get(operacionLocal) ?? nuevoIntento();
    pendientes.current.set(operacionLocal, intento);
    await operacion("viajes/" + encodeURIComponent(ref), "POST", { estado, intento, ...(motivo ? { motivo } : {}) });
    pendientes.current.delete(operacionLocal); setAviso("Viaje actualizado."); await Promise.all([actualizar(), avisos.revisar()]);
  });
  const cambiarTurno = (disponible: boolean) => void ejecutar(async () => {
    setTurno(await operacion<Turno>("turno", "POST", { disponible }));
    setAviso(disponible ? "Estás disponible: recibirás " + (despachador ? "viajes." : "ofertas.")
      : despachador ? "Saliste de turno: tus sedes no ofrecen delivery hasta que vuelvas." : "Ya no recibes ofertas. Lo que llevas sigue en curso.");
  });
  const visibles = viajes?.filter(v => terminal(v.estado) === cerrados) ?? [];
  const ofertas = visibles.filter(v => v.estado === "solicitado"), resto = visibles.filter(v => v.estado !== "solicitado");
  return <main className={s.panel}><div className={s.contenido}>
    {error && <p role="alert" className={s.error}>{error}</p>}{aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    {cargando ? <p role="status">Consultando el turno…</p> : sesion?.debeCambiarClave ? <CambioClave alListo={() => { setAviso("Clave guardada. Ya puedes recibir viajes."); void actualizar(); }}/>
      : !viajes ? <section className={s.login}>
      <div className={s.loginIntro}><span className={s.marca}>{MARCA.nombre} Repartidor</span><h1>Portal del aliado</h1><p>Ingresa con tu cuenta de reparto para atender los viajes del turno.</p></div>
      <form onSubmit={ingresar} className={s.formulario}><label>Usuario<input name="usuario" required autoComplete="username" autoCapitalize="none"/></label>
        <label>Contraseña<input name="clave" type="password" required autoComplete="current-password"/></label>
        <button className={s.primario} disabled={ocupado}>Ingresar</button></form></section> : <>
      {legalPendiente && <div role="alert" className={s.alerta} data-testid="banner-legal-repartidor">
        <p><strong>Términos para repartidores pendientes:</strong> acepta los <a href="/legales#terminos-repartidores" target="_blank" rel="noreferrer">Términos para repartidores</a> vigentes para recibir ofertas.</p>
        <div className={s.botones}><button type="button" className={s.primario} disabled={ocupado} onClick={() => void ejecutar(async () => {
          await operacion("legales", "POST", { docSlug: "terminos-repartidores" });
          setLegalPendiente(false); setAviso("Términos para repartidores aceptados.");
        })}>Aceptar términos</button></div></div>}
      {sesion?.rol === "repartidor" && docsEstado && (docsEstado.estadoDocs !== "aprobado" || !docsEstado.capacitacionCompleta) && (
        <section aria-label="Requisitos de habilitación" className={s.alerta} data-testid="requisitos-repartidor">
          <p><strong>Requisitos pendientes para recibir ofertas:</strong>{" "}
            {[
              docsEstado.estadoDocs !== "aprobado" ? `documentos (${docsEstado.estadoDocs})` : null,
              !docsEstado.capacitacionCompleta ? "capacitación" : null,
            ].filter(Boolean).join(" y ")}.
            {docsEstado.motivo ? ` Nota: ${docsEstado.motivo}` : ""}
          </p>
          {docsEstado.estadoDocs !== "aprobado" && (
            <div style={{ display: "grid", gap: "8px", marginTop: "8px" }}>
              {([
                ["dni", "DNI"],
                ["licencia", "Licencia"],
                ["soat", "SOAT"],
                ["tarjeta_propiedad", "Tarjeta de propiedad"],
                ["foto", "Foto de perfil"],
              ] as const).map(([tipo, etiqueta]) => {
                const subido = docsEstado.documentos.find(d => d.tipo === tipo);
                return (
                  <label key={tipo} style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <span>{etiqueta}{subido ? ` (${subido.estado})` : " (falta)"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      aria-label={`Subir ${etiqueta}`}
                      disabled={subiendoDoc !== null}
                      onChange={e => {
                        const file = e.currentTarget.files?.[0];
                        if (!file) return;
                        setSubiendoDoc(tipo);
                        setError("");
                        const fd = new FormData();
                        fd.append("tipo", tipo);
                        fd.append("archivo", file);
                        void fetch("/api/v1/operador/documentos", { method: "POST", body: fd })
                          .then(async r => {
                            if (!r.ok) {
                              const d = await r.json().catch(() => ({}));
                              throw new Error(d.error || "No se pudo subir el documento.");
                            }
                            setAviso(`Documento ${etiqueta} subido.`);
                            cargarRequisitos();
                          })
                          .catch(err => setError(err instanceof Error ? err.message : "Error al subir documento."))
                          .finally(() => setSubiendoDoc(null));
                      }}
                    />
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}
      {avisosVigentes.length > 0 && <div role="alert" className={s.alerta}>
        <p><strong>{avisosVigentes.length === 1 ? "Nuevo viaje por aceptar" : avisosVigentes.length + " viajes nuevos por aceptar"}</strong> {avisosVigentes.map(v => v.referencia).join(", ")}</p>
        <div className={s.botones}><button className={s.secundario} onClick={avisos.descartar}>Entendido</button></div></div>}
      <RepartidoresProveedor value={despachador ? { repartidores: equipo.repartidores, recargar: equipo.recargar } : null}>
      <header className={`${s.cabecera} ${s.barraApp}`}><div className={s.barraFila}><div><span className={s.marca}>{MARCA.nombre} Repartidor{sesion && " · " + sesion.nombre}</span>
        <h1>{despachador ? "Despacho del operador" : "Turno de reparto"}</h1>
        <p className={s.contador} role="status">{avisos.pendientes.length > 0 ? avisos.pendientes.length + " por aceptar" : "Nada por aceptar"}</p></div></div>
        <div className={`${s.botones} ${s.herramientas}`}>
        <ControlesAvisos clase={s.botones} claseBoton={s.secundario} etiqueta="Avisos de viajes" permiso={avisos.permiso} pedirPermiso={avisos.pedirPermiso} sonido={avisos.sonido} setSonido={avisos.setSonido} />
        <button className={s.secundario} onClick={() => void actualizar()} disabled={ocupado}>Actualizar turno</button>
        <button className={s.secundario} disabled={ocupado} onClick={() => void ejecutar(async () => { await operacion("sesion", "DELETE"); limpiar(); })}>Cerrar sesión</button></div></header>
      <TurnoRepartidor turno={turno} ocupado={ocupado} cambiar={cambiarTurno} rol={sesion?.rol ?? "despachador"}/>
      {sesion?.rol === "repartidor" && <OfertasRepartidor disponible={turno?.disponible ?? false} alCambiar={() => void actualizar()}/>}
      {sesion?.rol === "repartidor" && <AvisosPush alcance="/aliado" titulo="Avisos de ofertas"
        explicacion="Recibe cada oferta con sonido y vibración aunque tengas la app cerrada."
        api={{ estado: "/api/v1/operador/avisos", alta: "/api/v1/operador/avisos", baja: "/api/v1/operador/avisos/baja" }}/>}
      <section id="viajes"><div className={s.titulo}><h2>{despachador ? "Viajes del operador" : "Mis viajes"}</h2></div><div className={s.filtros}><button aria-pressed={!cerrados} onClick={() => setCerrados(false)}>En curso</button>
        <button aria-pressed={cerrados} onClick={() => setCerrados(true)}>Finalizados</button></div>
      {visibles.length ? <div className={s.rejilla}>{[...ofertas, ...resto].map(v => <TarjetaDeViaje key={v.referencia} v={v} enviar={enviar} bloqueado={ocupado}
        ahora={ahora} vistoEn={vistos.current.get(v.referencia) ?? ahora} conEquipo={conEquipo} alCambiar={() => void actualizar()} esRepartidor={sesion?.rol === "repartidor"}/>)}</div> :
        <p className={s.vacio}>{cerrados ? "Aún no hay viajes finalizados." : turno && !turno.disponible ? "No estás disponible. Activa «Disponible» para recibir viajes." : "No hay viajes en curso."}</p>}</section>
      <div id="envios"><EnviosDelAliado esRepartidor={sesion?.rol === "repartidor"}/></div>
      <SoporteOperador />
      {despachador && <PanelDespacho repartidores={equipo.repartidores} plazoS={equipo.plazoS} reglas={equipo.reglas} recargar={equipo.recargar}/>}
      <nav aria-label="Secciones del turno" className={`${s.nav} ${s.navInferior}`}>
        <a href="#hoy"><IconoPanel tipo="dinero"/><span>Hoy</span></a>
        <a href="#viajes"><IconoPanel tipo="moto"/><span>Viajes</span>{avisos.pendientes.length > 0 && <b className={s.globo} aria-hidden="true">{avisos.pendientes.length}</b>}</a>
        <a href="#envios"><IconoPanel tipo="paquete"/><span>Envíos</span></a>
        {despachador && <a href="#equipo"><IconoPanel tipo="persona"/><span>Equipo</span></a>}
      </nav></RepartidoresProveedor></>}
  </div></main>;
}

function SoporteOperador() {
  const [casos, setCasos] = useState<Array<{ id: string; referencia: string; motivo: string; estado: string; aprobadoCentimos: number; responsable: string; referenciaObjetivo: string | null }>>([]);
  useEffect(() => {
    fetch("/api/v1/operador/soporte", { cache: "no-store", credentials: "same-origin" })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.casos) setCasos(d.casos); })
      .catch(() => {});
  }, []);
  if (!casos.length) return null;
  return (
    <section id="soporte" aria-label="Casos de soporte">
      <div className={s.titulo}><h2>Soporte del turno</h2></div>
      <div className={s.rejilla}>
        {casos.map(c => (
          <article key={c.id} className={s.pedido}>
            <header className={s.fila}>
              <div><h3>{c.referencia}</h3><span className={s.aux}>{c.referenciaObjetivo ?? "-"} · {c.motivo}</span></div>
              <span className={s.estado}>{c.estado}</span>
            </header>
            <p className={s.aux}>Aprobado: {soles(c.aprobadoCentimos)} · Responsable: {c.responsable}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
