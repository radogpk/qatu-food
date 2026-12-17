# Despliegue gratuito en Oracle Cloud Always Free (ARM64)

Guía paso a paso para publicar el ensayo público de **Qatu Food** en una VM Ampere A1 gratuita de Oracle Cloud (2 OCPU, 12 GB RAM, 200 GB disco).

1. **Crear cuenta y VM Ampere A1**
   - Elegir región de origen **Santiago** (alternativa: São Paulo).
   - Crear instancia `VM.Standard.A1.Flex` con **2 OCPU** y **12 GB de RAM**, imagen **Ubuntu 24.04 Minimal aarch64**, y descargar la llave SSH pública/privada.
2. **Abrir puertos en la lista de seguridad y en `iptables`**
   - En la VCN (*Security List*): permitir `22/tcp` solo desde tu IP pública, `80/tcp` (`0.0.0.0/0`) y `443/tcp` (`0.0.0.0/0`).
   - Dentro de Ubuntu (Oracle bloquea 80/443 en `iptables` por defecto):
     ```bash
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
3. **DNS y correo de atención**
   - Crear registro DNS `A` del dominio apuntando a la IP pública de la VM.
   - Recomendado: activar el reenvío gratuito de correo de Cloudflare (`contacto@tudominio.pe` → correo personal) para `QATU_CORREO_ATENCION`.
4. **Instalar Docker y configurar `.env.produccion`**
   - Instalar Docker Engine y `docker compose` (`apt install docker.io docker-compose-v2`).
   - Copiar `.env.produccion.plantilla` a `.env.produccion`, activar `QATU_ENSAYO_PUBLICO=1` y `QATU_CODIGO_INVITACION=<TU_CODIGO>`, llenar `QATU_URL_PUBLICA=https://tudominio.pe`, `QATU_RUC`, `QATU_RAZON_SOCIAL`, `QATU_DOMICILIO` y `QATU_CORREO_ATENCION` reales **solo en el `.env.produccion` del servidor** (nunca en el repositorio).
   - Comprobar con `node scripts/comprobar-publicacion.mjs --env .env.produccion`.
5. **Levantar, preparar y sembrar el ensayo público**
   - Levantar el stack: `docker compose -f docker-compose.ensayo.yml --env-file .env.produccion up -d --build`.
   - Preparar base y crear admin 2FA:
     `docker compose -f docker-compose.ensayo.yml --env-file .env.produccion exec app1 node scripts/preparar-produccion.mjs --base-remota --si`
     `docker compose -f docker-compose.ensayo.yml --env-file .env.produccion exec -it app1 node scripts/crear-admin.mjs admin.qatu`
   - Sembrar los 8 comercios y 3 repartidores inventados:
     `docker compose -f docker-compose.ensayo.yml --env-file .env.produccion exec app1 node scripts/sembrar-ensayo-publico.mjs --base-remota`
   - Verificar en modo solo lectura:
     `node scripts/ensayo-docker.mjs --env .env.produccion --conservar`
6. **Respaldos y prevención de reclamación por inactividad**
   - Programar `respaldo-programado.mjs` diario y copiar fuera de la VM.
   - Para evitar que Oracle reclame la VM si el uso queda bajo 20 % durante 7 días: pasar la cuenta a **Pay As You Go** (mantiene los límites Always Free en S/ 0) o mantener actividad real periódica.
7. **Cierre del ensayo público antes del piloto real**
   - Ejecutar `node scripts/cerrar-ensayo-publico.mjs --base-remota` para borrar pedidos y contactos del ensayo, retirar `es_prueba` y apagar `QATU_ENSAYO_PUBLICO`.
