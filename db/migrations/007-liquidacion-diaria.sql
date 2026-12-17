CREATE TABLE liquidacion_rendiciones (
    referencia text PRIMARY KEY REFERENCES orders(reference),
    rendido_centimos bigint NOT NULL CHECK (rendido_centimos >= 0),
    rendido_por text NOT NULL REFERENCES staff(login),
    rendido_en timestamptz NOT NULL DEFAULT now(),
    ajuste_centimos bigint,
    motivo text,
    ajustado_por text REFERENCES staff(login),
    ajustado_en timestamptz,
    CHECK (
        (ajuste_centimos IS NULL AND motivo IS NULL AND ajustado_por IS NULL AND ajustado_en IS NULL)
        OR (ajuste_centimos IS NOT NULL AND ajuste_centimos <> 0 AND motivo IS NOT NULL
            AND length(trim(motivo)) BETWEEN 1 AND 300 AND ajustado_por IS NOT NULL AND ajustado_en IS NOT NULL)
    )
);

CREATE TABLE liquidacion_cortes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede text NOT NULL REFERENCES branches(id),
    dia date NOT NULL,
    numero integer NOT NULL CHECK (numero > 0),
    firma text NOT NULL,
    cerrado_por text NOT NULL REFERENCES staff(login),
    cerrado_en timestamptz NOT NULL DEFAULT now(),
    UNIQUE (sede, dia, numero),
    UNIQUE (sede, dia, firma)
);

CREATE TABLE liquidacion_lineas (
    referencia text PRIMARY KEY REFERENCES liquidacion_rendiciones(referencia),
    corte uuid NOT NULL REFERENCES liquidacion_cortes(id),
    detalle jsonb NOT NULL CHECK (jsonb_typeof(detalle) = 'object' AND detalle ? 'referencia' AND detalle->>'referencia' = referencia)
);
CREATE INDEX liquidacion_lineas_por_corte ON liquidacion_lineas(corte);
