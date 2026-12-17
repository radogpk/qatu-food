-- 017 · Posición del repartidor durante el viaje, con retención limitada.
-- El aliado comparte su ubicación desde el navegador solo mientras el viaje está aceptado o en camino.
-- El comprador ve el último punto solo mientras el pedido está en camino. Los puntos se borran
-- con `pnpm run posiciones:depurar` 24 horas después de cerrar el viaje (y nunca se guardan más de 48 horas).
CREATE TABLE delivery_positions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES delivery_trips(order_id) ON DELETE CASCADE,
  carrier_id text NOT NULL REFERENCES delivery_carriers,
  lat numeric(9,6) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng numeric(9,6) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m integer CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 5000),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_positions_viaje ON delivery_positions(order_id, recorded_at DESC);
CREATE INDEX delivery_positions_fecha ON delivery_positions(recorded_at);
