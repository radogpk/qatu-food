"use client";
import { MARCA } from '../../marca';

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";
import { BandejaReclamaciones, type ListadoHojas } from "../../reclamaciones/bandeja";
import { SoporteAdmin } from "./soporte";
import { TiemposAdmin } from "./tiempos";
import { MarketingAdmin } from "./marketing";
import { SistemaAdmin } from "./sistema";
import { PilotoAdmin } from "./piloto";
import { RepartoAdmin } from "./reparto";
import { RepartidoresAdmin } from "./repartidores";
import { PromocionesEnvio } from "./promociones-envio";
import { EnviosAdmin } from "./envios";
import { ResenasAdmin } from "./resenas";
import { ReportesAdmin } from "./reportes";
import { MensualidadesAdmin } from "./mensualidades";
import { CiudadesAdmin } from "./ciudades";
import { ResumenAdmin } from "./resumen";

type Persona = { login: string; rol: "dueno" | "encargado" | "cocina"; activo: boolean; debeCambiarClave: boolean };
type Sede = { id: string; nombre: string; direccion: string; ciudad: string; productosDisponibles: number; personal: Persona[] };
type Comercio = { id: string; nombre: string; slug: string; dominio: string; categoria: string; diseno: string; plan: string;
  tasaPuntos: number; publicado: boolean; razonSocial: string | null; ruc: string | null; acompanamiento: boolean; activacionRegistrada: boolean; sedes: Sede[] };
type Listado = { comercios: Comercio[]; planes: { plan: string; tasaPuntos: number; cuotaCentimos: number }[]; disenos: string[];
  ciudades: { slug: string; nombre: string; region: string; activa: boolean }[] };
type Evento = { id: string; actor: string; accion: string; entidad: string; entidadId: string; comercio: string | null;
  antes: unknown; despues: unknown; motivo: string | null; creadoEn: string };
type Clave = { login: string; claveTemporal: string };
type Vista = "Resumen" | "Comercios" | "Nuevo comercio" | "Mensualidades" | "Ciudades" | "Reparto" | "Repartidores" | "Envío gratis" | "Envíos" | "Reseñas" | "Reportes" | "Tiempos" | "Marketing" | "Soporte" | "Piloto" | "Sistema" | "Reclamaciones" | "Correo simulado" | "Auditoría";
type Correo = { id: string; destinatario: string; asunto: string; cuerpo: string; referencia: string; creadoEn: string };
const VISTAS: Vista[] = ["Resumen", "Comercios", "Nuevo comercio", "Mensualidades", "Ciudades", "Reparto", "Repartidores", "Envío gratis", "Envíos", "Reseñas", "Reportes", "Tiempos", "Marketing", "Soporte", "Piloto", "Sistema", "Reclamaciones", "Correo simulado", "Auditoría"];

const roles = { dueno: "Dueño", encargado: "Encargado", cocina: "Cocina" };
const acciones: Record<string, string> = {
  crear_comercio: "Alta de comercio", crear_sede: "Alta de sede", crear_personal: "Alta de personal", restablecer_acceso: "Restablecimiento de acceso",
  activar_personal: "Activación de cuenta", desactivar_personal: "Desactivación de cuenta", publicar_comercio: "Publicación",
  despublicar_comercio: "Despublicación", cambiar_plan: "Cambio de plan", editar_comercio: "Edición de comercio", crear_administrador: "Alta de administrador",
  tarifa_distancia: "Tarifa por distancia", zona_poligono: "Zona de reparto", recargo_creado: "Alta de recargo", recargo_activado: "Recargo activado",
  recargo_desactivado: "Recargo desactivado", sede_ubicada: "Ubicación de sede",
};
const fecha = (v: string) => new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" }).format(new Date(v));
const porcentaje = (puntos: number) => (puntos / 100).toLocaleString("es-PE") + "%";

