import { MARCA } from '../marca';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ensayoPublicoActivo, FRASE_ENSAYO_PUBLICO } from '../piloto/ensayo-publico';
import './base.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: `${MARCA.nombre} · ${MARCA.lema}`, template: `%s · ${MARCA.nombre}` },
  description: 'Consulta los comercios de Huamanga y elige recojo o delivery según la cobertura de la sede.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const enEnsayo = ensayoPublicoActivo();
  return <html lang="es-PE"><body>
    {enEnsayo && (
      <div
        role="region"
        aria-label="Aviso de ensayo público"
        style={{
          background: '#ffd166',
          color: '#2d1a00',
          padding: '0.5rem 1rem',
          textAlign: 'center',
          fontWeight: 700,
          fontSize: '0.9rem',
          borderBottom: '1px solid #d4a017',
        }}
      >
        {FRASE_ENSAYO_PUBLICO}
      </div>
    )}
    {children}
  </body></html>;
}
