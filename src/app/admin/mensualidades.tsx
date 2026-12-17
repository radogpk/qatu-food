"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "../gestion/panel.module.css";
import { soles } from "../gestion/reportes";

export type Comprobante = { id: string; numero: string; numeroManual?: string | null; tipo: string; estado: "pendiente" | "aceptado"; simulado: boolean; remiteA: string | null; error: string | null };
type Pago = { id: string; importeCentimos: number; medio: string; referencia: string; fecha: string; anulado: boolean; motivoAnulacion: string | null; registradoPor: string;
  comprobante: Comprobante | null; notaCredito: Comprobante | null };
type Intencion = { id: string; comercio: string; periodo: string; importeCentimos: number; estado: string; operacion: string | null };
const TIPO_DOC: Record<string, string> = { factura: "Factura", boleta: "Boleta", nota_credito: "Nota de crédito" };
/** 024 · Número del comprobante con su situación; siempre marcado como simulado mientras no haya proveedor real. */
export function NumeroComprobante({ c }: { c: Pick<Comprobante, "numero" | "numeroManual" | "tipo" | "estado" | "simulado"> }) {
  const num = c.numeroManual || c.numero;
  return <span> · {TIPO_DOC[c.tipo] ?? c.tipo} {num}{c.estado === "pendiente" ? " (pendiente)" : ""}{c.simulado ? " · simulado" : ""}</span>;
}
export type EstadoCuenta = { id: string; comercio: string; nombre: string; periodo: string; plan: string; cuotaCentimos: number; acompanamientoCentimos: number;
  comisionCentimos: number; pedidosVitrina: number; cargosCentimos: number; totalCentimos: number; pagadoCentimos: number; saldoCentimos: number;
  situacion: "pendiente" | "parcial" | "pagado"; pagos: Pago[] };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const MEDIOS: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", plin: "Plin", transferencia: "Transferencia" };
