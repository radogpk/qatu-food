"use client";

import { useEffect, useState, type FormEvent } from "react";
import { soles } from "../../gestion/modelo";
import s from "../gestion/panel.module.css";
import type { Reglas } from "./despacho";
import { operacion } from "./portal";

// 030 · Liquidación del operador (lo rendido por su equipo cruzado con comercios y plataforma) y reglas del operador.

type Liquidacion = { fecha: string; firma: string; generadoEn: string;
  repartidores: { id: string; nombre: string; efectivoCentimos: number; gananciaCentimos: number; aRendirCentimos: number; aPagarAlRepartidorCentimos: number;
    recibidoCentimos: number | null; diferenciaCentimos: number | null; cerrado: boolean; nota: string | null }[];
  resumen: { cobradoCentimos: number; efectivoEquipoCentimos: number; efectivoDespachadorCentimos: number; gananciaRetenidaCentimos: number; aRendirCentimos: number;
    aPagarARepartidoresCentimos: number; rendidoCentimos: number; diferenciaCentimos: number; pendientesDeCerrar: number; aComerciosCentimos: number;
    entregadoAComerciosCentimos: number; porEntregarAComerciosCentimos: number; aPlataformaCentimos: number; gananciaOperadorCentimos: number; cuadra: boolean;
    enCajaDelDespachoCentimos: number } };

export function LiquidacionOperador({ version }: { version: number }) {
  const [l, setL] = useState<Liquidacion | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    operacion<Liquidacion>("liquidacion").then(setL, e => setError(e instanceof Error ? e.message : "No se pudo leer la liquidación."));
  }, [version]);
  if (error) return <p role="alert" className={s.error}>{error}</p>;
  if (!l) return null;
  const r = l.resumen;
  const diferencia = (d: number | null) => d === null ? "—" : d === 0 ? "Sin diferencia" : (d > 0 ? "Sobra " : "Falta ") + soles(Math.abs(d));
  return <section aria-labelledby="titulo-liquidacion" className={s.bloque} id="liquidacion">
    <div className={s.titulo}><h2 id="titulo-liquidacion">Liquidación del operador · {l.fecha}</h2>
      <button type="button" className={s.secundario} onClick={() => window.print()}>Imprimir constancia</button></div>
    <dl className={s.kpis} aria-label="Resumen de la liquidación">
      <div data-tono="tinta"><dt>Efectivo cobrado</dt><dd>{soles(r.cobradoCentimos)}</dd></div>
      <div data-tono="hoja"><dt>Rendido por el equipo</dt><dd>{soles(r.rendidoCentimos)}</dd>
        <p>de {soles(r.aRendirCentimos)} a rendir{r.pendientesDeCerrar ? " · " + r.pendientesDeCerrar + " sin cerrar" : ""}</p></div>
      <div data-tono="ocre"><dt>Para comercios</dt><dd>{soles(r.aComerciosCentimos)}</dd><p>{soles(r.porEntregarAComerciosCentimos)} por entregar</p></div>
      <div><dt>Para la plataforma</dt><dd>{soles(r.aPlataformaCentimos)}</dd><p>su parte de los Envíos en efectivo</p></div>
    </dl>
    <p className={s.aux}>{r.cuadra ? "Cuadra: todo el efectivo cobrado corresponde a comercios, plataforma u operador." : "No cuadra: revisa las entregas del día."}
      {" "}Ganancia del operador del día: {soles(r.gananciaOperadorCentimos)}; los repartidores retuvieron {soles(r.gananciaRetenidaCentimos)}
      {r.aPagarARepartidoresCentimos ? " y les pagas " + soles(r.aPagarARepartidoresCentimos) : ""}. Debería haber en caja del despacho {soles(r.enCajaDelDespachoCentimos)}.</p>
    <div className={s.tablaDesplazable}><table aria-label="Diferencias por repartidor">
      <thead><tr><th scope="col">Repartidor</th><th scope="col">Cobró</th><th scope="col">Retuvo</th><th scope="col">A rendir</th><th scope="col">Rindió</th><th scope="col">Diferencia</th></tr></thead>
      <tbody>{l.repartidores.length ? l.repartidores.map(f => <tr key={f.id}><th scope="row">{f.nombre}</th><td>{soles(f.efectivoCentimos)}</td>
        <td>{soles(f.gananciaCentimos)}</td><td>{soles(f.aRendirCentimos)}</td><td>{f.cerrado ? soles(f.recibidoCentimos ?? 0) : "Sin cerrar"}</td>
        <td>{diferencia(f.diferenciaCentimos)}{f.nota ? " · " + f.nota : ""}</td></tr>)
        : <tr><td colSpan={6}>Sin entregas de repartidores este día.</td></tr>}</tbody></table></div>
    <p className={s.aux}>Constancia {l.firma.slice(0, 16)} · generada el {new Date(l.generadoEn).toLocaleString("es-PE", { timeZone: "America/Lima" })}</p>
  </section>;
}

