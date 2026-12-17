"use client";
import { MARCA } from '../../marca';
import { AvisosPush } from "../../avisos/push-cliente";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { nuevoIntento } from "../../compra/carrito";
import { acciones, soles, type AtencionSede, type Configuracion, type Estado, type PedidoTurno, type Personal, type Resumen } from "../../gestion/modelo";
import { NOMBRES_DIA } from "../../lib/horarios";
import { describirPago, ETIQUETA_MEDIO_PAGO, MEDIOS_PAGO, type MedioPago } from "../../lib/pagos";
import { CartaGestion } from "./carta-gestion";
import { ControlesAvisos, useAvisos } from "../../avisos/cliente";
import { enlaceWhatsApp, mensajeWhatsApp } from "../../avisos/novedades";
import type { AvisoGestion } from "../../gestion/avisos";
import { api, Fallo } from "./peticiones";
import { BandejaReclamaciones, type ListadoHojas } from "../../reclamaciones/bandeja";
import { BandejaResenas, type ResenaComercio } from "../../resenas/bandeja-resenas";
import { ReportesComercio, type Reporte } from "./reportes";
import { CuponesComercio } from "./cupones";
import { PlanComercio } from "./plan";
import s from "./panel.module.css";
import { IconoPanel, type IconoPanel as TipoIcono } from "./iconos";
import { ChatPedido } from "../../soporte/ChatPedido";
import { TiemposGestion } from "./tiempos";
import { MarketingGestion } from "./marketing";

type Vista = "Pedidos" | "Carta" | "Cierre" | "Atención" | "Tiempos" | "Marketing" | "Reseñas" | "Reportes" | "Cupones" | "Soporte" | "Reclamaciones" | "Plan" | "Configuración";
const etiquetas: Record<string, string> = {
  confirmado: "Aceptar pedido", "en preparación": "Empezar preparación", listo: "Marcar listo",
  recogido: "Registrar pago y recojo", rechazado: "Rechazar", cancelado: "Cancelar",
};
/** Marca del estado: la flor del retablo, abierta según el avance; una cruz si el pedido no siguió. */
function MarcaEstado({ estado }: { estado: Estado }) {
  if (estado === "rechazado" || estado === "cancelado") return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>;
  const petalos = estado === "recibido" ? 2 : estado === "confirmado" ? 4 : estado === "en preparación" ? 6 : 8;
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 100 100">{[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => <path key={a} transform={`rotate(${a} 50 50)`} d="M50 44C42 34 38 24 44 13c2 4 4 6 6 7 2-1 4-3 6-7 6 11 2 21-6 31Z" fill="currentColor" opacity={i < petalos ? 1 : .25}/>)}<circle cx="50" cy="50" r="9" fill="currentColor"/></svg>;
}
const roles = { dueno: "Dueño", encargado: "Encargado", cocina: "Cocina" };
const iconoVista: Record<Vista, TipoIcono> = { Pedidos: "pedidos", Carta: "carta", Cierre: "caja", "Atención": "reloj", Tiempos: "reloj", Marketing: "cupon", "Reseñas": "estrella", Reportes: "grafico",
  Cupones: "cupon", Soporte: "libro", Reclamaciones: "libro", Plan: "plan", "Configuración": "ajustes" };
