"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import s from "./panel.module.css";

type CuponGestion = { id: string; codigo: string; tipo: "porcentaje" | "monto"; valor: number; minimoCentimos: number; desde: string; hasta: string;
  usosMaximos: number | null; usos: number; activo: boolean; descontadoCentimos: number };
type Api = <T>(ruta: string, method?: string, datos?: unknown) => Promise<T>;

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const centimos = (v: FormDataEntryValue | null) => Math.round(Number(String(v ?? "0").replace(",", ".")) * 100);

/** 020 · Cupones del comercio: alta, pausa y uso. Solo el dueño. */
export function CuponesComercio({ api, alError }: { api: Api; alError: (e: unknown) => void }) {
  const [lista, setLista] = useState<CuponGestion[] | null>(null);
  const [tipo, setTipo] = useState<"porcentaje" | "monto">("porcentaje");
  const [aviso, setAviso] = useState("");
  const cargar = useCallback(async () => { try { setLista((await api<{ cupones: CuponGestion[] }>("cupones")).cupones); } catch (e) { alError(e); } }, [api, alError]);
  useEffect(() => { void cargar(); }, [cargar]);
  async function crear(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setAviso("");
    const f = new FormData(e.currentTarget), formulario = e.currentTarget;
    const usos = String(f.get("usosMaximos") ?? "").trim();
    try {
      const r = await api<{ codigo: string }>("cupones", "POST", {
        codigo: f.get("codigo"), tipo, valor: tipo === "porcentaje" ? Number(f.get("valor")) : centimos(f.get("valor")),
        minimoCentimos: centimos(f.get("minimo")), desde: f.get("desde"), hasta: f.get("hasta"), ...(usos ? { usosMaximos: Number(usos) } : {}) });
      setAviso(`Cupón ${r.codigo} creado.`); formulario.reset(); setTipo("porcentaje"); await cargar();
    } catch (err) { alError(err); }
  }
  async function cambiar(c: CuponGestion) {
    try { await api("cupones/" + c.id, "PATCH", { activo: !c.activo }); setAviso(`Cupón ${c.codigo} ${c.activo ? "pausado" : "activo"}.`); await cargar(); }
    catch (e) { alError(e); }
  }
  return <section>
    <div className={s.titulo}><h2>Cupones</h2></div>
    {aviso && <p role="status" className={s.aviso}>{aviso}</p>}
    <form className={s.rangoReporte} onSubmit={crear} aria-label="Nuevo cupón">
      <label>Código<input name="codigo" required minLength={4} maxLength={20} pattern="[A-Za-z0-9]{4,20}" placeholder="BIENVENIDA10"/></label>
      <label>Tipo<select value={tipo} onChange={e => setTipo(e.target.value as "porcentaje" | "monto")}>
        <option value="porcentaje">Porcentaje</option><option value="monto">Monto fijo</option></select></label>
      <label>{tipo === "porcentaje" ? "Porcentaje (1 a 50)" : "Monto en soles"}<input key={tipo} name="valor" required inputMode="decimal"
        {...(tipo === "porcentaje" ? { type: "number", min: 1, max: 50, step: 1 } : { type: "number", min: 1, max: 500, step: "0.10" })}/></label>
      <label>Compra mínima (S/)<input name="minimo" type="number" min={0} step="0.10" defaultValue={0}/></label>
      <label>Desde<input name="desde" type="date" required defaultValue={hoy()}/></label>
      <label>Hasta<input name="hasta" type="date" required defaultValue={hoy()}/></label>
      <label>Usos máximos (opcional)<input name="usosMaximos" type="number" min={1} step={1}/></label>
      <button className={s.primario}>Crear cupón</button>
    </form>
    {!lista ? <p role="status">Cargando cupones…</p> : lista.length === 0 ? <p className={s.vacio}>Todavía no hay cupones.</p> :
      <table className={s.tabla}><caption>Cupones del comercio</caption>
        <thead><tr><th scope="col">Código</th><th scope="col">Descuento</th><th scope="col">Vigencia</th><th scope="col">Usos</th><th scope="col">Descontado</th><th scope="col">Estado</th></tr></thead>
        <tbody>{lista.map(c => <tr key={c.id}><th scope="row">{c.codigo}</th>
          <td>{c.tipo === "porcentaje" ? `${c.valor} %` : soles(c.valor)}{c.minimoCentimos ? ` · mín. ${soles(c.minimoCentimos)}` : ""}</td>
          <td>{c.desde} a {c.hasta}</td><td>{c.usos}{c.usosMaximos ? ` de ${c.usosMaximos}` : ""}</td><td>{soles(c.descontadoCentimos)}</td>
          <td><button type="button" className={s.secundario} onClick={() => void cambiar(c)} aria-label={(c.activo ? "Pausar " : "Activar ") + c.codigo}>{c.activo ? "Pausar" : "Activar"}</button></td></tr>)}</tbody>
      </table>}
    <p className={`${s.aux} ${s.notaPie}`}>El descuento lo asume el comercio y se aplica solo a los productos, no al envío. Cada celular puede usar un cupón una vez.</p>
  </section>;
}
