CREATE TABLE ensayo_tarifas (
    zona text NOT NULL, franja text NOT NULL,
    envio integer NOT NULL CHECK(envio >= 0),
    operador integer NOT NULL CHECK(operador BETWEEN 0 AND envio),
    cupo integer NOT NULL CHECK(cupo > 0),
    PRIMARY KEY(zona,franja)
);
INSERT INTO ensayo_tarifas(zona,franja,envio,operador,cupo) VALUES
    ('Centro','Almuerzo',900,800,2),('Centro','Noche',1000,900,1),
    ('Zona B','Almuerzo',1100,1000,2),('Zona B','Noche',1200,1100,1);
CREATE TABLE ensayo_cupos (
    zona text NOT NULL, franja text NOT NULL, dia date NOT NULL,
    limite integer NOT NULL CHECK(limite > 0),
    ocupados integer NOT NULL DEFAULT 0 CHECK(ocupados BETWEEN 0 AND limite),
    PRIMARY KEY (zona,franja,dia),
    FOREIGN KEY (zona,franja) REFERENCES ensayo_tarifas(zona,franja)
);
CREATE TABLE ensayo_repartos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    cotizacion_clave uuid NOT NULL UNIQUE,
    cotizacion_huella text NOT NULL,
    solicitud_clave uuid,
    referencia text NOT NULL UNIQUE,
    pedido_ficticio text NOT NULL UNIQUE,
    branch_id text NOT NULL,
    product_id text NOT NULL,
    producto text NOT NULL,
    cantidad integer NOT NULL CHECK(cantidad>0),
    origen text NOT NULL CHECK(origen IN ('directo','marketplace')),
    zona text NOT NULL, franja text NOT NULL, dia date NOT NULL,
    subtotal integer NOT NULL CHECK(subtotal>=0),
    envio integer NOT NULL CHECK(envio>=0),
    operador integer NOT NULL CHECK(operador BETWEEN 0 AND envio),
    comision integer NOT NULL CHECK(comision BETWEEN 0 AND subtotal),
    vence timestamptz NOT NULL DEFAULT (now()+interval '10 minutes'),
    estado text NOT NULL DEFAULT 'cotizado' CHECK(estado IN ('cotizado','solicitado','aceptado','rechazado','retirado','entregado','incidencia')),
    motivo text,
    creado timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (product_id,branch_id) REFERENCES products(id,branch_id),
    FOREIGN KEY (zona,franja,dia) REFERENCES ensayo_cupos(zona,franja,dia)
);
CREATE INDEX ensayo_repartos_sede ON ensayo_repartos(branch_id,creado DESC);
CREATE TABLE ensayo_eventos (
    reparto_id uuid NOT NULL REFERENCES ensayo_repartos(id),
    clave uuid NOT NULL, accion text NOT NULL, huella text NOT NULL, actor text NOT NULL,
    detalle text, creado timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(reparto_id,clave)
);
CREATE TABLE ensayo_cierres (
    reparto_id uuid PRIMARY KEY REFERENCES ensayo_repartos(id),
    rendido integer NOT NULL CHECK(rendido>=0),
    actor text NOT NULL, creado timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ensayo_ajustes (
    reparto_id uuid PRIMARY KEY REFERENCES ensayo_cierres(reparto_id),
    importe integer NOT NULL CHECK(importe<>0), motivo text NOT NULL,
    actor text NOT NULL, creado timestamptz NOT NULL DEFAULT now()
);
