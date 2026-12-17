ALTER TABLE delivery_rules ADD COLUMN starts_at time NOT NULL DEFAULT '00:00';
UPDATE delivery_rules SET starts_at = CASE slot WHEN 'Almuerzo' THEN time '11:00' ELSE time '18:00' END
WHERE carrier_id='aliado-demo' AND zone='Centro' AND slot IN ('Almuerzo','Noche')
AND cutoff > CASE slot WHEN 'Almuerzo' THEN time '11:00' ELSE time '18:00' END;
ALTER TABLE delivery_rules ADD CHECK (starts_at < cutoff);

ALTER TABLE delivery_trips ADD COLUMN slot_start time NOT NULL DEFAULT '00:00';
UPDATE delivery_trips t SET slot_start=r.starts_at FROM delivery_rules r
WHERE r.carrier_id=t.carrier_id AND r.zone=t.zone AND r.slot=t.slot;
UPDATE carts c SET delivery_quote=c.delivery_quote ||
  jsonb_build_object('inicio',to_char(r.starts_at,'HH24:MI'),'fin',to_char(r.cutoff,'HH24:MI'))
FROM delivery_rules r WHERE c.delivery_quote->>'carrierId'=r.carrier_id
AND c.delivery_quote->>'zona'=r.zone AND c.delivery_quote->>'franja'=r.slot;
