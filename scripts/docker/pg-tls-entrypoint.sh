#!/bin/sh
set -eu

TLS_DIR="/var/lib/postgresql/tls"
mkdir -p "$TLS_DIR"

if [ ! -f "$TLS_DIR/server.crt" ] || [ ! -f "$TLS_DIR/server.key" ]; then
  openssl req -new -x509 -days 3650 -nodes -subj "/CN=postgres" \
    -keyout "$TLS_DIR/server.key" -out "$TLS_DIR/server.crt"
fi

chown postgres:postgres "$TLS_DIR/server.key" "$TLS_DIR/server.crt"
chmod 600 "$TLS_DIR/server.key"
chmod 644 "$TLS_DIR/server.crt"

exec docker-entrypoint.sh postgres \
  -c ssl=on \
  -c ssl_cert_file="$TLS_DIR/server.crt" \
  -c ssl_key_file="$TLS_DIR/server.key" \
  -c shared_buffers=512MB
