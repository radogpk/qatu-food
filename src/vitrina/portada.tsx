"use client";
import { MARCA } from '../marca';

// 026 · Portada del comprador como app de reparto: entrega, buscador global, verticales, promociones,
// cocinas, carruseles, orden y filtros. Todo se calcula con los datos de /api/v1/inicio que llegan del servidor.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Ciudad, Comercio } from "../catalogo/catalogo";
import { ETIQUETA_MEDIO_PAGO } from "../lib/pagos";
import { Flor, Icono, ICONO_VERTICAL, iconoCategoria, Marco, soles } from "../webs/identidad";
import "./portada.css";

export interface DatosPortada {
  verticales: { slug: string; nombre: string; icono: string; tienda: boolean; aviso?: string; cantidad: number; proximamente?: boolean; detalle?: string; enlace?: string }[];
  cocinas: { slug: string; nombre: string; icono: string; cantidad: number }[];
  promociones: { comercio: string; slug: string; branchId: string; titulo: string; detalle: string; codigo: string; imagen: string | null }[];
  enviosGratis?: { nombre: string; zona: string | null; hasta: string; minimoCentimos: number; topeCentimos: number | null }[];
  busquedasPopulares: string[];
  comercios: Comercio[];
}

interface ResultadoProducto { id: string; name: string; priceCents: number; image: string | null; unit: string | null; comercio: string; slug: string; branchId: string }
interface Resultados { consulta: string; locales: Comercio[]; platos: ResultadoProducto[]; productos: ResultadoProducto[] }
interface BannerPortada {
  id: string; titulo: string; subtitulo: string; altText: string; tieneImagen: boolean; imagenUrl: string | null;
  colorFondo: string; destinoTipo: string; destinoValor: string;
}
interface ColeccionPortada {
  id: string; slug: string; titulo: string; subtitulo: string;
  locales: Array<{ branchId: string; slug: string; nombre: string }>;
  platos: Array<{ id: string; nombre: string; precioCentimos: number; branchId: string; localSlug: string; localNombre: string }>;
}

/** Barrios de Huamanga con un punto de referencia para estimar distancia y tiempo (mismos que la app). */
const BARRIOS: Record<string, [number, number]> = {
  "Centro": [-13.1588, -74.2239], "Santa Ana": [-13.1668, -74.2265], "Belén": [-13.1636, -74.2300],
  "Magdalena": [-13.1530, -74.2265], "Carmen Alto": [-13.1760, -74.2262], "San Juan Bautista": [-13.1712, -74.2150],
  "Jesús Nazareno": [-13.1475, -74.2195], "Andrés A. Cáceres": [-13.1555, -74.2085],
};
const ORDENES = { recomendados: "Recomendados", cerca: "Más cerca", rapido: "Más rápido", calificados: "Mejor calificados" } as const;
const FILTROS = { abierto: "Abierto ahora", promo: "Con promoción", gratis: "Envío gratis", billetera: "Yape o Plin", estrellas: "4+ estrellas", economico: "Pedido mínimo bajo" } as const;
type Orden = keyof typeof ORDENES;
type Filtro = keyof typeof FILTROS;

