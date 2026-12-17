"use client";

import { useEffect, useState, type FormEvent } from "react";
import { soles } from "../../../gestion/modelo";
import { ETIQUETA_MEDIO_PAGO, MEDIOS_PAGO, type MedioPago } from "../../../lib/pagos";
import { importes, totalesPorMedio, type Linea, type Periodo } from "../../../liquidaciones/modelo";
import styles from "./panel.module.css";

const api = "/api/v1/liquidaciones";
function enCentimos(valor: FormDataEntryValue | null) {
  const texto = String(valor ?? "").trim().replace(",", ".");
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(texto)) throw new Error("Ingresa un importe con hasta dos decimales.");
  const [entero, decimales = ""] = texto.replace(/^[+-]/, "").split(".");
  return (texto.startsWith("-") ? -1 : 1) * (Number(entero) * 100 + Number(decimales.padEnd(2, "0")));
}

function Desglose({ fila }: { fila: Linea }) {
  return <dl className={styles.datos}>
    <dt>Medio de pago</dt><dd>{ETIQUETA_MEDIO_PAGO[fila.medioPago ?? "efectivo"]}</dd>
    <dt>Productos</dt><dd>{soles(fila.productos)}</dd><dt>Envío</dt><dd>{soles(fila.envio)}</dd>
    <dt>Comisión de venta</dt><dd>{soles(fila.comision)}</dd><dt>Comercio</dt><dd>{soles(fila.comercio)}</dd>
    <dt>Operador</dt><dd>{soles(fila.operador)}</dd><dt>Plataforma</dt><dd>{soles(fila.plataforma)}</dd>
    {fila.rendido !== null && <><dt>Rendición original</dt><dd>{soles(fila.rendido)} · {fila.rendidoPor}</dd></>}
    {fila.ajuste !== null && <><dt>Ajuste</dt><dd>{soles(fila.ajuste)} · {fila.ajustadoPor}</dd><dt>Motivo</dt><dd>{fila.motivo}</dd></>}
  </dl>;
}

