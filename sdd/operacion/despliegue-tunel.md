# Alternativa gratuita: Túnel de Cloudflare desde tu PC

Opción de respaldo sin costo si Oracle Cloud Always Free no tiene capacidad Ampere A1 disponible en tu región. **Limitación:** el sitio solo responde mientras la PC esté encendida.

1. **Requisitos**
   - Dominio agregado en Cloudflare (plan gratuito) y `cloudflared` instalado en Windows como servicio.
   - Caddy corriendo en local (`docker compose -f docker-compose.ensayo.yml --env-file .env.produccion up -d`).
2. **Crear y ejecutar el túnel**
   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create qatu-ensayo
   cloudflared tunnel route dns qatu-ensayo tudominio.pe
   ```
   En `config.yml` del túnel apuntar `https://tudominio.pe` hacia `https://localhost:443` (con `originRequest: { noTLSVerify: true }` solo en loopback hacia Caddy, o HTTP interno a Caddy).
3. **IP real del cliente y `QATU_PROXIES_CONFIABLES`**
   - Con Cloudflare Tunnel + Caddy hay **2 proxies** delante de la aplicación (`Cloudflare` → `Caddy` → `app1/app2`).
   - Configurar en `.env.produccion`:
     - `QATU_PROXIES_CONFIABLES=2`
     - `QATU_PROXIES_CONFIABLES_MOTIVO=Cloudflare Tunnel + Caddy`
   - En Caddy, configurar `trusted_proxies` con los rangos de Cloudflare (o `CF-Connecting-IP` reenviado en `X-Forwarded-For`) para que los límites por IP distingan a cada visitante real.
4. **Correo de atención**
   - Activar **Cloudflare Email Routing** (gratuito) en el mismo panel del dominio para reenviar `contacto@tudominio.pe` a tu correo personal.
