import Link from "next/link";
import { obtenerDocumentosLegales, VERSION_LEGAL } from "../../piloto/legales";

export const dynamic = "force-dynamic";

export default function PaginaLegales() {
  const docs = obtenerDocumentosLegales();
  return (
    <main style={{ maxWidth: 820, margin: "0 auto", padding: "24px 16px 48px", fontFamily: "system-ui, sans-serif", lineHeight: 1.55 }}>
      <header style={{ marginBottom: 24 }}>
        <p style={{ margin: 0, fontSize: "0.9rem", color: "#52525b" }}>Versión vigente: {VERSION_LEGAL}</p>
        <h1 style={{ margin: "6px 0 8px" }}>Documentos legales y privacidad de Qatu Food</h1>
        <p style={{ margin: 0 }}>
          <Link href="/">Volver al inicio</Link> · <Link href="/libro-de-reclamaciones">Libro de Reclamaciones</Link>
        </p>
      </header>
      <nav aria-label="Índice de documentos legales" style={{ marginBottom: 24, padding: 12, background: "#f4f4f5", borderRadius: 8 }}>
        <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
          {docs.map(d => (
            <li key={d.slug}><a href={`#${d.slug}`}>{d.titulo}</a></li>
          ))}
        </ul>
      </nav>
      <div style={{ display: "grid", gap: 28 }}>
        {docs.map(d => (
          <section key={d.slug} id={d.slug} aria-labelledby={`tit-${d.slug}`} style={{ borderBottom: "1px solid #e4e4e7", paddingBottom: 20 }}>
            <h2 id={`tit-${d.slug}`}>{d.titulo}</h2>
            {d.secciones.map(s => (
              <div key={s.subtitulo} style={{ marginTop: 10 }}>
                <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{s.subtitulo}</h3>
                <p style={{ margin: 0, color: "#27272a" }}>{s.texto}</p>
              </div>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
