"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ControlesAvisos, notificar, usePermisoNotificaciones } from "../avisos/cliente";
import { suscribirEsteNavegador } from "../avisos/push-cliente";
import { describirPago, type MedioPago } from "../lib/pagos";
import { Flor, Icono, Marco, soles } from "../webs/identidad";
import { type Destino, type Linea, pedir } from "./carrito";
import { fechaCorta } from "./entrega";
import { PagoDigital, type PagoSeguimiento } from "./pago-digital";
import { RepartoEnVivo, type EnVivo } from "./en-vivo";
import { CalificarPedido, type ResenaPedido } from "./resena";
import { AyudaPedido, type CasoSoporteResumen } from "../soporte/AyudaPedido";
import { ChatPedido } from "../soporte/ChatPedido";
import { MARCA } from "../marca";

type Datos = { reference: string; status: string; totalCents: number; branchId: string; address: string; items: Linea[];
  modo?: string; productosCentimos?: number; envioCentimos?: number; promocionEnvioCentimos?: number; entrega?: (Destino & { estado: string }) | null;
  medioPago?: MedioPago; pagaConCentimos?: number | null; vueltoCentimos?: number | null; pago?: PagoSeguimiento; enVivo?: EnVivo;
  etaMin?: number | null; etaRango?: string; programadoPara?: string | null; retrasoGrave?: boolean; polilinea?: [number, number][] | null;
  descuentoCentimos?: number; saldoUsadoCentimos?: number; resena?: ResenaPedido; puedeResenar?: boolean; conReparto?: boolean;
  puedeCancelar?: boolean; puedeReportar?: boolean; casos?: CasoSoporteResumen[] };
const avisoPago: Record<string, string> = { confirmado: "Pago confirmado por el comercio", rechazado: "El comercio no pudo confirmar tu pago" };
const estados: Record<string, string> = { programado: "Programado", recibido: "Recibido", confirmado: "Confirmado", "en preparación": "En preparación", listo: "Listo para recoger", recogido: "Recogido", rechazado: "Rechazado", cancelado: "Cancelado", entregado: "Entregado" };
const reparto: Record<string, string> = { solicitado: "Se solicitó el reparto", aceptado: "Reparto aceptado", retirado: "En camino", entregado: "Entregado", rechazado: "Reparto rechazado", incidencia: "Incidencia en el reparto", cancelado: "Reparto cancelado" };

/** Pasos del pedido con la flor del retablo: los alcanzados florecen en ocre y el actual en arcilla. */
function Pasos({ status, delivery, enCamino }: { status: string; delivery: boolean; enCamino: boolean }) {
  const nombres = delivery ? ["Recibido", "Confirmado", "Preparando", "En camino", "Entregado"] : ["Recibido", "Confirmado", "Preparando", "Listo", "Recogido"];
  const indice = delivery
    ? ({ recibido: 0, confirmado: 1, "en preparación": 2, listo: enCamino ? 3 : 2, recogido: 3, entregado: 4 } as Record<string, number>)[status] ?? 0
    : ({ recibido: 0, confirmado: 1, "en preparación": 2, listo: 3, recogido: 4, entregado: 4 } as Record<string, number>)[status] ?? 0;
  return <ol className="ayp-pasos" aria-label="Avance del pedido" style={{ "--pasos": nombres.length, "--avance": indice / (nombres.length - 1) } as CSSProperties}>
    {nombres.map((n, i) => <li key={n} data-estado={i < indice ? "hecho" : i === indice ? "actual" : "pendiente"} className={i === nombres.length - 1 ? "final" : undefined} aria-current={i === indice ? "step" : undefined}>
      <span className="flor"><Flor/></span>{n}</li>)}
  </ol>;
}