export function ReglasDelOperador({ reglas, recargar }: { reglas: Reglas; recargar: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [mensaje, setMensaje] = useState("");
  async function guardar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const tope = String(f.get("tope") ?? "").trim().replace(",", ".");
    setMensaje("");
    try {
      await operacion("plazo", "POST", { plazoS: Number(f.get("plazo")) });
      await operacion("reglas", "POST", { limiteEfectivoCentimos: tope === "" ? null : Math.round(Number(tope) * 100),
        sinEfectivoDesde: String(f.get("desde") ?? "") || null, sinEfectivoHasta: String(f.get("hasta") ?? "") || null, umbralSoltados: Number(f.get("umbral")) });
      setMensaje("Reglas guardadas."); setAbierto(false); await recargar();
    } catch (err) { setMensaje(err instanceof Error ? err.message : "No se pudieron guardar las reglas."); }
  }
  const efectivo = reglas.sinEfectivoDesde
    ? "Sin efectivo de " + reglas.sinEfectivoDesde + " a " + reglas.sinEfectivoHasta + (reglas.sinEfectivoAhora ? " (ahora mismo)." : ".")
    : "Se acepta efectivo a toda hora.";
  return <div className={s.bloque} aria-label="Reglas del operador">
    <p className={s.aux}>Tienen {reglas.plazoS} s para responder cada oferta. Tope de efectivo en mano: {reglas.limiteEfectivoCentimos === null ? "sin tope" : soles(reglas.limiteEfectivoCentimos)}.
      {" "}{efectivo} Te alertamos si alguien suelta {reglas.umbralSoltados} o más viajes en el día.</p>
    {!abierto ? <button className={s.secundario} onClick={() => setAbierto(true)}>Cambiar reglas</button>
      : <form className={s.formulario} onSubmit={guardar} aria-label="Cambiar reglas del operador">
        <label>Segundos para responder<input name="plazo" type="number" min={15} max={300} required defaultValue={reglas.plazoS}/></label>
        <label>Tope de efectivo en mano (S/, vacío = sin tope)<input name="tope" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?"
          defaultValue={reglas.limiteEfectivoCentimos === null ? "" : (reglas.limiteEfectivoCentimos / 100).toFixed(2)}/></label>
        <label>Sin efectivo desde (vacío = desactivado)<input name="desde" type="time" defaultValue={reglas.sinEfectivoDesde ?? ""}/></label>
        <label>Sin efectivo hasta<input name="hasta" type="time" defaultValue={reglas.sinEfectivoHasta ?? ""}/></label>
        <label>Alertar desde cuántos viajes soltados al día<input name="umbral" type="number" min={1} max={20} required defaultValue={reglas.umbralSoltados}/></label>
        <div className={s.botones}><button className={s.primario}>Guardar reglas</button>
          <button type="button" className={s.secundario} onClick={() => setAbierto(false)}>Cancelar</button></div>
      </form>}
    {mensaje && <p role="status" className={s.aux}>{mensaje}</p>}
  </div>;
}
