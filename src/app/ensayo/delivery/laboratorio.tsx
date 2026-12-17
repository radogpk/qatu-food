"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { soles } from "../../../gestion/modelo";
import s from "./laboratorio.module.css";

type Catalogo = {
  productos: { id:string; nombre:string; precio:number; sede:string; comercio:string }[];
  franjas: { zona:string; franja:string }[];
  dia:string;
};
type Cotizacion = {token:string;subtotal:number;envio:number;total:number;vence:string};
type Finanzas = {esperado:number;comercio:number;operador:number;comision:number;despacho:number;rendido:number|null;ajuste:number|null;motivoAjuste:string|null;diferencia:number|null};
type Viaje = {referencia:string;pedido:string;producto:string;cantidad:number;origen:string;zona:string;franja:string;dia:string;estado:string;motivo:string|null;finanzas?:Finanzas};
type Turno = {personal:{login:string;sede:string;rol:string};viajes:Viaje[]};
type Operacion = (ruta:string,datos:Record<string,unknown>,resolver:(resultado:Record<string,unknown>)=>Promise<void>|void) => Promise<boolean>;
class ErrorApi extends Error { status:number; constructor(status:number,mensaje:string) { super(mensaje);this.status=status; } }

async function consultar<T>(ruta:string,datos?:Record<string,unknown>):Promise<T> {
  const respuesta = await fetch("/api/v1/ensayo-delivery/" + ruta, {
    method:datos ? "POST":"GET", cache:"no-store", credentials:"same-origin",
    headers:datos ? {"Content-Type":"application/json"}:undefined,body:datos ? JSON.stringify(datos):undefined,
  });
  const json = await respuesta.json();
  if (!respuesta.ok) throw new ErrorApi(respuesta.status,json.error || "El ensayo no pudo completarse.");
  return json;
}

const acciones:Record<string,string[]> = {solicitado:["aceptar","rechazar"],aceptado:["retirar","incidencia"],retirado:["entregar","incidencia"]};
const etiquetas:Record<string,string> = {aceptar:"Aceptar viaje",rechazar:"Rechazar",retirar:"Registrar retiro",entregar:"Registrar entrega",incidencia:"Informar incidencia",cerrar:"Registrar rendición",ajustar:"Registrar ajuste"};
function centimos(valor:string) {
  const [entero,decimal=""] = valor.trim().replace(",",".").split(".");
  const signo = entero.startsWith("-") ? -1 : 1;
  return signo * (Math.abs(Number(entero))*100 + Number(decimal.padEnd(2,"0")));
}