export const SITUACION: Record<EstadoCuenta["situacion"], string> = { pendiente: "Pendiente", parcial: "Pago parcial", pagado: "Pagado" };
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
function mesAnterior() {
  const [a, m] = hoy().split("-").map(Number);
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
}
/** «2026-11» → «Noviembre de 2026». */
export function nombreMes(periodo: string) {
  const t = new Date(periodo + "-15T12:00:00Z").toLocaleDateString("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const centimos = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? "").replace(",", ".")) * 100);

/** Desglose de un estado de cuenta; lo comparten la administración y el panel del dueño. */
export function DesgloseEstado({ e }: { e: EstadoCuenta }) {
  return <dl className={s.desglose}>
    <div><dt>Plan {e.plan}</dt><dd>{soles(e.cuotaCentimos)}</dd></div>
    {e.acompanamientoCentimos > 0 && <div><dt>Acompañamiento</dt><dd>{soles(e.acompanamientoCentimos)}</dd></div>}
    <div><dt>Comisión de vitrina · {e.pedidosVitrina} {e.pedidosVitrina === 1 ? "venta" : "ventas"}</dt><dd>{soles(e.comisionCentimos)}</dd></div>
    {e.cargosCentimos > 0 && <div><dt>Activación delegada</dt><dd>{soles(e.cargosCentimos)}</dd></div>}
    <div><dt>Total del mes</dt><dd>{soles(e.totalCentimos)}</dd></div>
    <div><dt>Saldo</dt><dd>{soles(e.saldoCentimos)}</dd></div>
  </dl>;
}

/** 022 · Estados de cuenta mensuales y pagos registrados a mano. */
export function MensualidadesAdmin({ api, comercios, alError, alAviso }: {
  api: Api; comercios: { id: string; nombre: string }[]; alError: (e: unknown) => void; alAviso: (t: string) => void;
}) {
  const [estados, setEstados] = useState<EstadoCuenta[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [anulando, setAnulando] = useState("");
  const [comprobantesManual, setComprobantesManual] = useState(false);
  const [conflictos, setConflictos] = useState<Intencion[]>([]);
  const cargar = useCallback(async () => {
    try {
      const [e, i] = await Promise.all([api<{ estados: EstadoCuenta[]; comprobantesManual?: boolean }>("estados"), api<{ intenciones: Intencion[] }>("intenciones")]);
      setEstados(e.estados); setComprobantesManual(Boolean(e.comprobantesManual)); setConflictos(i.intenciones.filter(x => x.estado === "conflicto"));
    } catch (e) { alError(e); }
  }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function hacer(tarea: () => Promise<unknown>, aviso: string) {
    setOcupado(true); alAviso("");
    try { await tarea(); alAviso(aviso); await cargar(); return true; } catch (e) { alError(e); return false; } finally { setOcupado(false); }
  }
  function emitir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    void hacer(() => api("estados", "POST", { comercio: f.get("comercio"), periodo: f.get("periodo") }), "Estado de cuenta emitido.");
  }
  function pagar(e: FormEvent<HTMLFormElement>, estado: EstadoCuenta) {
    e.preventDefault(); const formulario = e.currentTarget, f = new FormData(formulario);
    void hacer(() => api(`estados/${estado.id}/pagos`, "POST", { importeCentimos: centimos(f.get("importe")), medio: f.get("medio"),
      referencia: f.get("referencia"), fecha: f.get("fecha") }), "Pago registrado.").then(ok => { if (ok) formulario.reset(); });
  }
  function anular(e: FormEvent<HTMLFormElement>, pago: Pago) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    void hacer(() => api(`pagos/${pago.id}/anulacion`, "POST", { motivo: f.get("motivo") }), "Pago anulado.").then(ok => { if (ok) setAnulando(""); });
  }
  return <section>
    <div className={s.titulo}><h2>Mensualidades</h2><button className={s.secundario} onClick={() => void cargar()}>Actualizar</button></div>
    <p className={s.aux}>Cuota del plan, acompañamiento y comisión de las ventas de vitrina de un mes ya terminado. Aquí no se cobra nada: se registra lo recibido.</p>
    {conflictos.length > 0 && <div className={s.alerta} role="alert"><b>Cobros en línea en conflicto.</b> El saldo cambió antes del aviso de la pasarela: devuelve estos cobros al comercio.
      <ul aria-label="Cobros en conflicto">{conflictos.map(c => <li key={c.id}>{c.comercio} · {nombreMes(c.periodo)} · {soles(c.importeCentimos)} · {c.operacion}</li>)}</ul></div>}
    <form className={s.rangoReporte} onSubmit={emitir} aria-label="Emitir estado de cuenta">
      <label>Comercio<select name="comercio" required>{comercios.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      <label>Mes<input name="periodo" type="month" required defaultValue={mesAnterior()} max={mesAnterior()}/></label>
      <button className={s.primario} disabled={ocupado}>Emitir estado</button>
    </form>
    {!estados ? <p role="status">Cargando estados…</p> : !estados.length ? <p className={s.vacio}>Aún no hay estados de cuenta emitidos.</p>
      : estados.map(e => <article key={e.id} className={s.pedido} aria-labelledby={"estado-" + e.id}>
        <header className={s.fila}><div><h3 id={"estado-" + e.id}>{e.nombre} · {nombreMes(e.periodo)}</h3><p className={s.aux}>Plan {e.plan}</p></div>
          <span className={s.estado} data-estado={e.situacion === "pagado" ? "listo" : e.situacion === "parcial" ? "confirmado" : "recibido"}>{SITUACION[e.situacion]}</span></header>
        <DesgloseEstado e={e}/>
        {e.pagos.length > 0 && <ul className={s.lineas} aria-label={"Pagos de " + e.nombre + " " + nombreMes(e.periodo)}>{e.pagos.map(p => <li key={p.id}>
          <b>{soles(p.importeCentimos)}</b> · {MEDIOS[p.medio] ?? (p.medio === "pasarela" ? "Pasarela simulada" : p.medio)} · {p.referencia} · {p.fecha} · {p.registradoPor}
          {p.comprobante && <NumeroComprobante c={p.comprobante}/>}{p.notaCredito && <NumeroComprobante c={p.notaCredito}/>}
          {[p.comprobante, p.notaCredito].map(c => c?.estado === "pendiente" && (comprobantesManual
            ? <form key={c.id} className={s.rangoReporte} aria-label={"Registrar comprobante manual " + c.numero}
                onSubmit={ev => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget);
                  void hacer(() => api(`comprobantes/${c.id}/manual`, "POST", { numero: f.get("numero") }), "Comprobante manual guardado.");
                }}>
                <label>N.º comprobante SUNAT<input name="numero" required maxLength={40} placeholder="E001-000123" /></label>
                <button className={s.secundario} disabled={ocupado}>Guardar comprobante</button>
              </form>
            : <div key={c.id} className={s.botones}><button className={s.secundario} disabled={ocupado}
                onClick={() => void hacer(() => api(`comprobantes/${c.id}/reintento`, "POST", {}), "Comprobante aceptado.")}>Reintentar {c.numero}</button></div>))}
          {p.anulado ? <span className={s.aux}> · Anulado: {p.motivoAnulacion}</span>
            : anulando === p.id ? <form className={s.confirmar} aria-label={"Anular pago " + p.referencia} onSubmit={ev => anular(ev, p)}>
              <label>Motivo de la anulación<input name="motivo" required minLength={5} maxLength={200}/></label>
              <div className={s.botones}><button className={s.primario} disabled={ocupado}>Confirmar anulación</button>
                <button type="button" className={s.secundario} onClick={() => setAnulando("")}>Volver</button></div></form>
            : <div className={s.botones}><button className={s.secundario} disabled={ocupado} onClick={() => setAnulando(p.id)}>Anular pago {p.referencia}</button></div>}
        </li>)}</ul>}
        {e.saldoCentimos > 0 && <form className={s.rangoReporte} onSubmit={ev => pagar(ev, e)} aria-label={"Registrar pago de " + e.nombre + " " + nombreMes(e.periodo)}>
          <label>Importe (S/)<input name="importe" required inputMode="decimal" pattern="\d+([.,]\d{1,2})?" defaultValue={(e.saldoCentimos / 100).toFixed(2)}/></label>
          <label>Medio<select name="medio">{Object.entries(MEDIOS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label>Referencia<input name="referencia" required maxLength={60} placeholder="N.º de operación"/></label>
          <label>Fecha<input name="fecha" type="date" required defaultValue={hoy()} max={hoy()}/></label>
          <button className={s.primario} disabled={ocupado}>Registrar pago</button>
        </form>}
      </article>)}
  </section>;
}
