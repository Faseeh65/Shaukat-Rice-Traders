-- Each pre-existing offer becomes the first pack of a separate product.
CREATE TABLE product_pack(
    sku TEXT PRIMARY KEY REFERENCES offer(sku),
    product TEXT NOT NULL REFERENCES offer(sku)
) STRICT;
INSERT INTO product_pack SELECT sku,sku FROM offer;
CREATE INDEX pack_product ON product_pack(product);
CREATE TRIGGER default_pack AFTER INSERT ON offer
BEGIN
    INSERT INTO product_pack VALUES(NEW.sku,NEW.sku);
END;
CREATE VIEW listed_pack AS
 SELECT o.sku,m.product,o.name,o.pack,o.price,(b.on_hand-b.reserved>=o.units) available
 FROM offer o JOIN product_pack m ON o.sku=m.sku JOIN balance b ON b.id=o.pool
 WHERE o.published=1 AND o.archived=0;
CREATE TABLE test_login(
    id INTEGER PRIMARY KEY CHECK(id=1), digest TEXT NOT NULL, expires INTEGER NOT NULL
) STRICT;
PRAGMA user_version=3;
