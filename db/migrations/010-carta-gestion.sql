ALTER TABLE products
    ADD COLUMN archived boolean NOT NULL DEFAULT false,
    ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    ADD COLUMN creation_attempt uuid,
    ADD COLUMN creation_data jsonb,
    ADD CHECK ((creation_attempt IS NULL) = (creation_data IS NULL)),
    ADD UNIQUE (branch_id, creation_attempt);

CREATE TABLE branch_menu_images (
    branch_id text NOT NULL REFERENCES branches(id),
    path text NOT NULL CHECK (path ~* '^/imagenes/([a-z0-9_-]+/)*[a-z0-9_-]+\.(jpe?g|png|webp|avif)$'),
    PRIMARY KEY (branch_id, path)
);

-- Conservar la biblioteca original aunque se reemplacen las fotos de los platos.
INSERT INTO branch_menu_images(branch_id,path)
SELECT branch_id,path FROM (
    SELECT branch_id,image AS path FROM products
    UNION
    SELECT b.id,m.cover_image FROM branches b JOIN merchants m ON m.id=b.merchant_id
) AS originales WHERE path ~* '^/imagenes/([a-z0-9_-]+/)*[a-z0-9_-]+\.(jpe?g|png|webp|avif)$';
