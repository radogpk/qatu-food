// El comprador puede volver a abrir la vitrina después de una desconexión.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !(url.pathname === '/' || url.pathname.startsWith('/vitrina/'))) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="es-PE"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión · AYP Huamanga</title><main><h1>Sin conexión</h1><p>Vuelve a abrir la vitrina cuando tengas conexión para consultar tu carrito o el estado de tu pedido.</p><a href="/">Volver a la vitrina</a></main></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  )));
});
