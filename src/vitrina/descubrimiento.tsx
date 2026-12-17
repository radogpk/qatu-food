"use client";

import { useState } from "react";
import type { Ciudad, Comercio } from "../catalogo/catalogo";
import { ETIQUETA_MEDIO_PAGO } from "../lib/pagos";
import { Flor, Icono, iconoCategoria, Marco } from "../webs/identidad";

function normalizar(valor: string) {
  return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function Descubrimiento({ comercios, ciudades = [], ciudad = null }: { comercios: Comercio[]; ciudades?: Ciudad[]; ciudad?: Ciudad | null }) {
  const lugar = ciudad ? `${ciudad.name}, ${ciudad.region}` : "Huamanga, Ayacucho";
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("");
  const categorias = [...new Set(comercios.map(c => c.category))];
  const visibles = comercios.filter(c => (!filtro || filtro === c.category) && normalizar(`${c.name} ${c.branchName} ${c.address} ${c.category}`).includes(normalizar(busqueda.trim())));
  // Primero los que atienden ahora; el orden del catálogo se conserva dentro de cada grupo.
  const ordenados = [...visibles.filter(c => c.attention?.abierta !== false), ...visibles.filter(c => c.attention?.abierta === false)];
  const portada = comercios.find(c => c.coverImage);
  return <Marco escaparate><main id="principal" className="ayp-limite ayp-inicio">
    <section className="ayp-portada" aria-labelledby="titulo-vitrina">
      <div className="ayp-portada-copy"><span className="ayp-localidad"><Icono tipo="pin" size={17}/> {lugar}</span>
        {/* 023 · Con dos o más ciudades activas, el comprador elige la suya; la elección queda en la dirección. */}
        {ciudades.length > 1 && <form className="ayp-ciudad" method="get" action="/" aria-label="Elegir ciudad">
          <label>Ciudad<select name="ciudad" defaultValue={ciudad?.slug}>{ciudades.map(c => <option key={c.slug} value={c.slug}>{c.name} · {c.region}</option>)}</select></label>
          <button type="submit" className="ayp-boton secundaria">Cambiar</button></form>}
        <h1 id="titulo-vitrina">¿Qué se come <em>hoy?</em></h1>
        <p>Recoge en el local o pide delivery donde haya cobertura.</p>
        <label className="ayp-busqueda"><Icono tipo="busca"/><input type="search" aria-label="Buscar restaurante" placeholder="Busca un restaurante o un plato" value={busqueda} onChange={e => setBusqueda(e.target.value)}/></label>
        <a href="#restaurantes" className="ayp-boton principal">Explorar restaurantes <Icono tipo="flecha"/></a>
      </div>
      <div className="ayp-portada-arte"><div className="ayp-retablo">{portada?.coverImage && <img alt={`Portada de ${portada.name}`} src={portada.coverImage} fetchPriority="high"/>}</div><Flor className="ayp-flor uno"/><Flor className="ayp-flor dos"/></div>
    </section>
    <section id="restaurantes" className="ayp-listado" aria-labelledby="titulo-restaurantes">
      <div className="ayp-seccion-fila"><div><h2 id="titulo-restaurantes">Restaurantes</h2><p>{ordenados.length === 1 ? "1 restaurante" : `${ordenados.length} restaurantes`} en {ciudad?.name ?? "Huamanga"} · pide para recoger o con delivery</p></div></div>
      <div className="ayp-filtros" role="group" aria-label="Categorías">{["", ...categorias].map(c => <button aria-pressed={filtro === c} key={c} type="button" onClick={() => setFiltro(c)}>
        <span className="ayp-chip-icono" aria-hidden="true"><Icono tipo={c ? iconoCategoria(c) : "tienda"} size={18}/></span>{c || "Todos"}</button>)}</div>
      <div className="ayp-restaurantes">{ordenados.map(c => {
        const abierta = c.attention?.abierta !== false;
        return <a className="ayp-ficha" data-testid={`comercio-${c.slug}`} data-sede={c.branchId} href={`/vitrina/${encodeURIComponent(c.slug)}?sede=${encodeURIComponent(c.branchId)}`} key={c.branchId}>
          <div className="ayp-ficha-foto">{c.coverImage ? <img src={c.coverImage} alt="" loading="lazy"/> : <span className="ayp-sin-foto"><Icono tipo={iconoCategoria(c.category)}/></span>}
            <span className={abierta ? "ayp-sello" : "ayp-sello cerrado"}>{abierta ? "Abierto" : "Cerrado ahora"}</span></div>
          <div className="ayp-ficha-cuerpo"><div><h3>{c.name}</h3><span className="ayp-tipo">{c.category} · {c.branchName}</span><span className="ayp-direccion"><Icono tipo="pin" size={17}/>{c.address}</span>
            {!!c.paymentMethods?.length && <ul className="ayp-chips" aria-label="Medios de pago">{c.paymentMethods.map(m => <li key={m}>{ETIQUETA_MEDIO_PAGO[m]}</li>)}</ul>}</div>
            <span className="ayp-ir" aria-hidden="true"><Icono tipo="flecha"/></span></div>
        </a>;
      })}</div>
      {!ordenados.length && <div role="status" className="ayp-vacio"><Flor/><p><strong>No encontramos restaurantes con esa búsqueda.</strong></p><p>Prueba con otra palabra o mira todas las categorías.</p><button type="button" className="ayp-boton secundaria" onClick={() => { setBusqueda(""); setFiltro(""); }}>Ver todos</button></div>}
    </section>
  </main></Marco>;
}
