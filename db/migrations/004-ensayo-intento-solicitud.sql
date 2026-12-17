CREATE UNIQUE INDEX ensayo_solicitud_clave_unica ON ensayo_repartos(solicitud_clave)
WHERE solicitud_clave IS NOT NULL;