export function Seguimiento({ token }: { token: string }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [cambio, setCambio] = useState("");
  const ultimo = useRef<string | null>(null);
  const { permiso, pedirPermiso } = usePermisoNotificaciones("/seguimiento");
  // Anuncia cada cambio de estado del pedido o del reparto; la primera lectura no avisa.
  useEffect(() => {
    if (!datos) return;
    const envioActual = datos.modo === "delivery" ? datos.entrega : null;
    const clave = datos.status + "|" + (envioActual?.estado ?? "") + "|" + (datos.pago?.estado ?? "");
    const anterior = ultimo.current;
    ultimo.current = clave;
    if (anterior === null || anterior === clave) return;
    const [estadoAntes, repartoAntes] = anterior.split("|");
    const soloPago = estadoAntes === datos.status && repartoAntes === (envioActual?.estado ?? "");
    const texto = soloPago ? avisoPago[datos.pago?.estado ?? ""] ?? "Pago en revisión" : envioActual && anterior.split("|")[0] === datos.status
      ? reparto[envioActual.estado] || envioActual.estado
      : envioActual && datos.status === "listo" ? "Listo para el repartidor" : estados[datos.status] || datos.status;
    setCambio("Tu pedido " + datos.reference + " ahora está: " + texto + ".");
    void notificar("Tu pedido " + datos.reference, texto, "ayp-seguimiento-" + datos.reference, "/seguimiento");
  }, [datos]);
  useEffect(() => {
    const alVolver = () => { if (!document.hidden) setVersion(v => v + 1); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, []);
  useEffect(() => {
    let activo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    async function leer() {
      try {
        const pedido = await pedir<Datos>(`/api/v1/seguimiento/${encodeURIComponent(token)}`);
        if (!activo) return;
        setDatos(pedido); setError("");
        if (!["rechazado", "recogido", "cancelado", "entregado"].includes(pedido.status)) reloj = setTimeout(leer, 10000);
      } catch (e) {
        if (activo) setError(e instanceof Error ? e.message : "No se pudo consultar el pedido.");
      }
    }
    void leer();
    return () => { activo = false; clearTimeout(reloj); };
  }, [token, version]);
  const fallo = datos && ["rechazado", "cancelado"].includes(datos.status);
  const listo = datos && ["listo", "recogido", "entregado"].includes(datos.status);
  const envio = datos?.modo === "delivery" ? datos.entrega : null;
  return <Marco><main id="principal" className="ayp-limite ayp-seguimiento">
    <a className="ayp-enlace ayp-atras" href="/"><Icono tipo="volver" size={17}/> Volver a restaurantes</a><h1>Tu pedido</h1>
    {error && <div className="ayp-aviso" role="alert">{error} <button className="ayp-enlace" onClick={() => setVersion(v => v + 1)}>Volver a consultar</button></div>}
    {!error && !datos && <div className="ayp-esqueleto" aria-hidden="false"><p role="status" className="ayp-solo-lector">Consultando estado…</p><span/><span/><span/><span/></div>}
    {datos && <article className="ayp-resumen"><div className="ayp-seccion-fila"><div><span className="ayp-tipo">Referencia del pedido</span><h2 data-testid="referencia-pedido">{datos.reference}</h2></div>
      <p role="status" data-testid="estado-pedido" className={`ayp-estado ${fallo ? "fallo" : listo ? "listo" : ""}`}><Icono tipo={fallo ? "no" : listo ? "si" : "reloj"}/>{envio && datos.status === "listo" ? "Listo para el repartidor" : estados[datos.status] || datos.status}</p></div>
      {!fallo && <Pasos status={datos.status} delivery={!!envio} enCamino={envio?.estado === "retirado"}/>}
      <p className="ayp-direccion"><Icono tipo="pin"/> Sede {datos.branchId} · {datos.address}</p>
      {datos.programadoPara && <p className="ayp-estimado" data-testid="programado-para">Programado para {new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" }).format(new Date(datos.programadoPara))}</p>}
      {datos.etaRango && !fallo && !["recogido", "entregado"].includes(datos.status) && <p className="ayp-estimado" data-testid="eta-rango-seguimiento">Tiempo estimado: <strong>{datos.etaRango}</strong></p>}
      {datos.retrasoGrave && <p role="alert" className="ayp-aviso" data-testid="alerta-retraso">Tu pedido supera en 20 min el rango estimado. Puedes solicitar ayuda en «¿Problema con tu pedido?».</p>}
      {envio && <section aria-label="Datos de entrega"><h3>Entrega a domicilio</h3><p>{envio.direccion} · {envio.zona}</p>
        <p>{fechaCorta(envio.fecha)} · {envio.franja}</p><p role="status" data-testid="estado-reparto">{reparto[envio.estado] || envio.estado}</p>
        {datos.etaMin != null && !datos.enVivo && <p className="ayp-estimado" data-testid="eta-pedido">Llega en ~{datos.etaMin} min</p>}
        {datos.enVivo && <RepartoEnVivo datos={datos.enVivo}/>}</section>}
      <ul className="ayp-resumen-productos">{datos.items.map(l => <li key={l.lineKey ?? l.productId}><span>{l.quantity} × {l.name}</span><strong>{soles(l.unitCents * l.quantity)}</strong></li>)}</ul>
      <dl className="ayp-totales">{!!datos.descuentoCentimos && <div data-testid="descuento-pedido"><dt>Descuento con cupón</dt><dd>−{soles(datos.descuentoCentimos)}</dd></div>}
        {!!datos.saldoUsadoCentimos && <div data-testid="saldo-pedido"><dt>Saldo Qatu aplicado</dt><dd>−{soles(datos.saldoUsadoCentimos)}</dd></div>}
        {envio && <><div><dt>Productos</dt><dd>{soles(datos.productosCentimos ?? 0)}</dd></div><div><dt>Envío</dt><dd>{datos.promocionEnvioCentimos ? <><s>{soles((datos.envioCentimos ?? 0) + datos.promocionEnvioCentimos)}</s> {datos.envioCentimos ? soles(datos.envioCentimos) : "Gratis"}</> : soles(datos.envioCentimos ?? 0)}</dd></div>
        {!!datos.promocionEnvioCentimos && <div className="ayp-promo-envio" data-testid="promocion-envio"><dt>Envío gratis</dt><dd>Lo paga {MARCA.nombre}: −{soles(datos.promocionEnvioCentimos)}</dd></div>}</>}
        <div className="ayp-total"><dt>Total</dt><dd>{soles(datos.totalCents)}</dd></div></dl><p className="ayp-pago"><Icono tipo="pago"/>{fallo ? "Sin cobro" : datos.pago?.estado === "confirmado" ? "Pago confirmado" : envio ? "Pago contra entrega" : datos.status === "recogido" ? "Pago registrado en el local" : "Pago al recojo"}</p>
      {!fallo && datos.medioPago && <p data-testid="medio-pago">Medio de pago · {describirPago(datos.medioPago, datos.pagaConCentimos ?? null, datos.totalCents)}</p>}
      {!fallo && datos.pago && datos.medioPago && datos.medioPago !== "efectivo" && <PagoDigital token={token} medio={datos.medioPago} total={datos.totalCents} pago={datos.pago} alEnviar={() => setVersion(v => v + 1)}/>}
      <p role="status" aria-live="polite" data-testid="aviso-cambio" className="ayp-pago">{cambio && <strong>{cambio}</strong>}</p>
      {!["rechazado", "recogido", "cancelado", "entregado"].includes(datos.status) && <>
        <p className="ayp-pago">Esta página se actualiza sola mientras tu pedido avanza.</p>
        {permiso === "default" && <ControlesAvisos clase="ayp-pago" claseBoton="ayp-boton secundaria" etiqueta="Avisos del pedido" textoActivar="Avisarme en este dispositivo" permiso={permiso} pedirPermiso={async () => { await pedirPermiso(); void suscribirEsteNavegador("/seguimiento", "/api/v1/seguimiento/" + encodeURIComponent(token) + "/push"); }} />}
        {permiso === "granted" && <p className="ayp-pago">Te avisaremos en este dispositivo cuando cambie el estado.</p>}</>}
      <button className="ayp-boton secundaria" onClick={() => setVersion(v => v + 1)}>Actualizar estado</button>
      <AyudaPedido tipo="pedido" token={token} puedeCancelar={datos.puedeCancelar} puedeReportar={datos.puedeReportar}
        items={datos.items} casos={datos.casos} alActualizar={() => setVersion(v => v + 1)}/>
      <ChatPedido endpoint={`/api/v1/seguimiento/${encodeURIComponent(token)}/chat`} canal="comprador_local"
        titulo="Chat con el local" emisorActual="comprador"/>
      {envio && <ChatPedido endpoint={`/api/v1/seguimiento/${encodeURIComponent(token)}/chat`} canal="comprador_repartidor"
        titulo="Chat con el repartidor" emisorActual="comprador"/>}
      {(datos.resena || datos.puedeResenar) && <CalificarPedido key={datos.reference} token={token} conReparto={!!datos.conReparto} existente={datos.resena}/>}
    </article>}
  </main></Marco>;
}
