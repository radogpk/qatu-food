CREATE TABLE caja_plataforma (
    referencia text PRIMARY KEY CHECK (length(referencia) BETWEEN 1 AND 100),
    fecha date NOT NULL,
    comercio text REFERENCES merchants(id),
    concepto text NOT NULL CHECK (concepto IN (
        'alta', 'mensualidad', 'renovacion', 'web', 'soporte', 'comision_cobrada', 'despacho_cobrado',
        'incentivo', 'costo_comercio', 'costo_reparto', 'gasto_comun', 'retiro_fundador'
    )),
    centimos integer NOT NULL CHECK (centimos > 0),
    revierte text UNIQUE REFERENCES caja_plataforma(referencia),
    detalle text NOT NULL CHECK (length(detalle) BETWEEN 1 AND 240),
    registrado_en timestamptz NOT NULL DEFAULT now(),
    CHECK (revierte IS DISTINCT FROM referencia)
);
CREATE INDEX caja_plataforma_fecha ON caja_plataforma(fecha);