function PeriodoDia({ dia }: { dia: string }) {
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controlador = new AbortController();
    setOcupado(true); setError("");
    fetch(api + "?dia=" + encodeURIComponent(dia), { cache: "no-store", signal: controlador.signal })
      .then(async respuesta => {
        const dato = await respuesta.json();
        if (!respuesta.ok) {
          if (!controlador.signal.aborted && [401,403].includes(respuesta.status)) setPeriodo(null);
          throw new Error(dato.error);
        }
        if (!controlador.signal.aborted) setPeriodo(dato);
      }).catch(e => { if (!controlador.signal.aborted) setError(e.message || "No se pudo leer el periodo."); })
      .finally(() => { if (!controlador.signal.aborted) setOcupado(false); });
    return () => controlador.abort();
  }, [dia, version]);

  async function guardar(datos: Record<string, unknown>) {
    setOcupado(true); setError(""); setAviso("");
    try {
      const respuesta = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dia, ...datos }) });
      const dato = await respuesta.json();
      if (!respuesta.ok) {
        if ([401,403].includes(respuesta.status)) setPeriodo(null);
        throw new Error(dato.error);
      }
      setAviso(datos.accion === "cerrar" ? "Corte cerrado. La constancia está disponible." : "Movimiento registrado.");
      setVersion(v => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el movimiento.");
      setOcupado(false);
    }
  }
  function monto(evento: FormEvent<HTMLFormElement>, fila: Linea) {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    try {
      const centimos = enCentimos(campos.get("importe"));
      void guardar({ accion: fila.rendido === null ? "rendir" : "ajustar", referencia: fila.referencia, centimos, motivo: campos.get("motivo") });
    } catch (e) { setError(e instanceof Error ? e.message : "Revisa el importe."); }
  }
  const filas = periodo?.pendientes ?? [];
  const cuadrado = filas.length > 0 && filas.every(f => f.rendido !== null && f.saldo === 0);
  return <>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <p className={styles.aviso} role="status">{aviso || (ocupado ? "Consultando…" : "")}</p>
    <button type="button" className={styles.secundario} disabled={ocupado} onClick={() => setVersion(v => v + 1)}>Actualizar periodo</button>
    {periodo && <>
      <section className={styles.bloque}>
        <h2>Entregas pendientes de cierre</h2>
        <p>{periodo.nombreSede} · {filas.length} {filas.length === 1 ? "entrega" : "entregas"} · {soles(importes(filas).esperado)} esperados</p>
        {filas.length === 0 && <p>No hay entregas pendientes para el día elegido.</p>}
        {filas.map(fila => <article className={styles.fila} key={fila.referencia}>
          <h3>{fila.referencia}</h3>
          <p>{fila.origen === "directo" ? "Canal directo" : "Marketplace"} · {ETIQUETA_MEDIO_PAGO[fila.medioPago ?? "efectivo"]} · {fila.prepagado ? "Pagado antes de la entrega; el aliado no rinde efectivo" : <>Contraentrega de {soles(fila.esperado)}</>}</p>
          <Desglose fila={fila} />
          <p><strong>{fila.rendido === null ? "Pendiente de rendición" : "Saldo por rendir · " + soles(fila.saldo)}</strong></p>
          {(fila.rendido === null || fila.saldo !== 0) && <form key={fila.rendido === null ? "rendir" : "ajustar"} onSubmit={e => monto(e, fila)}>
            <label>{fila.rendido === null ? "Importe rendido en soles" : "Ajuste en soles con signo"}
              <input name="importe" inputMode="decimal" autoComplete="off" required placeholder={fila.rendido === null ? "0.00" : (fila.saldo / 100).toFixed(2)} /></label>
            {fila.rendido !== null && <label>Motivo del ajuste<input name="motivo" required maxLength={300} /></label>}
            <button disabled={ocupado}>{fila.rendido === null ? "Registrar rendición" : "Registrar ajuste"}</button>
          </form>}
        </article>)}
        {filas.length > 0 && <button className={styles.cerrar} disabled={!cuadrado || ocupado}
          onClick={() => void guardar({ accion: "cerrar", firma: periodo.firma })}>Cerrar corte de {filas.length} {filas.length === 1 ? "entrega" : "entregas"}</button>}
      </section>
      <section className={styles.bloque}>
        <h2>Cortes cerrados</h2>
        {periodo.cortes.length === 0 && <p>Este día aún no tiene cortes cerrados.</p>}
        {periodo.cortes.map(c => {
          const totales = importes(c.lineas);
          return <article key={c.id} className={styles.fila}><h3>Corte {c.numero}</h3>
            <p>{new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", timeStyle: "short" }).format(new Date(c.cerradoEn))} · {c.cerradoPor} · {c.lineas.length} {c.lineas.length === 1 ? "entrega" : "entregas"}</p>
            <dl className={styles.datos}><dt>Total contraentrega</dt><dd>{soles(totales.esperado)}</dd><dt>Comercio</dt><dd>{soles(totales.comercio)}</dd><dt>Operador</dt><dd>{soles(totales.operador)}</dd><dt>Plataforma</dt><dd>{soles(totales.plataforma)}</dd></dl>
            <p>{MEDIOS_PAGO.map((m: MedioPago) => {
              const grupo = totalesPorMedio(c.lineas)[m];
              return grupo.cantidad ? `${ETIQUETA_MEDIO_PAGO[m]}: ${soles(grupo.esperado)} (${grupo.cantidad})` : null;
            }).filter(Boolean).join(" · ")}</p>
            <details><summary>Ver entregas del corte {c.numero}</summary>{c.lineas.map(f => <div key={f.referencia} className={styles.detalle}><strong>{f.referencia} · {f.origen} · {ETIQUETA_MEDIO_PAGO[f.medioPago ?? "efectivo"]}</strong><Desglose fila={f} /></div>)}</details>
            <a download href={api + "?dia=" + dia + "&corte=" + c.id}>Descargar constancia del corte {c.numero}</a>
          </article>;
        })}
      </section>
    </>}
  </>;
}

export default function Panel({ diaInicial }: { diaInicial: string }) {
  const [dia, setDia] = useState(diaInicial);
  return <main className={styles.pagina}>
    <a href="/gestion">← Volver a gestión</a>
    <h1>Liquidaciones de reparto</h1>
    <p>Registra cuánto rindió el operador por cada contraentrega de prueba y revisa la distribución del dinero antes del cierre.</p>
    <label className={styles.fecha}>Día de entrega en Lima<input type="date" value={dia} onChange={e => setDia(e.target.value)} /></label>
    {dia && <PeriodoDia key={dia} dia={dia} />}
  </main>;
}
