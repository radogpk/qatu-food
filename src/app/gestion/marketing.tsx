"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type ApiFn = <T>(ruta: string, metodo?: string, datos?: unknown) => Promise<T>;

type PromoLocal = {
  id: string;
  nombre: string;
  tipo: "porcentaje" | "dos_por_uno" | "envio_gratis";
  descuentoPct: number;
  minimoCentimos: number;
  iniciaEn: string;
  terminaEn: string;
  activo: boolean;
};

type SellosConfig = {
  habilitado: boolean;
  metaSellos: number;
  descuentoPct: number;
  minimoCentimos: number;
  diasVencimiento: number;
};

type Metricas = {
  impresiones: number;
  toques: number;
  canjes: number;
  pedidosAtribuidos: number;
  descuentoCentimos: number;
};

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

export function MarketingGestion({
  api,
  alError,
  alAviso,
}: {
  api: ApiFn;
  alError: (e: unknown) => void;
  alAviso: (m: string) => void;
}) {
  const [promos, setPromos] = useState<PromoLocal[]>([]);
  const [sellos, setSellos] = useState<SellosConfig>({
    habilitado: false,
    metaSellos: 5,
    descuentoPct: 15,
    minimoCentimos: 2000,
    diasVencimiento: 90,
  });
  const [metricas, setMetricas] = useState<Metricas | null>(null);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<"porcentaje" | "dos_por_uno" | "envio_gratis">("porcentaje");
  const [descuentoPct, setDescuentoPct] = useState(15);
  const [minimoSoles, setMinimoSoles] = useState("20");
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const d = await api<{ promociones: PromoLocal[]; sellos: SellosConfig; metricas: Metricas }>("marketing");
      setPromos(d.promociones);
      setSellos(d.sellos);
      setMetricas(d.metricas);
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crearPromo(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return;
    setOcupado(true);
    try {
      const ahora = new Date();
      const inicio = new Date(ahora.getTime() - 7 * 86_400_000);
      const fin = new Date(ahora.getTime() + 14 * 86_400_000);
      await api("marketing/promos", "POST", {
        nombre: nombre.trim(),
        tipo,
        descuentoPct: tipo === "porcentaje" ? descuentoPct : 0,
        minimoCentimos: Math.round((Number(minimoSoles) || 0) * 100),
        iniciaEn: inicio.toISOString(),
        terminaEn: fin.toISOString(),
        activo: true,
      });
      setNombre("");
      alAviso("Promoción del local guardada.");
      await cargar();
    } catch (err) {
      alError(err);
    } finally {
      setOcupado(false);
    }
  }

  async function guardarSellos(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      await api("marketing/sellos", "PUT", sellos);
      alAviso("Tarjeta de sellos actualizada.");
      await cargar();
    } catch (err) {
      alError(err);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="ayp-panel-bloque" data-testid="gestion-marketing">
      <h2>Promociones del local y fidelización</h2>
      <p className="ayp-nota">Las promociones creadas aquí las asume tu local y se descuentan en tu liquidación.</p>

      {metricas && (
        <div className="ayp-resumen-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8, marginBottom: 16 }}>
          <div className="ayp-tarjeta"><strong>{metricas.canjes}</strong><br/><small>Canjes (30d)</small></div>
          <div className="ayp-tarjeta"><strong>{soles(metricas.descuentoCentimos)}</strong><br/><small>Descontado</small></div>
        </div>
      )}

      <form onSubmit={crearPromo} className="ayp-formulario" style={{ marginBottom: 20 }}>
        <h3>Nueva promoción</h3>
        <label>Nombre
          <input value={nombre} onChange={e => setNombre(e.target.value)} required maxLength={80} placeholder="Ej. 2x1 en clásicos"/>
        </label>
        <label>Tipo
          <select value={tipo} onChange={e => setTipo(e.target.value as PromoLocal["tipo"])}>
            <option value="porcentaje">% descuento (5–50 %)</option>
            <option value="dos_por_uno">2x1 en plato</option>
            <option value="envio_gratis">Envío gratis desde mínimo</option>
          </select>
        </label>
        {tipo === "porcentaje" && (
          <label>Porcentaje (%)
            <input type="number" min={5} max={50} value={descuentoPct} onChange={e => setDescuentoPct(Number(e.target.value))}/>
          </label>
        )}
        <label>Pedido mínimo (S/)
          <input type="number" min={0} step="1" value={minimoSoles} onChange={e => setMinimoSoles(e.target.value)}/>
        </label>
        <button className="ayp-boton principal" disabled={ocupado}>Crear promoción</button>
      </form>

      <h3>Promociones activas ({promos.length})</h3>
      {promos.length === 0 ? <p>Aún no tienes promociones.</p> : (
        <ul className="ayp-lista">
          {promos.map(p => (
            <li key={p.id}>
              <strong>{p.nombre}</strong> · {p.tipo === "dos_por_uno" ? "2x1" : p.tipo === "porcentaje" ? `${p.descuentoPct}%` : "Envío gratis"}
              {p.minimoCentimos > 0 ? ` · mín. ${soles(p.minimoCentimos)}` : ""} · {p.activo ? "Activa" : "Inactiva"}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={guardarSellos} className="ayp-formulario" style={{ marginTop: 24 }}>
        <h3>Tarjeta de sellos</h3>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={sellos.habilitado} onChange={e => setSellos(s => ({ ...s, habilitado: e.target.checked }))}/>
          Activar tarjeta de sellos para compradores
        </label>
        <label>Sellos para premio (N pedidos)
          <input type="number" min={3} max={10} value={sellos.metaSellos} onChange={e => setSellos(s => ({ ...s, metaSellos: Number(e.target.value) }))}/>
        </label>
        <label>Descuento en el pedido premio (5–30 %)
          <input type="number" min={5} max={30} value={sellos.descuentoPct} onChange={e => setSellos(s => ({ ...s, descuentoPct: Number(e.target.value) }))}/>
        </label>
        <button className="ayp-boton secundaria" disabled={ocupado}>Guardar sellos</button>
      </form>
    </section>
  );
}