function Tarjeta({viaje,operar,actualizar,bloqueado}:{viaje:Viaje;operar:Operacion;actualizar:()=>Promise<void>;bloqueado:boolean}) {
  const [accion,setAccion] = useState("");
  const f = viaje.finanzas;
  const opciones = [...(acciones[viaje.estado] ?? [])];
  if (viaje.estado === "entregado" && f) {
    if (f.rendido === null) opciones.push("cerrar");
    else if (f.diferencia && f.ajuste === null) opciones.push("ajustar");
  }
  async function confirmar(evento:FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = new FormData(evento.currentTarget);
    const datos:Record<string,unknown> = {accion};
    if (form.has("motivo")) datos.motivo = String(form.get("motivo"));
    if (form.has("importe")) datos.importe = centimos(String(form.get("importe")));
    await operar("turno/" + encodeURIComponent(viaje.referencia),datos,async () => {setAccion("");await actualizar();});
  }
  return <article className={s.tarjeta}><div className={s.fila}><h3>{viaje.referencia}</h3><strong className={s.estado}>{viaje.estado}</strong></div>
    <p>{viaje.cantidad} × {viaje.producto} · {viaje.zona} · {viaje.franja}</p><p>{viaje.dia} · {viaje.pedido} · {viaje.origen === "directo" ? "Canal directo":"Vitrina común"}</p>
    {viaje.motivo && <p>Motivo · {viaje.motivo}</p>}
    {f && <details><summary>Importes de ensayo</summary><dl className={s.importes}>
      <dt>Contraentrega esperada</dt><dd>{soles(f.esperado)}</dd><dt>Comercio</dt><dd>{soles(f.comercio)}</dd>
      <dt>Operador</dt><dd>{soles(f.operador)}</dd><dt>Comisión de vitrina</dt><dd>{soles(f.comision)}</dd><dt>Despacho</dt><dd>{soles(f.despacho)}</dd>
      {f.rendido !== null && <><dt>Rendición</dt><dd>{soles(f.rendido)}</dd><dt>Diferencia</dt><dd>{soles(f.diferencia ?? 0)}</dd></>}
      {f.ajuste !== null && <><dt>Ajuste</dt><dd>{soles(f.ajuste)}</dd></>}
    </dl>{f.motivoAjuste && <div className={s.motivo}><strong>Motivo del ajuste</strong><p>{f.motivoAjuste}</p></div>}</details>}
    {opciones.length > 0 && <div className={s.botones}>{opciones.map(op => <button type="button" disabled={bloqueado} key={op} onClick={() => setAccion(op)}>{etiquetas[op]}</button>)}</div>}
    {accion && opciones.includes(accion) && <form key={accion} onSubmit={confirmar} className={s.form}>
      {["incidencia","rechazar","ajustar"].includes(accion) && <label>Motivo<input name="motivo" maxLength={300} required /></label>}
      {["cerrar","ajustar"].includes(accion) && <label>{accion === "cerrar" ? "Importe rendido en soles":"Ajuste en soles con signo"}
        <input name="importe" inputMode="decimal" pattern={accion === "cerrar" ? "[0-9]+([.,][0-9]{1,2})?" : "-?[0-9]+([.,][0-9]{1,2})?"} required
          defaultValue={accion === "ajustar" && f?.diferencia ? (-f.diferencia/100).toFixed(2):""}/></label>}
      <div className={s.botones}><button disabled={bloqueado} className={s.primario}>Confirmar · {etiquetas[accion]}</button><button type="button" onClick={() => setAccion("")}>Volver</button></div>
    </form>}
  </article>;
}