/** 028 · Carriles del tablero de pedidos, como en las apps de socios: nuevos, en cocina y listos. */
const carriles: Record<string, (e: Estado) => boolean> = {
  Activos: e => !["recogido", "entregado", "rechazado", "cancelado"].includes(e), Nuevos: e => e === "recibido",
  "En cocina": e => e === "confirmado" || e === "en preparación", Listos: e => e === "listo",
  Cerrados: e => ["recogido", "entregado", "rechazado", "cancelado"].includes(e), Todos: () => true,
};
const columnas = ["Nuevos", "En cocina", "Listos"] as const;
const diaLima = (valor: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date(valor));
function hace(valor: string, ahora: number) {
  const min = Math.max(0, Math.round((ahora - new Date(valor).getTime()) / 60000));
  return min < 1 ? "recién" : min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h ${min % 60} min`;
}
const etiquetaPago = { por_pagar: "Pago por enviar", por_confirmar: "Constancia por revisar", confirmado: "Pago confirmado", rechazado: "Constancia rechazada" } as const;

/** 014 · Pago con Yape o Plin: constancia del comprador y decisión del comercio. */
function PagoDigitalGestion({ pedido, ocupado, decidir }: {
  pedido: PedidoTurno; ocupado: boolean; decidir: (decision: "confirmado" | "rechazado", motivo?: string) => Promise<boolean>;
}) {
  const [rechazando, setRechazando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const estado = pedido.estadoPago;
  if (!estado || !pedido.medioPago) return null;
  const medio = ETIQUETA_MEDIO_PAGO[pedido.medioPago];
  const abierto = !["rechazado", "cancelado"].includes(pedido.estado);
  const c = pedido.comprobante;
  return <div className={s.pagoDigital} data-estado={estado}>
    <p><b>{medio} · {etiquetaPago[estado]}</b></p>
    {c && <p>{c.codigo ? <>Operación <b>{c.codigo}</b></> : "Sin código"}{c.captura && <> · <a className={s.enlaceTexto} href={"/api/v1/gestion/comprobantes/" + c.id} target="_blank" rel="noopener noreferrer">Ver captura</a></>}
      <span className={s.aux}> · enviada {fechaTurno(c.fecha)}</span></p>}
    {estado !== "confirmado" && abierto && !rechazando && <div className={s.botones}>
      <button type="button" className={c ? s.primario : s.secundario} disabled={ocupado} onClick={() => void decidir("confirmado")}>{c ? "Confirmar pago" : "Confirmar pago recibido"}</button>
      {c && <button type="button" className={s.secundario} disabled={ocupado} onClick={() => setRechazando(true)}>Rechazar constancia</button>}
    </div>}
    {estado !== "confirmado" && !c && abierto && <p className={s.aux}>Confirma solo si viste el pago en tu aplicación de {medio}.</p>}
    {rechazando && <form className={s.confirmar} onSubmit={async e => { e.preventDefault(); if (await decidir("rechazado", motivo)) { setRechazando(false); setMotivo(""); } }}>
      <label>Motivo para el comprador<input required minLength={3} maxLength={300} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ej.: no encuentro esa operación en mi Yape" /></label>
      <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar rechazo</button><button type="button" className={s.secundario} onClick={() => setRechazando(false)}>Volver</button></div>
    </form>}
  </div>;
}
const fechaTurno = (valor: string) => new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Lima" }).format(new Date(valor));

function Acceso({ ingresar, bloqueado }: { ingresar: (login: string, password: string) => void; bloqueado: boolean }) {
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    ingresar(String(datos.get("login")), String(datos.get("password")));
  }
  return <section className={s.login}>
    <div className={s.loginIntro}><span className={s.marca}>{MARCA.nombre}</span><h1>Panel del comercio</h1><p>Ingresa con la cuenta que usas para atender pedidos en tu sede.</p></div>
    <form onSubmit={enviar} className={s.formulario}>
      <label>Usuario<input name="login" required autoComplete="username" autoCapitalize="none" placeholder="encargado.a" /></label>
      <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
      <button className={s.primario} disabled={bloqueado}>Ingresar</button>
    </form>
  </section>;
}

function TarjetaPedido({ pedido, personal, ocupado, enviar, decidirPago, ahora }: {
  pedido: PedidoTurno; personal: Personal; ocupado: boolean; ahora: number; enviar: (estado: Estado, motivo?: string, cobro?: boolean, extraPrepMinutes?: number) => Promise<boolean>;
  decidirPago: (decision: "confirmado" | "rechazado", motivo?: string) => Promise<boolean>;
}) {
  const [motivo, setMotivo] = useState("");
  const [pendiente, setPendiente] = useState<Estado | null>(null);
  const [cobrado, setCobrado] = useState(false);
  const [extraPrep, setExtraPrep] = useState(0);
  const reparto = pedido.modo === "delivery";
  // Enlace manual: la persona lo abre y envía; la plataforma no envía mensajes.
  const whatsapp = personal.rol === "cocina" ? null : enlaceWhatsApp(pedido.contacto, mensajeWhatsApp({
    comprador: pedido.comprador, comercio: personal.nombreComercio, referencia: pedido.referencia, estado: pedido.estado, modo: pedido.modo,
  }));
  const opciones = acciones(pedido.estado, personal.rol).filter(estado =>
    !reparto || (estado !== "recogido" && !(estado === "cancelado" && pedido.estadoReparto === "retirado")));
  async function realizar(estado: Estado) {
    if (await enviar(estado, motivo, cobrado, estado === "confirmado" ? extraPrep : undefined)) {
      setPendiente(null); setCobrado(false); setMotivo(""); setExtraPrep(0);
    }
  }
  const minutos = (ahora - new Date(pedido.fecha).getTime()) / 60000;
  const demora = pedido.estado === "recibido" && minutos >= 5;
  return <article className={s.pedido} data-estado={pedido.estado} aria-label={"Pedido " + pedido.referencia}>
    <header className={s.fila}><div><h3>{pedido.referencia}</h3><span className={s.aux}>{fechaTurno(pedido.fecha)} · {pedido.sede}</span>
      <p className={s.etiquetas}><span className={s.tiempo} data-demora={demora || undefined}><IconoPanel tipo="reloj" size={15}/> {hace(pedido.fecha, ahora)}</span>
        {pedido.modo && <span className={s.modo}><IconoPanel tipo={pedido.modo === "delivery" ? "moto" : "tienda"} size={15}/> {pedido.modo === "delivery" ? "Delivery" : "Recojo"}</span>}</p></div>
      <span className={s.estado} data-estado={pedido.estado}><span aria-hidden="true" className={s.marcaEstado}><MarcaEstado estado={pedido.estado}/></span>{pedido.estado}</span></header>
    <ul className={s.lineas}>{pedido.productos.map((p, i) => <li key={i}><b>{p.cantidad} ×</b> {p.nombre}</li>)}</ul>
    {reparto && <p><b>Entrega a domicilio</b>{pedido.estadoReparto && <> · Reparto {pedido.estadoReparto}</>}{pedido.repartidor && <> · {pedido.repartidor}</>}</p>}
    {reparto && pedido.estadoReparto === "solicitado" && pedido.sinRepartidorDesde && <p role="alert" className={s.alertaSuave}><b>Sin repartidor</b> · el operador lo está asignando a mano. Si demora, llama a tu operador de reparto.</p>}
    {reparto && pedido.estadoReparto === "solicitado" && pedido.soltadoEn && !pedido.sinRepartidorDesde && <p role="status" className={s.alertaSuave}><b>Buscando otro repartidor</b> · quien lo tenía lo soltó antes de recogerlo. El pedido sigue en pie.</p>}
    {pedido.totalCentimos !== undefined && <div className={s.division}><b>{soles(pedido.totalCentimos)}</b><span>{pedido.origen === "directo" ? "Canal directo" : "Vitrina común"} · {pedido.pago}</span></div>}
    {pedido.medioPago && pedido.totalCentimos !== undefined && <p className={s.aux}>Medio de pago · {describirPago(pedido.medioPago, pedido.pagaConCentimos ?? null, pedido.totalCentimos)}</p>}
    {pedido.comprador && <details className={s.detalle}><summary>Datos del pedido</summary><p>{pedido.comprador} · {pedido.contacto}</p>
      <p>Comisión devengada · {soles(pedido.comisionCentimos ?? 0)}</p>
      <ul>{pedido.historial?.map((e, i) => <li key={i}>{fechaTurno(e.fecha)} · {e.estado} · {e.actor}{e.motivo ? " · " + e.motivo : ""}</li>)}</ul></details>}
    {personal.rol !== "cocina" && <PagoDigitalGestion pedido={pedido} ocupado={ocupado} decidir={decidirPago} />}
    {personal.rol !== "cocina" && <ChatPedido endpoint={`/api/v1/gestion/pedidos/${encodeURIComponent(pedido.referencia)}/chat`} canal="comprador_local" titulo="Chat con el comprador" emisorActual="local" />}
    {whatsapp && <div className={s.botones}><a className={s.enlace} href={whatsapp} target="_blank" rel="noopener noreferrer">Avisar por WhatsApp</a>
      <span className={s.aux}>Se abre aparte; tú envías el mensaje.</span></div>}
    {pedido.estado === "recibido" && personal.rol !== "cocina" && (
      <label className={s.aux} style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginBottom: "0.4rem" }}>
        <span>Tiempo extra al aceptar:</span>
        <select value={extraPrep} onChange={e => setExtraPrep(Number(e.target.value))}>
          <option value={0}>Normal</option>
          <option value={5}>+5 min</option>
          <option value={10}>+10 min</option>
          <option value={15}>+15 min</option>
        </select>
      </label>
    )}
    {opciones.length > 0 && <div className={s.botones}>{opciones.map((estado, i) =>
      <button key={estado} disabled={ocupado} className={i === 0 ? s.primario : s.secundario} type="button" onClick={() => {
        if (["recogido", "rechazado", "cancelado"].includes(estado)) { setPendiente(estado); setMotivo(""); setCobrado(false); }
        else void realizar(estado);
      }}>{etiquetas[estado]}</button>)}</div>}
    {pendiente && opciones.includes(pendiente) && <form className={s.confirmar} onSubmit={e => { e.preventDefault(); void realizar(pendiente); }}>
      {pendiente === "recogido"
        ? <label className={s.check}><input type="checkbox" required checked={cobrado} onChange={e => setCobrado(e.target.checked)} /> {pedido.estadoPago === "confirmado" ? <>Pago con {pedido.medioPago ? ETIQUETA_MEDIO_PAGO[pedido.medioPago] : "Yape"} confirmado ({soles(pedido.totalCentimos ?? 0)}). Entregué el pedido.</>
          : <>Recibí {soles(pedido.totalCentimos ?? 0)} ({pedido.medioPago ? ETIQUETA_MEDIO_PAGO[pedido.medioPago] : "Efectivo"}) y entregué el pedido.</>}</label>
        : <label>Motivo de {pendiente === "rechazado" ? "rechazo" : "cancelación"}<input maxLength={300} required value={motivo} onChange={e => setMotivo(e.target.value)} /></label>}
      <div className={s.botones}><button disabled={ocupado} className={s.primario}>Confirmar</button><button type="button" className={s.secundario} onClick={() => setPendiente(null)}>Volver</button></div>
    </form>}
  </article>;
}

function CambioClave({ personal, alCambiar, alError, salir }: {
  personal: Personal; alCambiar: () => Promise<void>; alError: (e: unknown) => void; salir: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("claveNueva") !== f.get("confirmacion")) { alError(new Error("La confirmación no coincide con la nueva clave.")); return; }
    setEnviando(true);
    try { await api("clave", "POST", { claveActual: f.get("claveActual"), claveNueva: f.get("claveNueva") }); await alCambiar(); }
    catch (error) { alError(error); } finally { setEnviando(false); }
  }
  return <section className={s.login}>
    <div className={s.loginIntro}><span className={s.marca}>{MARCA.nombre} · {personal.nombreComercio}</span><h1>Cambia tu clave</h1>
      <p>Ingresaste con una clave temporal. Elige una clave propia para continuar como <b>{personal.login}</b>.</p></div>
    <form onSubmit={e => void enviar(e)} className={s.formulario} aria-label="Cambio de clave">
      <label>Clave temporal<input name="claveActual" type="password" required autoComplete="current-password" /></label>
      <label>Nueva clave<input name="claveNueva" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
      <label>Repite la nueva clave<input name="confirmacion" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></label>
      <p className={s.aux}>De 12 a 128 caracteres, con letras y al menos un número o símbolo.</p>
      <button className={s.primario} disabled={enviando}>Guardar clave</button>
      <button type="button" className={s.secundario} onClick={salir}>Cerrar sesión</button>
    </form>
  </section>;
}

type FranjaExterna = { zona: string; fecha: string; franja: string; envioCentimos: number; disponibles: number; inicio: string; fin: string };
type EnvioExterno = { referencia: string; trackingToken: string; totalCentimos: number; envioCentimos: number; medioPago: MedioPago; vueltoCentimos: number | null };

function DespachoExternoForm({ personal, ocupado, alCrear, alError }: {
  personal: Personal; ocupado: boolean; alCrear: () => Promise<void>; alError: (e: unknown) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [franjas, setFranjas] = useState<FranjaExterna[]>([]);
  const [medios, setMedios] = useState<MedioPago[]>(["efectivo", "yape", "plin"]);
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [intento, setIntento] = useState("");
  const [creado, setCreado] = useState<EnvioExterno | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function abrirFormulario() {
    if (abierto) { setAbierto(false); return; }
    setCreado(null);
    setIntento(nuevoIntento());
    setAbierto(true);
    try {
      const [dep, com] = await Promise.all([
        fetch("/api/v1/despacho/opciones?sede=" + encodeURIComponent(personal.sede)).then(r => r.json()),
        fetch("/api/v1/comercios/" + encodeURIComponent(personal.slug) + "?sede=" + encodeURIComponent(personal.sede)).then(r => r.json()),
      ]);
      setFranjas((dep.opciones ?? []).filter((o: FranjaExterna) => o.disponibles > 0));
      if (com.comercio?.paymentMethods?.length) {
        const habilitados = com.comercio.paymentMethods as MedioPago[];
        setMedios(habilitados);
        setMedio(actual => habilitados.includes(actual) ? actual : (habilitados.includes("efectivo") ? "efectivo" : habilitados[0]));
      }
    } catch (e) { alError(e); }
  }

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const indice = Number(f.get("franjaIdx"));
    const elegida = franjas[indice];
    if (!elegida) { alError(new Error("Elige una franja disponible para el envío.")); return; }
    const [ent, dec = ""] = String(f.get("totalProductos")).trim().replace(",", ".").split(".");
    const totalProductosCentimos = Number(ent) * 100 + Number(dec.padEnd(2, "0"));
    const pagaRaw = String(f.get("pagaCon") ?? "").trim().replace(",", ".");
    let pagaConCentimos: number | null = null;
    if (medio === "efectivo" && pagaRaw) {
      const [pe, pd = ""] = pagaRaw.split(".");
      pagaConCentimos = Number(pe) * 100 + Number(pd.padEnd(2, "0"));
    }
    setEnviando(true);
    try {
      const res = await api<EnvioExterno>("despacho-externo", "POST", {
        comprador: String(f.get("comprador")).trim(),
        contacto: String(f.get("contacto")).trim(),
        detalle: String(f.get("detalle")).trim(),
        totalProductosCentimos,
        zona: elegida.zona,
        fecha: elegida.fecha,
        franja: elegida.franja,
        direccion: String(f.get("direccion")).trim(),
        medioPago: medio,
        pagaConCentimos,
        intento,
      });
      setCreado(res);
      setIntento(nuevoIntento());
      await alCrear();
    } catch (err) { alError(err); } finally { setEnviando(false); }
  }

  return <div>
    <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void abrirFormulario()}>
      {abierto ? "Cerrar envío externo" : "Despacho externo (WhatsApp)"}
    </button>
    {creado && <p className={s.aviso} role="status">
      Envío externo creado: <strong>{creado.referencia}</strong> · Total {soles(creado.totalCentimos)} · Seguimiento: <code>/seguimiento/{creado.trackingToken}</code>
    </p>}
    {abierto && <form className={s.editorCarta} onSubmit={e => void enviar(e)} aria-label="Despacho externo">
      <h3>Solicitar motorizado para venta externa (0% comisión)</h3>
      <fieldset disabled={enviando || ocupado} className={s.camposCarta}>
        <label>Cliente<input name="comprador" required maxLength={120} /></label>
        <label>Contacto<input name="contacto" required maxLength={160} /></label>
        <label>Detalle del pedido<input name="detalle" required maxLength={200} placeholder="Ej. 1 Pollo entero + gaseosa (WhatsApp)" /></label>
        <label>Monto de productos (S/)<input name="totalProductos" required inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" defaultValue="0.00" /></label>
        <label>Turno de entrega<select name="franjaIdx" required>
          {!franjas.length && <option value="">Sin cupos disponibles</option>}
          {franjas.map((o, i) => <option key={`${o.zona}-${o.fecha}-${o.franja}`} value={i}>{o.zona} · {o.fecha} · {o.franja} ({soles(o.envioCentimos)})</option>)}
        </select></label>
        <label>Dirección de entrega<input name="direccion" required maxLength={200} /></label>
        <label>Medio de pago<select value={medio} onChange={e => setMedio(e.target.value as MedioPago)}>
          {medios.map(m => <option key={m} value={m}>{ETIQUETA_MEDIO_PAGO[m]}</option>)}
        </select></label>
        {medio === "efectivo" && <label>¿Con cuánto paga? (opcional, S/)<input name="pagaCon" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" /></label>}
      </fieldset>
      <div className={s.botones}>
        <button className={s.primario} disabled={enviando || ocupado || !franjas.length}>Solicitar envío</button>
      </div>
    </form>}
  </div>;
}

export function PanelGestion() {
  const [personal, setPersonal] = useState<Personal | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [vista, setVista] = useState<Vista>("Pedidos");
  // 024 · Al volver de la pasarela simulada, el panel abre «Plan».
  useEffect(() => { if (new URLSearchParams(window.location.search).get("vista") === "plan") setVista("Plan"); }, []);
  const [lista, setLista] = useState<PedidoTurno[]>([]);

  const [cierre, setCierre] = useState<Resumen | null>(null);
  const [config, setConfig] = useState<Configuracion | null>(null);
  const [atencion, setAtencion] = useState<AtencionSede | null>(null);
  const [filtro, setFiltro] = useState("Activos");
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => { const id = window.setInterval(() => setAhora(Date.now()), 30_000); return () => window.clearInterval(id); }, []);
  const secuencia = useRef(0);
  const vistas: Vista[] = personal?.rol === "dueno" ? ["Pedidos", "Carta", "Cierre", "Atención", "Tiempos", "Marketing", "Reseñas", "Reportes", "Cupones", "Soporte", "Reclamaciones", "Plan", "Configuración"]
    : personal?.rol === "encargado" ? ["Pedidos", "Carta", "Cierre", "Atención", "Tiempos", "Marketing", "Reseñas", "Soporte", "Reclamaciones"] : ["Pedidos"];
  const [alertasLibro, setAlertasLibro] = useState(0);
  const [legalPendiente, setLegalPendiente] = useState(false);
  useEffect(() => {
    if (!personal || personal.debeCambiarClave) { setLegalPendiente(false); return; }
    let activo = true;
    fetch("/api/v1/legales", { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { estado?: { terminosComercio?: { vigente?: boolean } | null } } | null) => {
        if (activo && d?.estado?.terminosComercio) setLegalPendiente(!d.estado.terminosComercio.vigente);
      }).catch(() => {});
    return () => { activo = false; };
  }, [personal]);
  const manejarError = useCallback((e: unknown) => {
    if (e instanceof Fallo && e.estado === 401) { setPersonal(null); setLista([]); setConfig(null); setAtencion(null); setCierre(null); }
    setError(e instanceof Error ? e.message : "No se pudo completar la operación.");
  }, []);
  useEffect(() => { let activo = true;
    api<Personal>("sesion").then(p => { if (activo) setPersonal(p); }).catch(e => { if (activo && !(e instanceof Fallo && e.estado === 401)) manejarError(e); }).finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [manejarError]);

  const cargar = useCallback(async () => {
    const orden = ++secuencia.current;
    if (!personal || personal.debeCambiarClave) return;
    const vigente = () => orden === secuencia.current;
    try {
      if (vista === "Pedidos") { const v = await api<PedidoTurno[]>("pedidos"); if (vigente()) setLista(v); }

      if (vista === "Cierre") { const v = await api<Resumen>("resumen"); if (vigente()) setCierre(v); }
      if (vista === "Atención") { const v = await api<AtencionSede>("atencion"); if (vigente()) setAtencion(v); }
      if (vista === "Configuración") { const v = await api<Configuracion>("configuracion"); if (vigente()) setConfig(v); }
    } catch (e) { if (vigente()) manejarError(e); }
  }, [personal, vista, manejarError]);
  const cocina = personal?.rol === "cocina";
  useEffect(() => {
    if (!personal || personal.debeCambiarClave || personal.rol === "cocina") return;
    let activo = true;
    api<AtencionSede>("atencion").then(a => { if (activo) setAtencion(a); }).catch(() => {});
    return () => { activo = false; };
  }, [personal]);
  // Alerta de plazo del Libro de Reclamaciones visible desde cualquier vista.
  useEffect(() => {
    if (!personal || personal.debeCambiarClave || personal.rol === "cocina") { setAlertasLibro(0); return; }
    let activo = true;
    api<ListadoHojas>("reclamaciones").then(l => { if (activo) setAlertasLibro(l.alertas); }).catch(() => {});
    return () => { activo = false; };
  }, [personal]);
  const cargarHojas = useCallback(() => api<ListadoHojas>("reclamaciones"), []);
  const responderHoja = useCallback((numero: string, respuesta: string) =>
    api("reclamaciones/" + encodeURIComponent(numero) + "/respuesta", "POST", { respuesta }), []);
  const cargarResenas = useCallback(() => api<{ resenas: ResenaComercio[] }>("resenas"), []);
  const responderResena = useCallback((referencia: string, respuesta: string) =>
    api("resenas/" + encodeURIComponent(referencia) + "/respuesta", "POST", { respuesta }), []);
  const cargarReporte = useCallback((consulta: string) => api<Reporte>("reportes?" + consulta), []);
  const alCambiarHojas = useCallback((l: ListadoHojas) => setAlertasLibro(l.alertas), []);
  const avisos = useAvisos<AvisoGestion>({
    activo: !!personal && !personal.debeCambiarClave,
    consultar: async () => (await api<{ porAtender: AvisoGestion[] }>("avisos")).porAtender,
    clave: a => a.referencia,
    alcance: "/gestion",
    describir: nuevos => ({
      titulo: cocina ? (nuevos.length === 1 ? "Pedido por preparar" : nuevos.length + " pedidos por preparar")
        : (nuevos.length === 1 ? "Nuevo pedido" : nuevos.length + " pedidos nuevos"),
      cuerpo: nuevos.map(a => a.referencia + " · " + (a.modo === "delivery" ? "Delivery" : "Recojo") + " · " + a.cantidadProductos
        + (a.cantidadProductos === 1 ? " producto" : " productos")).join("\n") + (personal ? "\n" + personal.nombreSede : ""),
    }),
    alNuevos: () => { if (vista === "Pedidos") void cargar(); },
    alError: e => { if (e instanceof Fallo && e.estado === 401) manejarError(e); },
  });
  const avisosVigentes = avisos.nuevos.filter(n => avisos.pendientes.some(p => p.referencia === n.referencia));
  useEffect(() => { void cargar(); if (!personal || vista !== "Pedidos") return;
    const intervalo = window.setInterval(() => { if (!document.hidden) void cargar(); }, 15000);
    return () => window.clearInterval(intervalo);
  }, [cargar, personal, vista]);
  useEffect(() => { if (!ocupado && vista === "Cierre") void cargar(); }, [ocupado, vista, cargar]);

  async function operar(tarea: () => Promise<void>, mensaje?: string) {
    setOcupado(true); setError(""); setAviso("");
    try { await tarea(); if (mensaje) setAviso(mensaje); return true; } catch (e) { manejarError(e); return false; } finally { setOcupado(false); }
  }
  async function ingresar(login: string, password: string) {
    await operar(async () => { await api("sesion", "POST", { login, password }); setVista("Pedidos"); setFiltro("Activos"); setPersonal(await api<Personal>("sesion")); });
  }
  async function salir() {
    await operar(async () => { await api("sesion", "DELETE"); ++secuencia.current; setPersonal(null); setLista([]); setCierre(null); setConfig(null); setAtencion(null); });
  }
  const visibles = lista.filter(p => (carriles[filtro] ?? carriles.Activos)(p.estado));
  const cuenta = (c: string) => lista.filter(p => carriles[c](p.estado)).length;
  const hoyLima = diaLima(new Date(ahora));
  const deHoy = lista.filter(p => diaLima(p.fecha) === hoyLima && !["rechazado", "cancelado"].includes(p.estado));
  const ventasHoy = deHoy.reduce((t, p) => t + (p.totalCentimos ?? 0), 0);
  const tarjeta = (p: PedidoTurno) => personal && <TarjetaPedido key={p.referencia} pedido={p} personal={personal} ocupado={ocupado} ahora={ahora}
    enviar={(estado, motivo, cobro, extraPrepMinutes) => operar(async () => { await api("pedidos/" + encodeURIComponent(p.referencia) + "/estado", "POST", { estado, motivo, cobroConfirmado: cobro, ...(extraPrepMinutes ? { extraPrepMinutes } : {}) }); await Promise.all([cargar(), avisos.revisar()]); }, "Pedido actualizado.")}
    decidirPago={(decision, motivo) => operar(async () => { await api("pedidos/" + encodeURIComponent(p.referencia) + "/pago", "POST", motivo ? { decision, motivo } : { decision }); await cargar(); }, decision === "confirmado" ? "Pago confirmado." : "Constancia rechazada; el comprador verá el motivo.")} />;
  const estadoSede = !atencion ? null : !atencion.abiertaPorHorario ? "cerrado" : atencion.pedidosPausados ? "pausado" : atencion.deliveryPausado ? "solo-recojo" : "abierto";
  const textoSede = { abierto: "Recibiendo pedidos", pausado: "Pedidos en pausa", "solo-recojo": "Solo recojo", cerrado: "Cerrado por horario" };
  return <main className={s.panel}>
    <div className={s.contenido}>{error && <p role="alert" className={s.error}>{error}</p>}{aviso && <p role="status" className={s.aviso}>{aviso}</p>}
      {cargando ? <p role="status">Abriendo el panel…</p> : !personal ? <Acceso ingresar={ingresar} bloqueado={ocupado} />
        : personal.debeCambiarClave ? <CambioClave personal={personal} alError={manejarError} salir={() => void salir()}
          alCambiar={async () => { setError(""); setPersonal(await api<Personal>("sesion")); setAviso("Clave actualizada."); }} /> : <>
        <header className={`${s.cabecera} ${s.barraApp}`}><div className={s.barraFila}><div><span className={s.marca}>{MARCA.nombre} Socios</span><h1>{personal.nombreComercio}</h1><p>{personal.nombreSede} · {roles[personal.rol]}</p></div>
          {estadoSede && <div className={s.estadoSede} data-estado={estadoSede}>
            <span role="status"><i aria-hidden="true"/>{textoSede[estadoSede]}</span>
            {estadoSede !== "cerrado" && <button type="button" className={s.secundario} disabled={ocupado} onClick={() => void operar(async () => {
              await api("atencion", "PATCH", { pedidosPausados: !atencion!.pedidosPausados }); setAtencion(await api<AtencionSede>("atencion"));
            }, atencion!.pedidosPausados ? "Volviste a recibir pedidos." : "Pedidos nuevos en pausa. Los que ya están siguen.")}>
              <IconoPanel tipo={atencion!.pedidosPausados ? "play" : "pausa"} size={18}/> {atencion!.pedidosPausados ? "Reanudar pedidos" : "Pausar pedidos"}</button>}
          </div>}</div>
          <div className={`${s.botones} ${s.herramientas}`}>{personal.rol !== "cocina" && <><a className={s.enlace} href={"/r/" + encodeURIComponent(personal.slug) + "?sede=" + encodeURIComponent(personal.sede)}>Web directa</a><a className={s.enlace} href={"/api/v1/comercios/" + encodeURIComponent(personal.slug) + "/qr?sede=" + encodeURIComponent(personal.sede)} download={"QR-" + personal.slug + ".png"}>Descargar QR</a><a className={s.enlace} href="/aliado">Portal del aliado</a><a className={s.enlace} href="/ensayo/delivery">Ensayo de reparto</a></>}{personal.rol === "dueno" && <a className={s.enlace} href="/gestion/liquidaciones">Liquidaciones de reparto</a>}<button className={s.secundario} disabled={ocupado} onClick={() => void salir()}>Cerrar sesión</button></div></header>
        {legalPendiente && <div role="alert" className={s.alerta} data-testid="banner-legal-comercio">
          <p><strong>Actualización legal pendiente:</strong> acepta los <a href="/legales#terminos-comercios" target="_blank" rel="noreferrer">Términos para comercios</a> vigentes para publicar cambios en tu carta.</p>
          <div className={s.botones}><button type="button" className={s.primario} disabled={ocupado} onClick={() => void operar(async () => {
            const res = await fetch("/api/v1/legales", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docSlug: "terminos-comercios" }) });
            if (!res.ok) throw new Error("No se pudo registrar la aceptación legal.");
            setLegalPendiente(false);
          }, "Términos para comercios aceptados.")}>Aceptar términos</button></div></div>}
        {avisosVigentes.length > 0 && <div role="alert" className={s.alerta}>
          <p><strong>{cocina ? "Pedido por preparar" : avisosVigentes.length === 1 ? "Nuevo pedido" : avisosVigentes.length + " pedidos nuevos"}</strong> {avisosVigentes.map(a => a.referencia).join(", ")}</p>
          <div className={s.botones}><button className={s.primario} onClick={() => { setVista("Pedidos"); setFiltro("Activos"); setError(""); setAviso(""); avisos.descartar(); void cargar(); }}>Ver pedidos</button>
            <button className={s.secundario} onClick={avisos.descartar}>Entendido</button></div></div>}
        <div className={s.titulo}><p className={s.contador} role="status">{avisos.pendientes.length > 0
          ? avisos.pendientes.length + (cocina ? " por preparar" : " por aceptar") : (cocina ? "Nada por preparar" : "Nada por aceptar")}</p>
          <ControlesAvisos clase={s.botones} claseBoton={s.secundario} permiso={avisos.permiso} pedirPermiso={avisos.pedirPermiso} sonido={avisos.sonido} setSonido={avisos.setSonido} /></div>
        {!cocina && vista === "Pedidos" && <AvisosPush alcance="/gestion" titulo="Avisos de pedidos nuevos" explicacion="Recibe cada pedido nuevo aunque tengas el panel cerrado."
          api={{ estado: "/api/v1/gestion/push", alta: "/api/v1/gestion/push", baja: "/api/v1/gestion/push/baja" }}/>}
        <nav aria-label="Panel del comercio" className={vistas.length > 1 ? `${s.nav} ${s.navInferior}` : s.nav}>{vistas.map(v => <button aria-current={vista === v ? "page" : undefined} key={v} onClick={() => { setVista(v); setError(""); setAviso(""); window.scrollTo({ top: 0 }); }}><IconoPanel tipo={iconoVista[v]}/><span>{v}</span>{v === "Reclamaciones" && alertasLibro > 0 && <span className={s.contador}> · {alertasLibro} {alertasLibro === 1 ? "urgente" : "urgentes"}</span>}{v === "Pedidos" && avisos.pendientes.length > 0 && <b className={s.globo} aria-hidden="true">{avisos.pendientes.length}</b>}</button>)}</nav>
        {vista === "Cupones" && <CuponesComercio api={api} alError={manejarError}/>}
        {vista === "Plan" && <PlanComercio api={api} alError={manejarError}/>}
    {vista === "Reportes" && <ReportesComercio cargar={cargarReporte} alError={manejarError}/>}
    {vista === "Reseñas" && <BandejaResenas cargar={cargarResenas} responder={responderResena} alError={manejarError}/>}
    {vista === "Tiempos" && !cocina && <TiemposGestion api={api} esDueno={personal.rol === "dueno"} alError={manejarError} alAviso={setAviso} />}
    {vista === "Marketing" && !cocina && <MarketingGestion api={api} alError={manejarError} alAviso={setAviso} />}
    {vista === "Soporte" && !cocina && <SoporteSede api={api} alError={manejarError} />}
    {vista === "Reclamaciones" && <BandejaReclamaciones titulo="Libro de Reclamaciones" cargar={cargarHojas} responder={responderHoja} alError={manejarError} alCambiar={alCambiarHojas}/>}
        {vista === "Pedidos" && <section><div className={s.titulo}><h2>Pedidos de la sede</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
          {personal.rol !== "cocina" && <DespachoExternoForm personal={personal} ocupado={ocupado} alCrear={cargar} alError={manejarError} />}
          <dl className={s.kpis} aria-label="Turno de hoy">
            <div data-tono="ocre"><dt>Nuevos</dt><dd>{cuenta("Nuevos")}</dd></div>
            <div><dt>En cocina</dt><dd>{cuenta("En cocina")}</dd></div>
            <div data-tono="hoja"><dt>Listos</dt><dd>{cuenta("Listos")}</dd></div>
            {!cocina && <div data-tono="tinta"><dt>Ventas de hoy</dt><dd>{soles(ventasHoy)}</dd><p>{deHoy.length} {deHoy.length === 1 ? "pedido" : "pedidos"}</p></div>}
          </dl>
          <div className={s.filtros} role="group" aria-label="Filtrar pedidos">{Object.keys(carriles).map(f => <button key={f} aria-pressed={filtro === f} onClick={() => setFiltro(f)}>{f}{["Nuevos", "En cocina", "Listos"].includes(f) && <span className={s.cuenta}>{cuenta(f)}</span>}</button>)}</div>
          {filtro === "Activos" && visibles.length > 0 ? <div className={s.tablero}>{columnas.map(c => {
            const enColumna = visibles.filter(p => carriles[c](p.estado));
            return <section key={c} className={s.columna} data-columna={c} aria-label={c} data-vacia={enColumna.length === 0 || undefined}>
              <h3>{c} <span className={s.cuenta}>{enColumna.length}</span></h3>
              {enColumna.length ? <div className={s.pila}>{enColumna.map(tarjeta)}</div> : <p className={s.aux}>Sin pedidos.</p>}
            </section>;
          })}</div> : <div className={s.rejilla}>{visibles.map(tarjeta)}</div>}
          {visibles.length === 0 && <p className={s.vacio}>{filtro === "Activos" ? "Todo al día: no hay pedidos en curso." : "No hay pedidos en esta vista."}</p>}</section>}
        {vista === "Carta" && <CartaGestion key={personal.sede + personal.login} personal={personal} alExpirar={manejarError} />}
        {vista === "Cierre" && <section><div className={s.titulo}><h2>Cierre de recojos</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>{cierre && <><div className={s.resumen}>
          <div><span>Cobrado en el local</span><strong>{soles(cierre.pagadoLocalCentimos)}</strong></div><div><span>Comisión de los recojos</span><strong>{soles(cierre.comisionCentimos)}</strong></div></div>
          <div className={s.resumen}>{MEDIOS_PAGO.map((medio: MedioPago) => <div key={medio}><span>{ETIQUETA_MEDIO_PAGO[medio]}</span><strong>{soles(cierre.porMedio[medio].pagadoCentimos)}</strong><p className={s.aux}>{cierre.porMedio[medio].cantidad} {cierre.porMedio[medio].cantidad === 1 ? "pedido" : "pedidos"}</p></div>)}</div>
          <p className={s.aux}>{cierre.pedidosCobrados} pedidos recogidos en esta sede. Incluye todos los cierres registrados.</p>
          <h3 className={s.subtitulo}>Yape y Plin</h3>
          <div className={s.resumen}>{([["confirmado", "Confirmados"], ["por_confirmar", "Por confirmar"], ["por_pagar", "Sin constancia"], ["rechazado", "Constancia rechazada"]] as const).map(([clave, titulo]) =>
            <div key={clave}><span>{titulo}</span><strong>{soles(cierre.pagosDigitales[clave].centimos)}</strong><p className={s.aux}>{cierre.pagosDigitales[clave].cantidad} {cierre.pagosDigitales[clave].cantidad === 1 ? "pedido" : "pedidos"}</p></div>)}</div>
          <p className={s.aux}>Pedidos con Yape o Plin de la sede que no fueron cancelados, por estado de confirmación. El dinero llega directo a la billetera del comercio.</p></>}</section>}
        {vista === "Atención" && atencion && <section><div className={s.titulo}><h2>Horarios y pausa de la sede</h2></div>
          <p className={s.aux} role="status">{atencion.abierta ? (atencion.deliveryPausado ? atencion.mensaje : `Sede abierta ahora (hoy ${atencion.horarioHoy.apertura}–${atencion.horarioHoy.cierre}).`) : atencion.mensaje}</p>
          <form key={JSON.stringify([atencion.pedidosPausados, atencion.deliveryPausado, atencion.motivoPausa, atencion.horarios])} className={s.ajustes} onSubmit={e => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const payload: Record<string, unknown> = {
              pedidosPausados: f.has("pedidosPausados"),
              deliveryPausado: f.has("deliveryPausado"),
              motivoPausa: String(f.get("motivoPausa") ?? ""),
            };
            if (personal.rol === "dueno") {
              payload.horarios = atencion.horarios.map(d => ({
                dia: d.dia,
                abierta: f.has(`dia-${d.dia}-abierta`),
                apertura: String(f.get(`dia-${d.dia}-apertura`) ?? d.apertura),
                cierre: String(f.get(`dia-${d.dia}-cierre`) ?? d.cierre),
              }));
            }
            void operar(async () => { await api("atencion", "PATCH", payload); await cargar(); }, "Atención de la sede actualizada.");
          }}>
            <fieldset className={s.camposCarta}><legend>Pausa temporal en el turno</legend>
              <label className={s.check}><input type="checkbox" name="pedidosPausados" defaultChecked={atencion.pedidosPausados} /> Pausar todos los pedidos nuevos</label>
              <label className={s.check}><input type="checkbox" name="deliveryPausado" defaultChecked={atencion.deliveryPausado} /> Pausar solo delivery (mantener recojo)</label>
              <label>Motivo visible para clientes (opcional)<input name="motivoPausa" maxLength={160} defaultValue={atencion.motivoPausa} placeholder="Ej. Alta demanda en cocina por 20 min" /></label>
            </fieldset>
            {personal.rol === "dueno" && <fieldset className={s.camposCarta}><legend>Horario semanal (hora de Lima)</legend>
              {atencion.horarios.map(d => <div key={d.dia} className={s.grupoOpciones}>
                <label className={s.check}><input type="checkbox" name={`dia-${d.dia}-abierta`} defaultChecked={d.abierta} /> {NOMBRES_DIA[d.dia]}</label>
                <div className={s.grupoLimites}>
                  <label>Apertura<input type="time" name={`dia-${d.dia}-apertura`} defaultValue={d.apertura} required /></label>
                  <label>Cierre<input type="time" name={`dia-${d.dia}-cierre`} defaultValue={d.cierre} required /></label>
                </div>
              </div>)}
            </fieldset>}
            <button disabled={ocupado} className={s.primario}>Guardar atención</button>
          </form></section>}
        {vista === "Configuración" && config && <section><div className={s.titulo}><h2>Configuración del comercio</h2></div><form key={config.diseno + config.plan + config.mediosPago.join(",") + (config.celularBilletera ?? "") + (config.titularBilletera ?? "")} className={s.ajustes} onSubmit={e => {
          e.preventDefault(); const f = new FormData(e.currentTarget); void operar(async () => { await api("configuracion", "PATCH", { diseno: f.get("diseno"), plan: f.get("plan"), mediosPago: f.getAll("mediosPago"),
            celularBilletera: String(f.get("celularBilletera") ?? "").trim(), titularBilletera: String(f.get("titularBilletera") ?? "").trim() }); await cargar(); }, "Configuración guardada.");
        }}><label>Diseño de la web<select name="diseno" defaultValue={config.diseno}>{config.disenos.map(d => <option key={d}>{d}</option>)}</select></label>
        <label>Plan de ensayo<select name="plan" defaultValue={config.plan}><option value="Libre">Libre · sin mensualidad · 10% en vitrina</option><option value="Básico">Básico · S/ 49 al mes · 6% en vitrina</option><option value="Negocio">Negocio · S/ 99 al mes · 4% en vitrina</option><option value="Profesional">Profesional · S/ 149 al mes · 2% en vitrina</option></select></label>
        <fieldset className={s.camposCarta}><legend>Medios de pago aceptados en la sede</legend>{MEDIOS_PAGO.map((medio: MedioPago) => <label key={medio} className={s.check}><input type="checkbox" name="mediosPago" value={medio} defaultChecked={config.mediosPago.includes(medio)} /> {ETIQUETA_MEDIO_PAGO[medio]}</label>)}</fieldset>
        <fieldset className={s.camposCarta}><legend>Billetera para Yape y Plin</legend>
          <label>Celular<input name="celularBilletera" inputMode="numeric" pattern="9[0-9]{8}" maxLength={9} defaultValue={config.celularBilletera ?? ""} placeholder="9XXXXXXXX" /></label>
          <label>Titular<input name="titularBilletera" maxLength={80} defaultValue={config.titularBilletera ?? ""} placeholder="Como aparece en Yape o Plin" /></label>
          <p className={s.aux}>El comprador verá este número para pagar. {MARCA.nombre} no recibe ni mueve el dinero.</p></fieldset>
        <p className={s.aux}>La tasa se aplica a los nuevos pedidos de la vitrina. Las ventas del canal directo mantienen 0%.</p><button disabled={ocupado} className={s.primario}>Guardar configuración</button></form></section>}
      </>}
    </div>
  </main>;
}

function SoporteSede({ api, alError }: { api: <T>(ruta: string) => Promise<T>; alError: (e: unknown) => void }) {
  const [casos, setCasos] = useState<Array<{ id: string; referencia: string; motivo: string; estado: string; aprobadoCentimos: number; responsable: string; pedidoReferencia: string | null }>>([]);
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    api<{ casos: typeof casos }>("soporte")
      .then(d => setCasos(d.casos))
      .catch(alError)
      .finally(() => setCargando(false));
  }, [api, alError]);
  if (cargando) return <p role="status">Cargando incidencias…</p>;
  return (
    <section aria-label="Incidencias de soporte">
      <div className={s.titulo}><h2>Soporte e incidencias</h2></div>
      {casos.length === 0 ? <p className={s.vacio}>No hay casos de soporte registrados para esta sede.</p> : (
        <div className={s.rejilla}>
          {casos.map(c => (
            <article key={c.id} className={s.pedido}>
              <header className={s.fila}>
                <div><h3>{c.referencia}</h3><span className={s.aux}>Pedido {c.pedidoReferencia ?? "-"} · {c.motivo}</span></div>
                <span className={s.estado}>{c.estado}</span>
              </header>
              <p className={s.aux}>Aprobado: {soles(c.aprobadoCentimos)} · Responsable: {c.responsable}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