function normalizar(valor: string) { return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
function km(c: Comercio, barrio: string) {
  if (c.lat == null || c.lng == null) return null;
  const [lat, lng] = BARRIOS[barrio] ?? BARRIOS.Centro;
  const r = (g: number) => g * Math.PI / 180;
  const a = Math.sin(r(c.lat - lat) / 2) ** 2 + Math.cos(r(lat)) * Math.cos(r(c.lat)) * Math.sin(r(c.lng - lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}
const decimal = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function Portada({ datos, ciudades = [], ciudad = null, ingresoActivo = true }: { datos: DatosPortada; ciudades?: Ciudad[]; ciudad?: Ciudad | null; ingresoActivo?: boolean }) {
  const lugar = ciudad ? `${ciudad.name}, ${ciudad.region}` : "Huamanga, Ayacucho";
  const comercios = datos.comercios;
  const [barrio, setBarrio] = useState("Centro");
  const [delivery, setDelivery] = useState(true);
  const [vertical, setVertical] = useState<string | null>(null);
  const [cocina, setCocina] = useState<string | null>(null);
  const [orden, setOrden] = useState<Orden>("recomendados");
  const [filtros, setFiltros] = useState<Filtro[]>([]);
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<Resultados | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [grupo, setGrupo] = useState<"todo" | "locales" | "platos" | "productos">("todo");
  const [compararPrecios, setCompararPrecios] = useState(false);
  const [beneficiosAbierto, setBeneficiosAbierto] = useState(false);
  const [tabBeneficios, setTabBeneficios] = useState<"cupones" | "envios">("cupones");
  const [copiado, setCopiado] = useState<string | null>(null);
  const [recientes, setRecientes] = useState<string[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [rutasSede, setRutasSede] = useState<Record<string, { distanciaM: number; duracionMin: number }>>({});
  const listado = useRef<HTMLElement>(null);
  const dialogoBeneficios = useRef<HTMLDialogElement>(null);
  const [banners, setBanners] = useState<BannerPortada[]>([]);
  const [colecciones, setColecciones] = useState<ColeccionPortada[]>([]);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [carruselPausado, setCarruselPausado] = useState(false);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (vertical) qs.set("vertical", vertical);
    if (barrio) qs.set("zona", barrio);
    fetch(`/api/v1/marketing/portada?${qs.toString()}`, { cache: "no-store" })
      .then(r => r.ok ? r.json() : null)
      .then((d: { banners?: BannerPortada[]; colecciones?: ColeccionPortada[] } | null) => {
        if (!d) return;
        setBanners(d.banners ?? []);
        setColecciones(d.colecciones ?? []);
        setBannerIdx(0);
      })
      .catch(() => {});
  }, [vertical, barrio]);

  useEffect(() => {
    if (banners.length <= 1 || carruselPausado) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setBannerIdx(i => (i + 1) % banners.length), 5000);
    return () => clearInterval(t);
  }, [banners.length, carruselPausado]);

  useEffect(() => {
    if (beneficiosAbierto && !dialogoBeneficios.current?.open) dialogoBeneficios.current?.showModal();
    if (!beneficiosAbierto && dialogoBeneficios.current?.open) dialogoBeneficios.current.close();
  }, [beneficiosAbierto]);

  useEffect(() => {
    try {
      const b = localStorage.getItem("ayp.barrio"); if (b && BARRIOS[b]) setBarrio(b);
      setRecientes(JSON.parse(localStorage.getItem("ayp.busquedas") ?? "[]").slice(0, 8));
      setDelivery(localStorage.getItem("ayp.modo") !== "recojo");
    } catch { /* sin almacenamiento */ }
  }, []);

  // Búsqueda global con espera corta: el servidor agrupa locales, platos y productos.
  useEffect(() => {
    const q = consulta.trim();
    if (q.length < 2) { setResultados(null); setBuscando(false); return; }
    setBuscando(true);
    const control = new AbortController();
    const espera = setTimeout(() => {
      const url = `/api/v1/buscar?${new URLSearchParams({ q, ...(ciudad ? { ciudad: ciudad.slug } : {}) })}`;
      fetch(url, { signal: control.signal }).then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
        .then((r: Resultados) => { setResultados(r); setGrupo("todo"); setBuscando(false); })
        .catch(e => { if (e.name !== "AbortError") { setBuscando(false); setAviso("No se pudo buscar ahora. Vuelve a intentarlo."); } });
    }, 300);
    return () => { clearTimeout(espera); control.abort(); };
  }, [consulta, ciudad]);

  function recordar(q: string) {
    const lista = [q, ...recientes.filter(x => x !== q)].slice(0, 8);
    setRecientes(lista);
    try { localStorage.setItem("ayp.busquedas", JSON.stringify(lista)); } catch { /* sin almacenamiento */ }
  }
  function cambiarBarrio(b: string) { setBarrio(b); try { localStorage.setItem("ayp.barrio", b); } catch { /* sin almacenamiento */ } }
  function cambiarModo(d: boolean) { setDelivery(d); try { localStorage.setItem("ayp.modo", d ? "delivery" : "recojo"); } catch { /* sin almacenamiento */ } }

  useEffect(() => {
    const destinos = comercios.filter(c => c.lat != null && c.lng != null).map(c => ({ id: c.branchId, lat: c.lat!, lng: c.lng! })).slice(0, 25);
    if (!destinos.length) return;
    const [lat, lng] = BARRIOS[barrio] ?? BARRIOS.Centro;
    let activo = true;
    fetch("/api/v1/mapa/distancias", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origen: { lat, lng }, destinos }),
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (activo && d?.resultados) setRutasSede(d.resultados); })
      .catch(() => { /* usa respaldo haversine */ });
    return () => { activo = false; };
  }, [barrio, comercios]);

  const abierto = (c: Comercio) => c.attention?.abierta !== false;
  const distKm = (c: Comercio) => {
    const r = rutasSede[c.branchId];
    return r ? r.distanciaM / 1000 : km(c, barrio);
  };
  const minutos = (c: Comercio) => {
    const r = rutasSede[c.branchId];
    return (c.prepMinutes ?? 25) + (delivery ? (r ? r.duracionMin + 4 : Math.round((km(c, barrio) ?? 1.5) * 4) + 5) : 0);
  };
  const tiempo = (c: Comercio) => `${minutos(c)}–${minutos(c) + 10} min`;
  const envio = (c: Comercio) => !delivery ? "Recojo en local" : c.deliveryFeeCents == null ? "Solo recojo" : c.deliveryFeeCents === 0 ? "Envío gratis" : `Envío ${soles(c.deliveryFeeCents)}`;
  const promoCorta = (c: Comercio) => c.promo ? (c.promo.kind === "porcentaje" ? `${c.promo.value}% dscto.` : `${soles(c.promo.value)} dscto.`) : null;

  const visibles = useMemo(() => {
    const lista = comercios.filter(c => {
      if (vertical && c.vertical !== vertical) return false;
      if (cocina && !c.cuisines.includes(cocina)) return false;
      if (filtros.includes("abierto") && !abierto(c)) return false;
      if (filtros.includes("promo") && !c.promo) return false;
      if (filtros.includes("gratis") && c.deliveryFeeCents !== 0) return false;
      if (filtros.includes("billetera") && !c.paymentMethods.some(m => m === "yape" || m === "plin")) return false;
      if (filtros.includes("estrellas") && (c.rating ?? 0) < 4) return false;
      if (filtros.includes("economico") && (c.minOrderCents ?? 0) > 1500) return false;
      return true;
    });
    const puntaje = (c: Comercio) => (abierto(c) ? 100 : 0) + (c.rating ?? 4) * 10 + Math.log1p(c.popularity ?? 0) * 3 - (distKm(c) ?? 1) * 2 + (c.promo ? 4 : 0);
    const orden_ = {
      recomendados: (a: Comercio, b: Comercio) => puntaje(b) - puntaje(a),
      cerca: (a: Comercio, b: Comercio) => (distKm(a) ?? 99) - (distKm(b) ?? 99),
      rapido: (a: Comercio, b: Comercio) => minutos(a) - minutos(b),
      calificados: (a: Comercio, b: Comercio) => (b.rating ?? 0) - (a.rating ?? 0),
    }[orden];
    return [...lista].sort(orden_);
  }, [comercios, vertical, cocina, filtros, orden, barrio, delivery, rutasSede]);

  const inicio = !vertical && !cocina;
  const carruseles = inicio && !filtros.length && comercios.length >= 6;
  const elegida = datos.verticales.find(v => v.slug === vertical);
  const cocinaElegida = datos.cocinas.find(k => k.slug === cocina);
  const titulo = elegida?.nombre ?? cocinaElegida?.nombre ?? "Todos los locales";

  function irAlListado() { requestAnimationFrame(() => listado.current?.scrollIntoView({ behavior: "smooth", block: "start" })); }

  function Tarjeta({ c, compacta = false }: { c: Comercio; compacta?: boolean }) {
    const distancia = distKm(c);
    const promo = promoCorta(c);
    return <a className={compacta ? "ayp-local compacta" : "ayp-local"} data-testid={compacta ? undefined : `comercio-${c.slug}`} data-sede={c.branchId}
      href={`/vitrina/${encodeURIComponent(c.slug)}?sede=${encodeURIComponent(c.branchId)}`}>
      <div className="ayp-local-foto">{c.coverImage ? <img src={c.coverImage} alt="" loading="lazy"/> : <span className="ayp-sin-foto"><Icono tipo={iconoCategoria(c.category)}/></span>}
        {promo && <span className="ayp-promo"><Icono tipo="etiqueta" size={15}/>{promo}</span>}
        {c.altaDemanda && abierto(c) && <span className="ayp-promo" data-testid={compacta ? undefined : `alta-demanda-${c.slug}`}>Alta demanda</span>}
        {!abierto(c) && <span className="ayp-cerrado">{c.pausedUntil
          ? `Cerrado por ahora · abre a las ${new Intl.DateTimeFormat("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" }).format(new Date(c.pausedUntil))}`
          : c.attention?.mensaje || "Cerrado ahora"}</span>}
        {c.logo && <img className="ayp-logo" src={c.logo} alt="" loading="lazy"/>}
      </div>
      <div className="ayp-local-datos">
        <h3>{c.name}{c.esPrueba && <span className="ayp-promo" style={{ marginLeft: "0.4rem", fontSize: "0.75rem" }}>Comercio de prueba</span>}</h3>
        <p className="ayp-servicio">{c.rating != null ? <span className="ayp-estrellas"><Icono tipo="estrella" size={15}/> {decimal(c.rating)} <span>({c.reviews ?? 0})</span></span> : <span className="ayp-nuevo">Nuevo</span>}
          <span>· {tiempo(c)}</span><span className={c.deliveryFeeCents === 0 && delivery ? "gratis" : undefined}>· {envio(c)}</span></p>
        {!compacta && <p className="ayp-detalle">{[c.tagline ?? c.category, (c.minOrderCents ?? 0) > 0 ? `Mín. ${soles(c.minOrderCents!)}` : null, distancia != null ? `${decimal(distancia)} km` : null].filter(Boolean).join(" · ")}</p>}
        {!compacta && !!c.paymentMethods?.length && <ul className="ayp-chips" aria-label="Medios de pago">{c.paymentMethods.map(m => <li key={m}>{ETIQUETA_MEDIO_PAGO[m]}</li>)}</ul>}
      </div>
    </a>;
  }

  function Carrusel({ nombre, lista }: { nombre: string; lista: Comercio[] }) {
    if (lista.length < 2) return null;
    const id = `carrusel-${normalizar(nombre).replace(/[^a-z]+/g, "-")}`;
    return <section className="ayp-carrusel" aria-labelledby={id}><h2 id={id}>{nombre}</h2>
      <div className="ayp-riel">{lista.map(c => <Tarjeta key={c.branchId} c={c} compacta/>)}</div></section>;
  }

  const masPedidos = [...comercios].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)).slice(0, 8);
  const cerca = [...comercios].filter(abierto).sort((a, b) => (distKm(a) ?? 99) - (distKm(b) ?? 99)).slice(0, 8);
  const nuevos = [...comercios].sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))).slice(0, 8);
  const gratis = comercios.filter(c => c.deliveryFeeCents === 0);

  const r = resultados;
  const totalResultados = r ? r.locales.length + r.platos.length + r.productos.length : 0;
  const totalBeneficios = datos.promociones.length + (datos.enviosGratis?.length ?? 0);
  const platosOrdenados = r ? (compararPrecios ? [...r.platos].sort((a, b) => a.priceCents - b.priceCents) : r.platos) : [];
  const productosOrdenados = r ? (compararPrecios ? [...r.productos].sort((a, b) => a.priceCents - b.priceCents) : r.productos) : [];
  const filaProducto = (p: ResultadoProducto) => <li key={p.id}><a href={`/vitrina/${encodeURIComponent(p.slug)}?sede=${encodeURIComponent(p.branchId)}`} onClick={() => recordar(consulta.trim())}>
    {p.image ? <img src={p.image} alt="" loading="lazy"/> : <span className="ayp-sin-foto"><Icono tipo="plato"/></span>}
    <span><strong>{p.name}</strong><span>{p.comercio}{p.unit ? ` · ${p.unit}` : ""}</span></span><b>{soles(p.priceCents)}</b></a></li>;

  function copiarCodigo(codigo: string) {
    navigator.clipboard?.writeText(codigo).catch(() => {});
    setCopiado(codigo);
    setTimeout(() => setCopiado(c => (c === codigo ? null : c)), 2000);
  }

  return <Marco escaparate ingresoActivo={ingresoActivo}><main id="principal" className="ayp-limite ayp-app">
    <h1 className="ayp-oculto">{MARCA.nombre} · delivery y recojo en {ciudad?.name ?? "Huamanga"}</h1>
    <section className="ayp-entrega" aria-label="Entrega">
      <label className="ayp-donde"><Icono tipo="pin"/><span><small>{delivery ? "Entregar en" : "Recoger cerca de"}</small>
        <select aria-label="Barrio de entrega" value={barrio} onChange={e => cambiarBarrio(e.target.value)}>{Object.keys(BARRIOS).map(b => <option key={b}>{b}</option>)}</select>
        <span className="ayp-ciudad-texto">{lugar}</span></span></label>
      <div className="ayp-entrega-acciones">
        {totalBeneficios > 0 && <button type="button" className="ayp-beneficios-btn" onClick={() => setBeneficiosAbierto(true)}>
          <Icono tipo="etiqueta" size={17}/> Beneficios <em>{totalBeneficios}</em></button>}
        <div className="ayp-modo" role="group" aria-label="Modalidad">
          <button type="button" aria-pressed={delivery} onClick={() => cambiarModo(true)}><Icono tipo="moto" size={18}/>Delivery</button>
          <button type="button" aria-pressed={!delivery} onClick={() => cambiarModo(false)}><Icono tipo="tienda" size={18}/>Recojo</button>
        </div>
      </div>
      {/* 023 · Con dos o más ciudades activas, el comprador elige la suya; la elección queda en la dirección. */}
      {ciudades.length > 1 && <form className="ayp-ciudad" method="get" action="/" aria-label="Elegir ciudad">
        <label>Ciudad<select name="ciudad" defaultValue={ciudad?.slug}>{ciudades.map(c => <option key={c.slug} value={c.slug}>{c.name} · {c.region}</option>)}</select></label>
        <button type="submit" className="ayp-boton secundaria">Cambiar</button></form>}
      <label className="ayp-busqueda ayp-buscador"><Icono tipo="busca"/><input type="search" aria-label="Buscar locales, platos y productos" placeholder="Busca locales, platos y productos"
        value={consulta} onChange={e => setConsulta(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && consulta.trim().length >= 2) recordar(consulta.trim()); }}/>
        {consulta && <button type="button" className="ayp-limpiar" aria-label="Borrar búsqueda" onClick={() => setConsulta("")}><Icono tipo="cerrar" size={18}/></button>}</label>
    </section>
    {aviso && <p className="ayp-aviso" role="status">{aviso}</p>}

    {consulta.trim().length >= 2 ? <section className="ayp-resultados" aria-labelledby="titulo-resultados" aria-busy={buscando}>
      <h2 id="titulo-resultados">{buscando ? "Buscando…" : totalResultados ? `${totalResultados} resultados para «${r?.consulta}»` : `Sin resultados para «${r?.consulta ?? consulta.trim()}»`}</h2>
      {buscando && <div className="ayp-esqueletos" aria-hidden="true">{[0, 1, 2].map(i => <div key={i} className="ayp-esqueleto fila"/>)}</div>}
      {!buscando && r && totalResultados > 0 && <div className="ayp-pildoras" role="group" aria-label="Tipo de resultado">
        {(["todo", "locales", "platos", "productos"] as const).filter(g => g === "todo" || r[g].length).map(g =>
          <button type="button" key={g} aria-pressed={grupo === g} onClick={() => setGrupo(g)}>{g === "todo" ? "Todo" : `${g[0].toUpperCase()}${g.slice(1)} (${r[g].length})`}</button>)}
        {(r.platos.length + r.productos.length) >= 2 && <button type="button" className="ayp-comparar-btn" aria-pressed={compararPrecios} onClick={() => setCompararPrecios(v => !v)}>
          <Icono tipo="ordenar" size={16}/> Comparar precios</button>}</div>}
      {!buscando && r && !totalResultados && <div role="status" className="ayp-vacio"><Flor/><p><strong>No encontramos nada con esa palabra.</strong></p><p>Prueba con «pollo», «pizza» o el nombre de un local.</p></div>}
      {!buscando && r && !!r.locales.length && (grupo === "todo" || grupo === "locales") && <><h3 className="ayp-grupo">Locales</h3><div className="ayp-locales">{r.locales.map(c => <Tarjeta key={c.branchId} c={c}/>)}</div></>}
      {!buscando && r && !!platosOrdenados.length && (grupo === "todo" || grupo === "platos") && <><h3 className="ayp-grupo">Platos{compararPrecios ? " · menor precio primero" : ""}</h3><ul className={compararPrecios ? "ayp-filas comparar" : "ayp-filas"}>{platosOrdenados.map(filaProducto)}</ul></>}
      {!buscando && r && !!productosOrdenados.length && (grupo === "todo" || grupo === "productos") && <><h3 className="ayp-grupo">Productos{compararPrecios ? " · menor precio primero" : ""}</h3><ul className={compararPrecios ? "ayp-filas comparar" : "ayp-filas"}>{productosOrdenados.map(filaProducto)}</ul></>}
    </section> : <>
      {(recientes.length > 0) && <div className="ayp-sugerencias" aria-label="Búsquedas recientes" role="group">{recientes.map(s => <button type="button" key={s} onClick={() => setConsulta(s)}><Icono tipo="historial" size={16}/>{s}</button>)}</div>}

      {inicio && <nav className="ayp-verticales" aria-label="Categorías de comercio">{datos.verticales.map(v => {
        const pronto = v.proximamente;
        if (v.enlace && !pronto) return <a key={v.slug} href={v.enlace} className={`v-${v.icono}`} aria-label={`${v.nombre}, encargos punto a punto`}>
          <span className="ayp-v-icono"><Icono tipo={ICONO_VERTICAL[v.icono] ?? "tienda"} size={30}/></span>{v.nombre}</a>;
        return <button type="button" key={v.slug} className={`v-${v.icono}`} aria-pressed={vertical === v.slug} aria-label={pronto ? `${v.nombre}, próximamente` : `${v.nombre}, ${v.cantidad} ${v.cantidad === 1 ? "local" : "locales"}`}
          onClick={() => { if (pronto) { setAviso(v.detalle ?? "Pronto en Huamanga."); return; } setVertical(vertical === v.slug ? null : v.slug); setCocina(null); setAviso(null); irAlListado(); }}>
          <span className="ayp-v-icono"><Icono tipo={ICONO_VERTICAL[v.icono] ?? "tienda"} size={30}/>{pronto && <em>Pronto</em>}</span>{v.nombre}</button>;
      })}</nav>}

      {inicio && banners.length > 0 && (
        <section
          className="ayp-carrusel-banners"
          aria-roledescription="carousel"
          aria-label="Destacados de Qatu Food"
          data-testid="portada-carrusel"
          onKeyDown={e => {
            if (e.key === "ArrowLeft") setBannerIdx(i => (i - 1 + banners.length) % banners.length);
            if (e.key === "ArrowRight") setBannerIdx(i => (i + 1) % banners.length);
          }}
          style={{ margin: "12px 0", borderRadius: 14, overflow: "hidden", border: "1px solid #e5e7eb", background: "#18181b", color: "#ffffff" }}
        >
          {(() => {
            const b = banners[bannerIdx % banners.length];
            const href = b.destinoTipo === "local" && b.destinoValor ? `/vitrina/${encodeURIComponent(b.destinoValor)}` : "#restaurantes";
            return (
              <div style={{ position: "relative", minHeight: 132, background: b.colorFondo || "#18181b", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", gap: 12 }}>
                <div style={{ background: "rgba(17, 24, 39, 0.88)", color: "#ffffff", padding: "12px 14px", borderRadius: 10, maxWidth: "75%" }}>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: "1.05rem" }}>{b.titulo}</p>
                  {b.subtitulo && <p style={{ margin: "4px 0 8px", fontSize: "0.9rem", color: "#f3f4f6" }}>{b.subtitulo}</p>}
                  <a
                    href={href}
                    style={{ color: "#fde68a", fontWeight: 600, textDecoration: "underline" }}
                    onClick={() => {
                      fetch("/api/v1/marketing/portada", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ tipo: "banner", id: b.id, evento: "toque" }),
                      }).catch(() => {});
                    }}
                  >
                    Ver promoción
                  </a>
                </div>
                {b.imagenUrl && <img src={b.imagenUrl} alt={b.altText} width={160} height={80} style={{ borderRadius: 8, objectFit: "cover" }}/>}
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button
                    type="button"
                    aria-label={carruselPausado ? "Reanudar carrusel" : "Pausar carrusel"}
                    aria-pressed={carruselPausado}
                    onClick={() => setCarruselPausado(p => !p)}
                    style={{ background: "#111827", color: "#ffffff", border: "1px solid #9ca3af", borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}
                  >
                    {carruselPausado ? "Reanudar" : "Pausar"}
                  </button>
                  {banners.length > 1 && (
                    <>
                      <button type="button" aria-label="Banner anterior" onClick={() => setBannerIdx(i => (i - 1 + banners.length) % banners.length)}
                        style={{ background: "#111827", color: "#ffffff", border: "1px solid #9ca3af", borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}>‹</button>
                      <button type="button" aria-label="Siguiente banner" onClick={() => setBannerIdx(i => (i + 1) % banners.length)}
                        style={{ background: "#111827", color: "#ffffff", border: "1px solid #9ca3af", borderRadius: 8, padding: "6px 10px", cursor: "pointer" }}>›</button>
                    </>
                  )}
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {inicio && colecciones.length > 0 && (
        <section aria-label="Colecciones destacadas" data-testid="portada-colecciones" style={{ margin: "12px 0" }}>
          {colecciones.map(col => (
            <div key={col.id} style={{ marginBottom: 12 }}>
              <h2 className="ayp-h2" style={{ marginBottom: 4 }}>{col.titulo}</h2>
              {col.subtitulo && <p style={{ margin: "0 0 8px", fontSize: "0.9rem", color: "#4b5563" }}>{col.subtitulo}</p>}
              <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 4 }}>
                {col.platos.map(pl => (
                  <a key={`${pl.branchId}-${pl.id}`} href={`/vitrina/${encodeURIComponent(pl.localSlug)}?sede=${encodeURIComponent(pl.branchId)}`}
                    style={{ minWidth: 160, border: "1px solid #e5e7eb", borderRadius: 10, padding: "10px 12px", textDecoration: "none", color: "#111827", background: "#ffffff" }}>
                    <strong style={{ display: "block", fontSize: "0.95rem" }}>{pl.nombre}</strong>
                    <span style={{ fontSize: "0.85rem", color: "#4b5563" }}>{pl.localNombre} · {soles(pl.precioCentimos)}</span>
                  </a>
                ))}
                {col.locales.map(loc => (
                  <a key={loc.branchId} href={`/vitrina/${encodeURIComponent(loc.slug)}?sede=${encodeURIComponent(loc.branchId)}`}
                    style={{ minWidth: 160, border: "1px solid #e5e7eb", borderRadius: 10, padding: "10px 12px", textDecoration: "none", color: "#111827", background: "#ffffff" }}>
                    <strong style={{ display: "block", fontSize: "0.95rem" }}>{loc.nombre}</strong>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {inicio && (datos.promociones.length > 0 || !!datos.enviosGratis?.length) && <section className="ayp-promos" aria-label="Promociones">{datos.enviosGratis?.map(g =>
        <div key={g.nombre} className="ayp-banner ayp-banner-envio" data-testid="banner-envio-gratis">
          <span className="ayp-banner-texto"><small>{MARCA.nombre} paga tu envío</small><strong>{g.topeCentimos ? `Hasta ${soles(g.topeCentimos)} de envío` : "Envío gratis"}</strong>
          <span>{g.zona ? `En ${g.zona}` : "En todas las zonas"}{g.minimoCentimos ? ` · pedidos desde ${soles(g.minimoCentimos)}` : ""} · hasta el {g.hasta.split("-").reverse().join("/")}</span></span>
          <Icono tipo="moto" size={56}/></div>)}{datos.promociones.map((p, i) =>
        <a key={p.branchId} className={`ayp-banner t${i % 4}`} href={`/vitrina/${encodeURIComponent(p.slug)}?sede=${encodeURIComponent(p.branchId)}`}>
          <span className="ayp-banner-texto"><small>{p.comercio}</small><strong>{p.titulo}</strong><span>Código <b>{p.codigo}</b></span></span>
          {p.imagen && <img src={p.imagen} alt="" loading="lazy"/>}</a>)}</section>}

      {!vertical && datos.cocinas.length > 0 && <section aria-labelledby="titulo-cocinas"><h2 id="titulo-cocinas" className="ayp-h2">¿Qué se te antoja?</h2>
        <div className="ayp-filtros" role="group" aria-label="Tipos de comida">{datos.cocinas.map(k =>
          <button aria-pressed={cocina === k.slug} key={k.slug} type="button" onClick={() => { setCocina(cocina === k.slug ? null : k.slug); irAlListado(); }}>
            <span className="ayp-chip-icono" aria-hidden="true"><Icono tipo={ICONO_VERTICAL[k.icono] ?? "plato"} size={26}/></span>{k.nombre}</button>)}</div></section>}

      {carruseles && <>
        <Carrusel nombre="Cerca de ti" lista={cerca}/>
        <Carrusel nombre={`Los más pedidos en ${ciudad?.name ?? "Huamanga"}`} lista={masPedidos}/>
        {gratis.length > 1 && <Carrusel nombre="Envío gratis" lista={gratis}/>}
        <Carrusel nombre={`Nuevos en ${MARCA.nombre}`} lista={nuevos}/>
      </>}

      <section id="restaurantes" ref={listado} className="ayp-listado" aria-labelledby="titulo-locales">
        <div className="ayp-seccion-fila"><div>
          {!inicio && <button type="button" className="ayp-enlace" onClick={() => { setVertical(null); setCocina(null); }}><Icono tipo="volver" size={17}/> Inicio</button>}
          <h2 id="titulo-locales">{titulo}</h2><p>{visibles.length === 1 ? "1 local" : `${visibles.length} locales`} en {ciudad?.name ?? "Huamanga"}</p></div></div>
        {elegida?.aviso && <p className="ayp-aviso legal" role="note">{elegida.aviso}</p>}
        <div className="ayp-orden">
          <label><Icono tipo="ordenar" size={18}/><span className="ayp-oculto">Ordenar por</span>
            <select value={orden} onChange={e => setOrden(e.target.value as Orden)}>{Object.entries(ORDENES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <div className="ayp-pildoras" role="group" aria-label="Filtros">{(Object.keys(FILTROS) as Filtro[]).map(f =>
            <button type="button" key={f} aria-pressed={filtros.includes(f)} onClick={() => setFiltros(filtros.includes(f) ? filtros.filter(x => x !== f) : [...filtros, f])}>{FILTROS[f]}</button>)}</div>
        </div>
        <div className="ayp-locales">{visibles.map(c => <Tarjeta key={c.branchId} c={c}/>)}</div>
        {!visibles.length && <div role="status" className="ayp-vacio"><Flor/><p><strong>No hay locales con esos filtros.</strong></p><p>Quita un filtro o mira todas las categorías.</p>
          <button type="button" className="ayp-boton secundaria" onClick={() => { setFiltros([]); setCocina(null); setVertical(null); }}>Ver todos</button></div>}
      </section>
    </>}
    <dialog ref={dialogoBeneficios} className="ayp-dialogo ayp-beneficios" onCancel={() => setBeneficiosAbierto(false)} aria-labelledby="titulo-beneficios">
      <div className="ayp-beneficios-cab">
        <h2 id="titulo-beneficios">Beneficios y cupones</h2>
        <button type="button" className="ayp-limpiar" aria-label="Cerrar beneficios" onClick={() => setBeneficiosAbierto(false)}><Icono tipo="cerrar" size={18}/></button>
      </div>
      <div className="ayp-beneficios-tabs" role="tablist" aria-label="Tipo de beneficio">
        <button type="button" role="tab" aria-selected={tabBeneficios === "cupones"} onClick={() => setTabBeneficios("cupones")}>Cupones ({datos.promociones.length})</button>
        <button type="button" role="tab" aria-selected={tabBeneficios === "envios"} onClick={() => setTabBeneficios("envios")}>Envíos gratis ({datos.enviosGratis?.length ?? 0})</button>
      </div>
      {tabBeneficios === "cupones" ? <ul className="ayp-beneficios-lista">
        {datos.promociones.map(p => <li key={p.branchId} className="ayp-cupon-card">
          <small>{p.comercio}</small>
          <strong>{p.titulo}</strong>
          <span>{p.detalle}</span>
          <div className="ayp-cupon-pie">
            <span className="ayp-codigo-chip">Código: {p.codigo}</span>
            <div style={{ display: "flex", gap: ".45rem", flexWrap: "wrap" }}>
              <button type="button" className="ayp-boton secundaria" style={{ minHeight: 40, padding: ".4rem .9rem" }} onClick={() => copiarCodigo(p.codigo)}>
                {copiado === p.codigo ? "Copiado" : "Copiar"}
              </button>
              <a className="ayp-boton principal" style={{ minHeight: 40, padding: ".4rem .9rem" }} href={`/vitrina/${encodeURIComponent(p.slug)}?sede=${encodeURIComponent(p.branchId)}`}>Ir al local</a>
            </div>
          </div>
        </li>)}
        {!datos.promociones.length && <li className="ayp-cupon-card"><span>No hay cupones activos en este momento.</span></li>}
      </ul> : <ul className="ayp-beneficios-lista">
        {(datos.enviosGratis ?? []).map(g => <li key={g.nombre} className="ayp-cupon-card envio">
          <small>{MARCA.nombre} paga tu envío</small>
          <strong>{g.topeCentimos ? `Hasta ${soles(g.topeCentimos)} de descuento en envío` : "Envío gratis"}</strong>
          <span>{g.zona ? `En ${g.zona}` : "En todas las zonas"}{g.minimoCentimos ? ` · pedidos desde ${soles(g.minimoCentimos)}` : ""} · válido hasta el {g.hasta.split("-").reverse().join("/")}</span>
        </li>)}
        {!(datos.enviosGratis?.length) && <li className="ayp-cupon-card"><span>No hay campañas de envío gratis activas ahora.</span></li>}
      </ul>}
    </dialog>
  </main></Marco>;
}
