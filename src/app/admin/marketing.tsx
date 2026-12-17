"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";

type ApiFn = <T>(ruta: string, metodo?: string, datos?: unknown) => Promise<T>;

type DatosMarketingAdmin = {
  banners: Array<{ id: string; titulo: string; altText: string; destinoTipo: string; activo: boolean; iniciaEn: string; terminaEn: string }>;
  colecciones: Array<{ id: string; slug: string; titulo: string; tipo: string; reglaTipo: string | null; activo: boolean }>;
  promociones: Array<{ id: string; nombre: string; pagador: string; tipo: string; descuentoPct: number; porcentajeLocal: number; activo: boolean }>;
  presupuesto: { mes: string; topeCentimos: number; gastadoCentimos: number; porcentaje: number; alerta80: boolean; cortado100: boolean };
  configReferidos: { descuentoInvitadoCentimos: number; premioInvitadorCentimos: number; pedidoMinimoCentimos: number; topeMensualPremios: number };
  referidos: { alertas24h: Array<{ referrerPhone: string; total24h: number }>; recientes: Array<{ id: string; invitador: string; invitado: string; estado: string }> };
  metricas: { impresiones: number; toques: number; canjes: number; pedidosAtribuidos: number; descuentoCentimos: number; costoPorPedidoCentimos: number };
};

const soles = (c: number) => "S/ " + (c / 100).toFixed(2);

