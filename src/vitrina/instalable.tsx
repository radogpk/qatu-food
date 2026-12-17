'use client';
import { useEffect } from 'react';

export function VitrinaInstalable() {
  useEffect(() => {
    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/compradores-sw.js').catch(() => {
        // La navegación normal también funciona cuando el navegador impide registrar el servicio.
      });
    }
  }, []);
  return null;
}