class Fallo extends Error { constructor(readonly estado: number, mensaje: string) { super(mensaje); } }
async function api<T>(ruta: string, method = "GET", datos?: unknown): Promise<T> {
  const r = await fetch("/api/v1/admin/" + ruta, { method, cache: "no-store", credentials: "same-origin",
    headers: datos === undefined ? undefined : { "Content-Type": "application/json" }, body: datos === undefined ? undefined : JSON.stringify(datos) })
    .catch(() => { throw new Error("Se perdió la conexión. Vuelve a intentarlo."); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Fallo(r.status, j.error ?? "No se pudo completar la operación.");
  return j;
}
const valor = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const cargarHojas = () => api<ListadoHojas>("reclamaciones");
const responderHoja = (numero: string, respuesta: string) => api("reclamaciones/" + encodeURIComponent(numero) + "/respuesta", "POST", { respuesta });

/** Bandeja local: muestra lo que se habría enviado por correo; en esta versión no sale ningún mensaje. */
function CorreoSimulado({ alError }: { alError: (e: unknown) => void }) {
  const [correos, setCorreos] = useState<Correo[] | null>(null);
  const [sms, setSms] = useState<{ id: string; destinatario: string; cuerpo: string; creadoEn: string }[]>([]);
  const [push, setPush] = useState<{ id: string; dispositivo: string; plataforma: string; titulo: string; cuerpo: string; creadoEn: string }[]>([]);
  const [bandeja, setBandeja] = useState<{ proveedor: string; avisos: { id: string; evento: string; destino: string; canal: string; titulo: string; cuerpo: string; urgente: boolean; estado: string; detalle: string | null; creadoEn: string }[] } | null>(null);
  const recargar = useCallback(async () => {
    try {
      const [c, m, p, b] = await Promise.all([api<{ correos: Correo[] }>("correos"), api<{ mensajes: typeof sms }>("sms"), api<typeof push>("push"), api<NonNullable<typeof bandeja>>("avisos-push")]);
      setCorreos(c.correos); setSms(m.mensajes); setPush(p); setBandeja(b);
    } catch (e) { alError(e); }
  }, [alError]);
  useEffect(() => { void recargar(); }, [recargar]);
  return <section><div className={s.titulo}><h2>Correo simulado</h2><button className={s.secundario} onClick={() => void recargar()}>Actualizar</button></div>
    <p className={s.aux}>Copias de hojas y respuestas que se enviarían al consumidor. En la versión local no se envía ningún correo.</p>
    {!correos ? <p role="status">Cargando…</p> : correos.length === 0 ? <p className={s.vacio}>Sin mensajes.</p>
      : <ol className={s.lineas} aria-label="Mensajes simulados">{correos.map(c => <li key={c.id}><details className={s.detalle}>
        <summary>{c.asunto} · {c.destinatario} · {fecha(c.creadoEn)}</summary><pre className={s.correo}>{c.cuerpo}</pre></details></li>)}</ol>}
    <h3 className={s.subtitulo}>SMS simulados</h3>
    <p className={s.aux}>Códigos de ingreso de compradores. En la versión local no se envía ningún SMS.</p>
    {sms.length === 0 ? <p className={s.vacio}>Sin SMS.</p>
      : <ol className={s.lineas} aria-label="SMS simulados">{sms.map(m => <li key={m.id}><b>{m.destinatario}</b> · {fecha(m.creadoEn)} · {m.cuerpo}</li>)}</ol>}
    <h3 className={s.subtitulo}>Push simulados</h3>
    <p className={s.aux}>Avisos de estado a los dispositivos registrados desde el seguimiento. En la versión local no sale ninguna notificación.</p>
    {push.length === 0 ? <p className={s.vacio}>Sin avisos push.</p>
      : <ol className={s.lineas} aria-label="Push simulados">{push.map(m => <li key={m.id}><b>{m.titulo}</b> · {m.cuerpo} · {m.plataforma} {m.dispositivo} · {fecha(m.creadoEn)}</li>)}</ol>}
    <h3 className={s.subtitulo}>Avisos push (bandeja de salida)</h3>
    <p className={s.aux}>Ofertas a repartidores, pedidos nuevos a los locales y estados a compradores. Proveedor: <b>{bandeja?.proveedor ?? "…"}</b>. Los servicios de avisos de Google, Microsoft, Mozilla o Apple son externos: sus avisos quedan «retenidos» hasta que se autorice publicar.</p>
    {!bandeja || bandeja.avisos.length === 0 ? <p className={s.vacio}>Sin avisos en la bandeja.</p>
      : <ol className={s.lineas} aria-label="Bandeja de avisos push">{bandeja.avisos.map(a => <li key={a.id}><b>{a.titulo}</b> · {a.cuerpo} · {a.destino} por {a.canal}{a.urgente ? " · urgente" : ""} · <b>{a.estado}</b>{a.detalle ? " (" + a.detalle + ")" : ""} · {fecha(a.creadoEn)}</li>)}</ol>}
  </section>;
}

function TarjetaComercio({ c, planes, ciudades, ocupado, operar, mostrarClave }: {
  c: Comercio; planes: Listado["planes"]; ciudades: Listado["ciudades"]; ocupado: boolean;
  operar: (tarea: () => Promise<unknown>, mensaje: string) => Promise<boolean>; mostrarClave: (k: Clave) => void;
}) {
  const [despublicando, setDespublicando] = useState(false);
  return <article className={s.pedido} aria-labelledby={"c-" + c.id}>
    <header className={s.fila}><div><h3 id={"c-" + c.id}>{c.nombre}</h3><p className={s.aux}>{c.categoria} · /{c.slug} · {c.dominio} · {c.id}</p>
      <p className={s.aux}>{c.razonSocial && c.ruc ? c.razonSocial + " · RUC " + c.ruc : "Falta razón social o RUC"}</p></div>
      <span className={s.estado}>{c.publicado ? "Publicado" : "Borrador"}</span></header>
    <form className={s.botones} aria-label={"Plan de " + c.nombre} onSubmit={e => { e.preventDefault();
      void operar(() => api("comercios/" + c.id, "PATCH", { plan: valor(new FormData(e.currentTarget), "plan") }), "Plan actualizado."); }}>
      <label>Plan<select name="plan" defaultValue={c.plan}>{planes.map(p => <option key={p.plan} value={p.plan}>{p.plan} · {p.cuotaCentimos ? "S/ " + p.cuotaCentimos / 100 + " al mes" : "sin mensualidad"} · {porcentaje(p.tasaPuntos)} en vitrina</option>)}</select></label>
      <button className={s.secundario} disabled={ocupado}>Guardar plan</button></form>
    <div className={s.botones} aria-label={"Servicios de " + c.nombre} role="group">
      <button className={s.secundario} aria-pressed={c.acompanamiento} disabled={ocupado} onClick={() => void operar(() => api("comercios/" + c.id + "/acompanamiento", "PATCH", { activo: !c.acompanamiento }),
        c.acompanamiento ? "Acompañamiento retirado." : "Acompañamiento activado.")}>{c.acompanamiento ? "Retirar acompañamiento" : "Activar acompañamiento (S/ 100 al mes)"}</button>
      {c.activacionRegistrada ? <span className={s.aux}>Activación delegada registrada</span>
        : <button className={s.secundario} disabled={ocupado} onClick={() => void operar(() => api("comercios/" + c.id + "/activacion", "POST", {}), "Activación delegada registrada (S/ 149).")}>Registrar activación delegada (S/ 149)</button>}
    </div>
    <div className={s.botones}>
      {!c.publicado && <button className={s.primario} disabled={ocupado} onClick={() => void operar(() => api("comercios/" + c.id, "PATCH", { publicado: true }), c.nombre + " publicado.")}>Publicar</button>}
      {c.publicado && !despublicando && <button className={s.secundario} disabled={ocupado} onClick={() => setDespublicando(true)}>Despublicar</button>}
    </div>
    {despublicando && <form className={s.confirmar} aria-label={"Despublicar " + c.nombre} onSubmit={async e => { e.preventDefault();
      if (await operar(() => api("comercios/" + c.id, "PATCH", { publicado: false, motivo: valor(new FormData(e.currentTarget), "motivo") }), c.nombre + " despublicado.")) setDespublicando(false); }}>
      <label>Motivo de la despublicación<input name="motivo" required maxLength={300} /></label>
      <p className={s.aux}>La vitrina y la web dejan de aceptar pedidos nuevos. Los pedidos en curso, el seguimiento y la liquidación continúan.</p>
      <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar despublicación</button>
        <button type="button" className={s.secundario} onClick={() => setDespublicando(false)}>Volver</button></div></form>}
    {c.sedes.map(sede => <section key={sede.id} aria-label={"Sede " + sede.nombre} className={s.detalle}>
      <h4>{sede.nombre} <span className={s.aux}>· {sede.id} · {sede.direccion} · {ciudades.find(x => x.slug === sede.ciudad)?.nombre ?? sede.ciudad} · {sede.productosDisponibles} platos disponibles</span></h4>
      <ul className={s.lineas}>{sede.personal.map(p => <li key={p.login}>
        <b>{p.login}</b> · {roles[p.rol]} · {!p.activo ? "Desactivada" : p.debeCambiarClave ? "Debe cambiar la clave" : "Activa"}
        <div className={s.botones}>
          <button className={s.secundario} disabled={ocupado} onClick={() => void operar(async () => {
            mostrarClave(await api<Clave>("personal/" + encodeURIComponent(p.login) + "/restablecer", "POST", {}));
          }, "Acceso restablecido.")}>Restablecer acceso de {p.login}</button>
          <button className={s.secundario} disabled={ocupado} onClick={() => void operar(() => api("personal/" + encodeURIComponent(p.login), "PATCH", { activo: !p.activo }),
            p.activo ? "Cuenta desactivada." : "Cuenta activada.")}>{p.activo ? "Desactivar" : "Activar"} {p.login}</button>
        </div></li>)}</ul>
      <form className={s.botones} aria-label={"Agregar personal a " + sede.nombre} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
        if (await operar(async () => { mostrarClave(await api<Clave>("sedes/" + sede.id + "/personal", "POST", { login: valor(f, "login"), rol: valor(f, "rol") })); }, "Personal creado.")) form.reset(); }}>
        <label>Usuario nuevo<input name="login" required pattern="[a-z0-9][a-z0-9._\-]{2,39}" autoCapitalize="none" placeholder="cocina.sede2" /></label>
        <label>Rol<select name="rol" defaultValue="encargado"><option value="dueno">Dueño</option><option value="encargado">Encargado</option><option value="cocina">Cocina</option></select></label>
        <button className={s.secundario} disabled={ocupado}>Agregar personal</button></form>
    </section>)}
    <form className={s.botones} aria-label={"Agregar sede a " + c.nombre} onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
      if (await operar(() => api("comercios/" + c.id + "/sedes", "POST", { nombre: valor(f, "nombre"), direccion: valor(f, "direccion"), ciudad: valor(f, "ciudad") }), "Sede creada.")) form.reset(); }}>
      <label>Nombre de la nueva sede<input name="nombre" required maxLength={80} /></label>
      <label>Dirección<input name="direccion" required maxLength={160} /></label>
      <label>Ciudad<select name="ciudad" defaultValue="huamanga">{ciudades.map(x => <option key={x.slug} value={x.slug}>{x.nombre}{x.activa ? "" : " (en preparación)"}</option>)}</select></label>
      <button className={s.secundario} disabled={ocupado}>Agregar sede</button></form>
  </article>;
}

