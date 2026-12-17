// Trabajador de avisos: muestra los avisos push (030) y enfoca o abre la página al tocarlos.
// No intercepta peticiones ni guarda datos. Los textos llegan sin datos personales.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let aviso = {};
  try { aviso = event.data ? event.data.json() : {}; } catch { aviso = { titulo: 'Qatu Food', cuerpo: event.data ? event.data.text() : '' }; }
  const urgente = aviso.urgente === true;
  const url = typeof aviso.url === 'string' && aviso.url.startsWith('/') ? aviso.url : self.registration.scope;
  event.waitUntil(self.registration.showNotification(String(aviso.titulo || 'Qatu Food').slice(0, 80), {
    body: String(aviso.cuerpo || '').slice(0, 200),
    tag: String(aviso.etiqueta || 'qatu'),
    lang: 'es-PE',
    icon: '/marca/qatu-192.png',
    badge: '/marca/qatu-192.png',
    // Oferta de viaje: insistente (vibración larga, se queda en pantalla y vuelve a sonar si se repite).
    renotify: urgente,
    requireInteraction: urgente,
    vibrate: urgente ? [500, 200, 500, 200, 500, 200, 800] : [200],
    data: { url },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || self.registration.scope, self.location.origin);
  if (destino.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find(v => v.url.startsWith(self.registration.scope.replace(/\/$/, '')));
    if (abierta) return abierta.focus();
    return self.clients.openWindow(destino.href);
  })());
});
