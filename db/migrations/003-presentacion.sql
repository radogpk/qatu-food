ALTER TABLE merchants ADD COLUMN category text NOT NULL DEFAULT 'Restaurante',
                      ADD COLUMN cover_image text;
ALTER TABLE products ADD COLUMN image text;
-- Mantener la presentación del catálogo ficticio que ya existe en las instalaciones de la 001.
UPDATE merchants SET category='Pollería', cover_image='/imagenes/pollo.jpg' WHERE id='A' AND domain='polleria.test';
UPDATE merchants SET category='Pizzería', cover_image='/imagenes/pizza.jpg' WHERE id='B' AND domain='pizzeria.test';
UPDATE products p SET image=v.image FROM (VALUES
    ('A','A-P01','/imagenes/pollo.jpg'), ('A','A-P02','/imagenes/papas.jpg'),
    ('B','B-P01','/imagenes/pizza.jpg'), ('B','B-P02','/imagenes/pizza-especial.jpg')
) AS v(merchant_id, id, image), branches b, merchants m
WHERE p.id=v.id AND p.branch_id=b.id AND b.merchant_id=v.merchant_id AND m.id=b.merchant_id
  AND m.domain IN ('polleria.test','pizzeria.test');