export function MarketingAdmin({
  api,
  alError,
  alAviso,
}: {
  api: ApiFn;
  alError: (e: unknown) => void;
  alAviso: (m: string) => void;
}) {
  const [datos, setDatos] = useState<DatosMarketingAdmin | null>(null);
  const [topeSoles, setTopeSoles] = useState("5000");
  const [bannerTitulo, setBannerTitulo] = useState("");
  const [bannerAlt, setBannerAlt] = useState("");
  const [bannerColor, setBannerColor] = useState("#FF4D00");
  const [promoNombre, setPromoNombre] = useState("");
  const [promoPagador, setPromoPagador] = useState<"plataforma" | "cofinanciada">("plataforma");
  const [promoBranch, setPromoBranch] = useState("A1");
  const [promoPct, setPromoPct] = useState(20);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const d = await api<DatosMarketingAdmin>("marketing");
      setDatos(d);
      setTopeSoles(String(Math.round(d.presupuesto.topeCentimos / 100)));
    } catch (e) {
      alError(e);
    }
  }, [api, alError]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function guardarPresupuesto(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    try {
      await api("marketing/presupuesto", "PUT", { topeCentimos: Math.round((Number(topeSoles) || 0) * 100) });
      alAviso("Presupuesto mensual actualizado.");
      await cargar();
    } catch (err) {
      alError(err);
    } finally {
      setOcupado(false);
    }
  }

  async function crearBanner(e: FormEvent) {
    e.preventDefault();
    if (!bannerTitulo.trim() || !bannerAlt.trim()) return;
    setOcupado(true);
    try {
      const ahora = new Date();
      const inicio = new Date(ahora.getTime() - 7 * 86_400_000);
      const fin = new Date(ahora.getTime() + 14 * 86_400_000);
      await api("marketing/banners", "POST", {
        titulo: bannerTitulo.trim(),
        subtitulo: "Promoción en Huamanga",
        altText: bannerAlt.trim(),
        colorFondo: bannerColor,
        destinoTipo: "coleccion",
        destinoValor: "menos-de-15",
        iniciaEn: inicio.toISOString(),
        terminaEn: fin.toISOString(),
        orden: (datos?.banners.length ?? 0) + 1,
        activo: true,
      });
      setBannerTitulo("");
      setBannerAlt("");
      alAviso("Banner creado.");
      await cargar();
    } catch (err) {
      alError(err);
    } finally {
      setOcupado(false);
    }
  }

  async function crearPromoAdmin(e: FormEvent) {
    e.preventDefault();
    if (!promoNombre.trim()) return;
    setOcupado(true);
    try {
      const ahora = new Date();
      const inicio = new Date(ahora.getTime() - 7 * 86_400_000);
      const fin = new Date(ahora.getTime() + 14 * 86_400_000);
      await api("marketing/promos", "POST", {
        nombre: promoNombre.trim(),
        pagador: promoPagador,
        branchId: promoPagador === "cofinanciada" ? promoBranch : null,
        porcentajeLocal: promoPagador === "cofinanciada" ? 50 : 0,
        tipo: "porcentaje",
        descuentoPct: promoPct,
        minimoCentimos: 2000,
        iniciaEn: inicio.toISOString(),
        terminaEn: fin.toISOString(),
        activo: true,
      });
      setPromoNombre("");
      alAviso("Promoción de plataforma guardada.");
      await cargar();
    } catch (err) {
      alError(err);
    } finally {
      setOcupado(false);
    }
  }

  if (!datos) return <p role="status">Cargando marketing…</p>;

  return (
    <section data-testid="admin-marketing">
      <h2>Marketing administrable y presupuesto ({datos.presupuesto.mes})</h2>

      <div className="ayp-tarjeta" style={{ marginBottom: 16 }}>
        <h3>Presupuesto mensual de plataforma</h3>
        <p>
          Gastado: <strong>{soles(datos.presupuesto.gastadoCentimos)}</strong> de{" "}
          <strong>{soles(datos.presupuesto.topeCentimos)}</strong> ({datos.presupuesto.porcentaje}%)
          {datos.presupuesto.cortado100 ? " · CORTE AUTOMÁTICO ACTIVO (100%)" : datos.presupuesto.alerta80 ? " · ALERTA 80%" : ""}
        </p>
        <form onSubmit={guardarPresupuesto} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label>Tope mensual (S/)
            <input type="number" min={0} value={topeSoles} onChange={e => setTopeSoles(e.target.value)}/>
          </label>
          <button className="ayp-boton principal" disabled={ocupado}>Actualizar tope</button>
        </form>
      </div>

      <div className="ayp-tarjeta" style={{ marginBottom: 16 }}>
        <h3>Medición agregada (sin datos personales)</h3>
        <p>
          Impresiones: <b>{datos.metricas.impresiones}</b> · Toques: <b>{datos.metricas.toques}</b> · Canjes:{" "}
          <b>{datos.metricas.canjes}</b> · Descuento: <b>{soles(datos.metricas.descuentoCentimos)}</b> · Costo/pedido:{" "}
          <b>{soles(datos.metricas.costoPorPedidoCentimos)}</b>
        </p>
      </div>

      <div className="ayp-tarjeta" style={{ marginBottom: 16 }}>
        <h3>Banners de portada (máx. 6 activos: {datos.banners.filter(b => b.activo).length}/6)</h3>
        <form onSubmit={crearBanner} className="ayp-formulario" style={{ marginBottom: 12 }}>
          <label>Título
            <input value={bannerTitulo} onChange={e => setBannerTitulo(e.target.value)} required maxLength={90} placeholder="Ej. Almuerzos desde S/ 12"/>
          </label>
          <label>Texto alternativo (accesibilidad obligatorio)
            <input value={bannerAlt} onChange={e => setBannerAlt(e.target.value)} required maxLength={160} placeholder="Descripción del banner para lector de pantalla"/>
          </label>
          <label>Color plantilla
            <input type="color" value={bannerColor} onChange={e => setBannerColor(e.target.value)}/>
          </label>
          <button className="ayp-boton secundaria" disabled={ocupado}>Agregar banner</button>
        </form>
        <ul className="ayp-lista">
          {datos.banners.map(b => (
            <li key={b.id}>{b.titulo} · {b.destinoTipo} · {b.activo ? "Activo" : "Inactivo"}</li>
          ))}
        </ul>
      </div>

      <div className="ayp-tarjeta" style={{ marginBottom: 16 }}>
        <h3>Promociones de plataforma y cofinanciadas</h3>
        <form onSubmit={crearPromoAdmin} className="ayp-formulario" style={{ marginBottom: 12 }}>
          <label>Nombre
            <input value={promoNombre} onChange={e => setPromoNombre(e.target.value)} required maxLength={90} placeholder="Ej. Cofinanciada 50/50"/>
          </label>
          <label>Pagador
            <select value={promoPagador} onChange={e => setPromoPagador(e.target.value as "plataforma" | "cofinanciada")}>
              <option value="plataforma">100% Plataforma</option>
              <option value="cofinanciada">Cofinanciada 50/50</option>
            </select>
          </label>
          {promoPagador === "cofinanciada" && (
            <label>Sede
              <input value={promoBranch} onChange={e => setPromoBranch(e.target.value)} maxLength={20}/>
            </label>
          )}
          <label>Descuento (%)
            <input type="number" min={5} max={50} value={promoPct} onChange={e => setPromoPct(Number(e.target.value))}/>
          </label>
          <button className="ayp-boton secundaria" disabled={ocupado}>Crear promoción</button>
        </form>
        <ul className="ayp-lista">
          {datos.promociones.map(p => (
            <li key={p.id}>{p.nombre} · {p.pagador} ({p.porcentajeLocal}% local) · {p.tipo}</li>
          ))}
        </ul>
      </div>

      <div className="ayp-tarjeta">
        <h3>Referidos y antifraude</h3>
        <p>
          Invitado: <b>{soles(datos.configReferidos.descuentoInvitadoCentimos)}</b> · Invitador:{" "}
          <b>{soles(datos.configReferidos.premioInvitadorCentimos)}</b> · Mínimo:{" "}
          <b>{soles(datos.configReferidos.pedidoMinimoCentimos)}</b> · Tope mensual:{" "}
          <b>{datos.configReferidos.topeMensualPremios}</b>
        </p>
        {datos.referidos.alertas24h.length > 0 && (
          <p className="ayp-pago-rechazo" role="alert">
            Alerta antifraude (&gt;5 referidos en 24h): {datos.referidos.alertas24h.map(a => `${a.referrerPhone} (${a.total24h})`).join(", ")}
          </p>
        )}
      </div>
    </section>
  );
}