export function PanelAdministracion() {
  const [admin, setAdmin] = useState<{ login: string; requiereConfigurar2fa?: boolean } | null>(null);
  const [pendiente2fa, setPendiente2fa] = useState<{ secreto: string; otpauthUri: string } | null>(null);
  const [codConfirm2fa, setCodConfirm2fa] = useState("");
  const [codigosRec, setCodigosRec] = useState<string[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [vista, setVista] = useState<Vista>("Resumen");
  const [listado, setListado] = useState<Listado | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [clave, setClave] = useState<Clave | null>(null);
  const cajaClave = useRef<HTMLDivElement>(null);
  // Al aparecer una clave nueva se lleva la vista y el foco a ella una sola vez.
  useEffect(() => {
    if (!clave || !cajaClave.current) return;
    cajaClave.current.scrollIntoView({ block: "start" });
    cajaClave.current.focus({ preventScroll: true });
  }, [clave]);

  const manejar = useCallback((e: unknown) => {
    if (e instanceof Fallo && e.estado === 401) { setAdmin(null); setListado(null); setEventos([]); }
    setError(e instanceof Error ? e.message : "No se pudo completar la operación.");
  }, []);
  const cargar = useCallback(async () => {
    try {
      if (vista === "Auditoría") setEventos((await api<{ eventos: Evento[] }>("auditoria")).eventos);
      else if (vista === "Comercios" || vista === "Nuevo comercio" || vista === "Mensualidades" || vista === "Ciudades") setListado(await api<Listado>("comercios"));
    } catch (e) { manejar(e); }
  }, [vista, manejar]);
  useEffect(() => {
    api<{ login: string; requiereConfigurar2fa?: boolean }>("sesion").then(setAdmin).catch(() => {}).finally(() => setCargando(false));
  }, []);
  useEffect(() => { if (admin && !admin.requiereConfigurar2fa) void cargar(); }, [admin, cargar]);

  async function operar(tarea: () => Promise<unknown>, mensaje: string) {
    setOcupado(true); setError(""); setAviso("");
    try { await tarea(); setAviso(mensaje); await cargar(); return true; } catch (e) { manejar(e); return false; } finally { setOcupado(false); }
  }
  async function ingresar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const totp = valor(f, "totp") || undefined;
    await operar(async () => { await api("sesion", "POST", { login: valor(f, "login"), password: String(f.get("password")), ...(totp ? { totp } : {}) }); setAdmin(await api("sesion")); }, "");
  }
  async function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
    const ok = await operar(async () => {
      const r = await api<{ comercio: Comercio; acceso: Clave }>("comercios", "POST", {
        nombre: valor(f, "nombre"), slug: valor(f, "slug"), categoria: valor(f, "categoria"), plan: valor(f, "plan"), diseno: valor(f, "diseno"),
        dominio: valor(f, "dominio") || undefined, razonSocial: valor(f, "razonSocial") || undefined, ruc: valor(f, "ruc") || undefined, sede: { nombre: valor(f, "sede"), direccion: valor(f, "direccion"), ciudad: valor(f, "ciudad") }, dueno: { login: valor(f, "dueno") },
      });
      setClave(r.acceso);
    }, "Comercio creado como borrador. El dueño debe cargar su carta antes de publicar.");
    if (ok) { form.reset(); setVista("Comercios"); }
  }

  return <main className={s.panel}><div className={s.contenido}>
    {error && <p role="alert" className={s.error}>{error}</p>}{aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    {clave && <div className={s.claveTemporal} role="status" aria-label="Clave temporal" tabIndex={-1} ref={cajaClave}>
      <p>Clave temporal de <b>{clave.login}</b>: <strong data-testid="clave-temporal">{clave.claveTemporal}</strong></p>
      <p className={s.aux}>Entrégala en persona. Se pedirá cambiarla al ingresar y no se volverá a mostrar.</p>
      <div className={s.botones}><button className={s.secundario} onClick={() => setClave(null)}>Ya la entregué</button></div></div>}
    {cargando ? <p role="status">Abriendo la administración…</p> : !admin ? <section className={s.login}>
      <div className={s.loginIntro}><span className={s.marca}>{MARCA.nombre}</span><h1>Administración de la plataforma</h1><p>Acceso exclusivo del equipo de {MARCA.nombre}.</p></div>
      <form onSubmit={ingresar} className={s.formulario}><label>Usuario<input name="login" required autoComplete="username" autoCapitalize="none" /></label>
        <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
        <label>Código 2FA (si está activo)<input name="totp" autoComplete="one-time-code" placeholder="6 dígitos o código de recuperación" /></label>
        <button className={s.primario} disabled={ocupado}>Ingresar</button></form></section> : admin.requiereConfigurar2fa ? <section className={s.login} aria-label="Configuración obligatoria de 2FA">
      <div className={s.loginIntro}><span className={s.marca}>{MARCA.nombre} · Seguridad</span><h1>Configura tu verificación en dos pasos (2FA)</h1><p>Es obligatoria para usar la administración de {MARCA.nombre}.</p></div>
      {!pendiente2fa && !codigosRec && <div className={s.botones}>
        <button className={s.primario} disabled={ocupado} onClick={() => void operar(async () => { setPendiente2fa(await api("seguridad/2fa", "POST", {})); }, "Secreto generado. Escanea o copia la clave y confirma con tu primer código.")}>Generar secreto 2FA</button>
        <button className={s.secundario} disabled={ocupado} onClick={() => void operar(async () => { await api("sesion", "DELETE"); setAdmin(null); }, "")}>Cerrar sesión</button>
      </div>}
      {pendiente2fa && !codigosRec && <form className={s.formulario} onSubmit={e => { e.preventDefault(); void operar(async () => { const r = await api<{ codigosRecuperacion: string[] }>("seguridad/2fa/confirmar", "POST", { codigo: codConfirm2fa }); setCodigosRec(r.codigosRecuperacion); setPendiente2fa(null); }, "2FA confirmado. Guarda tus códigos de recuperación."); }}>
        <p>Secreto Base32: <code>{pendiente2fa.secreto}</code></p>
        <p style={{ wordBreak: "break-all" }}>URI otpauth: <code>{pendiente2fa.otpauthUri}</code></p>
        <label>Código de 6 dígitos de tu app 2FA<input required value={codConfirm2fa} onChange={e => setCodConfirm2fa(e.target.value)} inputMode="numeric" placeholder="123456" /></label>
        <button className={s.primario} disabled={ocupado}>Confirmar 2FA</button>
      </form>}
      {codigosRec && <div className={s.confirmar}>
        <h2>Códigos de recuperación (un solo uso)</h2>
        <p>Guárdalos en un lugar seguro; no se volverán a mostrar.</p>
        <ul>{codigosRec.map(c => <li key={c}><code>{c}</code></li>)}</ul>
        <button className={s.primario} onClick={() => { setCodigosRec(null); setAdmin(prev => prev ? { ...prev, requiereConfigurar2fa: false } : prev); }}>Continuar al panel</button>
      </div>}
    </section> : <>
      <header className={s.cabecera}><div><span className={s.marca}>{MARCA.nombre} · Administración</span><h1>Administración</h1><p>{admin.login}</p></div>
        <div className={s.botones}><button className={s.secundario} disabled={ocupado} onClick={() => void operar(async () => { await api("sesion", "DELETE"); setAdmin(null); }, "")}>Cerrar sesión</button></div></header>
      <nav aria-label="Administración" className={s.nav}>{VISTAS.map(v =>
        <button key={v} aria-current={vista === v ? "page" : undefined} onClick={() => { setVista(v); setError(""); setAviso(""); }}>{v}</button>)}</nav>
      {vista === "Comercios" && listado && <section><div className={s.titulo}><h2>Comercios</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
        <div className={s.rejilla}>{listado.comercios.map(c => <TarjetaComercio key={c.id} c={c} planes={listado.planes} ciudades={listado.ciudades} ocupado={ocupado} operar={operar} mostrarClave={setClave} />)}</div></section>}
      {vista === "Nuevo comercio" && listado && <section><div className={s.titulo}><h2>Alta de comercio</h2></div>
        <form className={s.ajustes} aria-label="Alta de comercio" onSubmit={crear}>
          <fieldset className={s.camposCarta}><legend>Comercio</legend>
            <label>Nombre comercial<input name="nombre" required minLength={2} maxLength={80} /></label>
            <label>Identificador web<input name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" autoCapitalize="none" placeholder="caldos-dona-rosa" /></label>
            <label>Categoría<input name="categoria" required maxLength={40} defaultValue="Restaurante" /></label>
            <label>Plan<select name="plan" defaultValue={listado.planes[0]?.plan}>{listado.planes.map(p => <option key={p.plan} value={p.plan}>{p.plan} · {p.cuotaCentimos ? "S/ " + p.cuotaCentimos / 100 + " al mes" : "sin mensualidad"} · {porcentaje(p.tasaPuntos)} en vitrina</option>)}</select></label>
            <label>Diseño de la web<select name="diseno" defaultValue="general-v1">{listado.disenos.map(d => <option key={d}>{d}</option>)}</select></label>
            <label>Razón social<input name="razonSocial" maxLength={160} placeholder="Necesaria para publicar" /></label>
            <label>RUC<input name="ruc" inputMode="numeric" pattern="(10|15|17|20)[0-9]{9}" maxLength={11} placeholder="11 dígitos" /></label>
            <label>Dominio propio (opcional)<input name="dominio" maxLength={120} autoCapitalize="none" placeholder="Se usa identificador.test si lo dejas vacío" /></label>
          </fieldset>
          <fieldset className={s.camposCarta}><legend>Primera sede y dueño</legend>
            <label>Nombre de la sede<input name="sede" required maxLength={80} defaultValue="Sede principal" /></label>
            <label>Dirección de la sede<input name="direccion" required maxLength={160} /></label>
            <label>Ciudad<select name="ciudad" defaultValue="huamanga">{listado.ciudades.map(x => <option key={x.slug} value={x.slug}>{x.nombre}{x.activa ? "" : " (en preparación)"}</option>)}</select></label>
            <label>Usuario del dueño<input name="dueno" required pattern="[a-z0-9][a-z0-9._\-]{2,39}" autoCapitalize="none" placeholder="dueno.donarosa" /></label>
          </fieldset>
          <p className={s.aux}>El comercio queda como borrador. Se genera una clave temporal para el dueño, que la cambia al ingresar y carga su carta desde el panel.</p>
          <button className={s.primario} disabled={ocupado}>Crear comercio</button></form></section>}
      {vista === "Tiempos" && <TiemposAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Marketing" && <MarketingAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Soporte" && <SoporteAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Piloto" && <PilotoAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Sistema" && <SistemaAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Reclamaciones" && <BandejaReclamaciones titulo={`Libro de Reclamaciones de ${MARCA.nombre}`} cargar={cargarHojas} responder={responderHoja} alError={manejar}/>}
      {vista === "Correo simulado" && <CorreoSimulado alError={manejar}/>}
      {vista === "Ciudades" && listado && <CiudadesAdmin api={api} ciudades={listado.ciudades} alError={manejar} alAviso={setAviso} alCambiar={cargar}/>}
      {vista === "Mensualidades" && listado && <MensualidadesAdmin api={api} comercios={listado.comercios} alError={manejar} alAviso={setAviso}/>}
      {vista === "Reparto" && <RepartoAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Repartidores" && <RepartidoresAdmin api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Envío gratis" && <PromocionesEnvio api={api} alError={manejar} alAviso={setAviso}/>}
      {vista === "Envíos" && <EnviosAdmin api={api} alError={manejar} alAviso={setAviso}/>}
    {vista === "Reseñas" && <ResenasAdmin api={api} alError={manejar} alAviso={setAviso}/>}
    {vista === "Resumen" && <ResumenAdmin api={api} alError={manejar} ir={v => { setVista(v); setError(""); setAviso(""); }}/>}
    {vista === "Reportes" && <ReportesAdmin api={api} alError={manejar}/>}
      {vista === "Auditoría" && <section><div className={s.titulo}><h2>Auditoría de cambios</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
        <ol className={s.lineas} aria-label="Eventos de auditoría">{eventos.map(ev => <li key={ev.id} data-accion={ev.accion}>
          <b>{acciones[ev.accion] ?? ev.accion}</b> · {ev.entidad} {ev.entidadId} · {ev.actor} · {fecha(ev.creadoEn)}
          {ev.motivo && <> · Motivo: {ev.motivo}</>}
          {ev.despues != null && <details><summary>Detalle</summary><pre className={s.aux}>{JSON.stringify({ antes: ev.antes, despues: ev.despues }, null, 2)}</pre></details>}
        </li>)}</ol>{eventos.length === 0 && <p className={s.vacio}>Sin eventos.</p>}</section>}
    </>}
  </div></main>;
}