export function Laboratorio() {
  const [catalogo,setCatalogo] = useState<Catalogo|null>(null);
  const [turno,setTurno] = useState<Turno|null>(null);
  const [estadoTurno,setEstadoTurno] = useState("Cargando turno…");
  const [cotizacion,setCotizacion] = useState<Cotizacion|null>(null);
  const [solicitud,setSolicitud] = useState("");
  const [activo,setActivo] = useState(false);
  const ocupado = useRef(false);
  const [error,setError] = useState("");
  const [zona,setZona] = useState("");
  const actualizar = useCallback(async () => {
    try {setTurno(await consultar<Turno>("turno"));setEstadoTurno("");}
    catch(e) {
      setTurno(null);
      setEstadoTurno(e instanceof ErrorApi && e.status===401 ? "Ingresa como encargado o dueño para operar tu sede." : e instanceof Error ? e.message : "No se pudo cargar el turno.");
    }
  },[]);
  useEffect(() => {
    consultar<Catalogo>("catalogo").then(c => {setCatalogo(c);setZona(c.franjas[0]?.zona ?? "");}).catch(e => setError(e.message));
    void actualizar();
  },[actualizar]);
  const operar:Operacion = async (ruta,datos,resolver) => {
    if (ocupado.current) return false;
    ocupado.current=true;setActivo(true);setError("");
    try {
      // Una respuesta perdida mantiene el mismo intento al reintentar la acción.
      const id = "ayp.ensayo.intento." + JSON.stringify([ruta,datos]);
      const clave = sessionStorage.getItem(id) ?? crypto.randomUUID();
      sessionStorage.setItem(id,clave);
      const respuesta = await consultar<Record<string,unknown>>(ruta,{...datos,clave});
      sessionStorage.removeItem(id);
      await resolver(respuesta);return true;
    } catch(e) {setError(e instanceof Error ? e.message : "No se pudo completar la acción.");return false;}
    finally {ocupado.current=false;setActivo(false);}
  };
  async function cotizar(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!catalogo) return;
    const form = new FormData(e.currentTarget);
    const p = catalogo.productos.find(p => p.id === form.get("producto"));
    if (!p) return;
    await operar("cotizar",{sede:p.sede,producto:p.id,cantidad:Number(form.get("cantidad")),origen:form.get("origen"),zona,franja:form.get("franja"),dia:form.get("dia")}, r => setCotizacion(r as Cotizacion));
  }
  const zonas = [...new Set(catalogo?.franjas.map(f => f.zona) ?? [])];
  const franjas = zona === "Fuera de cobertura" ? ["Almuerzo"] : catalogo?.franjas.filter(f => f.zona === zona).map(f => f.franja) ?? [];
  return <main className={s.laboratorio}><div className={s.contenido}>
    <header><a href="/gestion">← Panel del comercio</a><h1>Ensayo de reparto</h1><p>Prueba el despacho y la rendición con datos ficticios. Cada importe representa una simulación local.</p></header>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <section className={s.pedidos}><div><h2>Cotizar un envío</h2><p>Elige el producto, la zona y el turno del operador de prueba.</p></div>
    {catalogo && catalogo.productos.length > 0 && <form className={s.form} onSubmit={cotizar} onChange={() => {setCotizacion(null);setSolicitud("");}}>
      <label>Producto y sede<select name="producto">{catalogo.productos.map(p => <option value={p.id} key={p.id}>{p.comercio} · {p.nombre} · {soles(p.precio)}</option>)}</select></label>
      <div className={s.par}><label>Cantidad<input name="cantidad" type="number" min="1" step="1" required defaultValue="1"/></label><label>Origen<select name="origen"><option value="directo">Canal directo</option><option value="marketplace">Vitrina común</option></select></label></div>
      <div className={s.par}><label>Zona<select value={zona} onChange={e => setZona(e.target.value)}>{[...zonas,"Fuera de cobertura"].map(z => <option key={z}>{z}</option>)}</select></label>
        <label>Franja<select key={zona} name="franja">{franjas.map(f => <option key={f}>{f}</option>)}</select></label></div>
      <label>Fecha del ensayo<input type="date" name="dia" required defaultValue={catalogo.dia} /></label><button className={s.primario} disabled={activo}>Cotizar</button>
    </form>}
    {catalogo && catalogo.productos.length === 0 && <p>La carta de ensayo no tiene productos disponibles.</p>}
    {cotizacion && <div className={s.cotizacion}><h3>Cotización</h3><dl className={s.importes}><dt>Productos</dt><dd>{soles(cotizacion.subtotal)}</dd><dt>Envío</dt><dd>{soles(cotizacion.envio)}</dd><dt>Total</dt><dd>{soles(cotizacion.total)}</dd></dl>
      <p>Vigente hasta {new Intl.DateTimeFormat("es-PE",{hour:"2-digit",minute:"2-digit",timeZone:"America/Lima"}).format(new Date(cotizacion.vence))} de Lima.</p>
      <button className={s.primario} disabled={activo} onClick={() => void operar("solicitar",{token:cotizacion.token}, async r => {setSolicitud(String(r.referencia));setCotizacion(null);await actualizar();})}>Solicitar reparto de prueba</button></div>}
    {solicitud && <p role="status">Solicitud registrada · <strong>{solicitud}</strong></p>}</section>
    <section><div className={s.fila}><h2>Turno de reparto</h2><button onClick={() => void actualizar()}>Actualizar turno</button></div>
      {estadoTurno && <p className={s.inicio}>{estadoTurno} <a href="/gestion">Abrir gestión</a></p>}
      {turno && <><p>Sede {turno.personal.sede} · {turno.personal.login}</p><div className={s.viajes}>{turno.viajes.map(v => <Tarjeta key={v.referencia} viaje={v} operar={operar} actualizar={actualizar} bloqueado={activo}/>)}</div>{!turno.viajes.length && <p>Tu sede aún no tiene solicitudes de ensayo.</p>}</>}
    </section>
  </div></main>;
}
