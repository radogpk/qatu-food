"use client";
import { MARCA } from '../../marca';

import { useCallback, useEffect, useState } from "react";
import s from "./panel.module.css";
import { soles } from "./reportes";
import { DesgloseEstado, nombreMes, NumeroComprobante, SITUACION, type Comprobante, type EstadoCuenta } from "../admin/mensualidades";

type PlanComercio = { plan: string; tasaPuntos: number; cuotaCentimos: number | null; acompanamiento: boolean; acompanamientoCentimos: number;
  pagosEnLinea?: boolean;
  estados: (Omit<EstadoCuenta, "pagos"> & { pagos: { id: string; importeCentimos: number; medio: string; referencia: string; fecha: string;
    comprobante: Pick<Comprobante, "numero" | "numeroManual" | "tipo" | "estado" | "simulado"> | null }[] })[] };
const RESULTADO: Record<string, string> = { aprobada: "Pago aprobado en la pasarela simulada. Tu comprobante simulado ya figura abajo.",
  rechazada: "La pasarela simulada rechazó el pago. No se registró ningún cobro.", vencida: "El pago en línea venció. Empieza otro.",
  conflicto: `El saldo cambió antes de confirmar el pago. ${MARCA.nombre} revisará y devolverá el cobro.`, error: "La pasarela no respondió. Vuelve a intentarlo." };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;
const porcentaje = (puntos: number) => (puntos / 100).toLocaleString("es-PE", { maximumFractionDigits: 2 }) + " %";

/** 022 · Plan del comercio y estados de cuenta mensuales. Solo el dueño; la emisión y los pagos los registra AYP. */
export function PlanComercio({ api, alError }: { api: Api; alError: (e: unknown) => void }) {
  const [datos, setDatos] = useState<PlanComercio | null>(null);
  const [resultado, setResultado] = useState("");
  const [pagando, setPagando] = useState(false);
  useEffect(() => { setResultado(RESULTADO[new URLSearchParams(window.location.search).get("pago") ?? ""] ?? ""); }, []);
  async function pagarEnLinea(estado: string) {
    setPagando(true);
    try { window.location.assign((await api<{ url: string }>("plan/pago-en-linea", "POST", { estado })).url); }
    catch (e) { alError(e); setPagando(false); }
  }
  const cargar = useCallback(async () => { try { setDatos(await api<PlanComercio>("plan")); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  if (!datos) return <p role="status">Cargando plan…</p>;
  return <section>
    <div className={s.titulo}><h2>Plan y mensualidad</h2></div>
    {resultado && <p className={s.aviso} role="status">{resultado}</p>}
    <dl className={s.resumenCifras} aria-label="Plan vigente">
      <div><dt>Plan</dt><dd>{datos.plan}</dd></div>
      <div><dt>Mensualidad</dt><dd>{datos.cuotaCentimos === null ? "—" : soles(datos.cuotaCentimos)}</dd></div>
      <div><dt>Comisión en la vitrina</dt><dd>{porcentaje(datos.tasaPuntos)}</dd></div>
      <div><dt>Acompañamiento</dt><dd>{datos.acompanamiento ? soles(datos.acompanamientoCentimos) + " al mes" : "No contratado"}</dd></div>
    </dl>
    <p className={s.aux}>Las ventas de tu web propia no pagan comisión. Si cambias de plan a mitad de mes, ese mes se cobra la mensualidad más alta de los planes que tuviste.</p>
    <div className={s.titulo}><h3>Estados de cuenta</h3></div>
    {!datos.estados.length ? <p className={s.vacio}>Aún no hay estados de cuenta. {MARCA.nombre} los emite al terminar cada mes.</p>
      : datos.estados.map(e => <article key={e.id} className={s.pedido} aria-labelledby={"mes-" + e.id}>
        <header className={s.fila}><h4 id={"mes-" + e.id}>{nombreMes(e.periodo)}</h4>
          <span className={s.estado} data-estado={e.situacion === "pagado" ? "listo" : e.situacion === "parcial" ? "confirmado" : "recibido"}>{SITUACION[e.situacion]}</span></header>
        <DesgloseEstado e={{ ...e, pagos: [] }}/>
        {e.pagos.length > 0 && <ul className={s.lineas} aria-label={"Pagos de " + nombreMes(e.periodo)}>{e.pagos.map(p => <li key={p.id}><b>{soles(p.importeCentimos)}</b> · {p.fecha} · {p.referencia}{p.comprobante && <NumeroComprobante c={p.comprobante}/>}</li>)}</ul>}
        {e.saldoCentimos > 0 && datos.pagosEnLinea !== false && <div className={s.botones}><button className={s.primario} disabled={pagando} onClick={() => void pagarEnLinea(e.id)}>
          Pagar {soles(e.saldoCentimos)} en línea</button><span className={s.aux}>Pasarela simulada: no se cobra nada.</span></div>}
      </article>)}
  </section>;
}
