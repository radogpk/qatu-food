import { MARCA } from '../marca';
import type { Metadata } from 'next';

export const metadataVitrina: Metadata = {
  manifest: '/aplicacion.webmanifest',
  icons: { apple: '/marca/qatu-192.png', icon: '/marca/qatu-192.png' },
  appleWebApp: { capable: true, title: MARCA.nombre },
};
