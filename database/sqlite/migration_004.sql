CREATE TABLE presentation (
 product TEXT PRIMARY KEY REFERENCES offer,
 description TEXT NOT NULL, dish TEXT NOT NULL, tip TEXT NOT NULL, asset TEXT,
 photo BLOB, revision INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL DEFAULT 99
) STRICT;
CREATE TABLE storefront(
 id INTEGER PRIMARY KEY CHECK(id=1), headline TEXT NOT NULL, accent TEXT NOT NULL, intro TEXT NOT NULL,
 about TEXT NOT NULL, policies TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT INTO storefront VALUES(1,'Basmati,','at its finest.','Discover fragrant rice for everyday meals, family feasts and professional kitchens.',
'Shaukat Rice Traders brings households, restaurants and wholesale buyers together in one rice collection. Every pack carries the same price for every buyer.',
'This is a local demonstration. No payment is collected and no order will be dispatched.',0);
CREATE TABLE pool_alert(pool TEXT PRIMARY KEY REFERENCES pool, threshold INTEGER NOT NULL CHECK(threshold>=0)) STRICT;
CREATE TABLE inquiry_detail(enquiry TEXT PRIMARY KEY REFERENCES enquiry, sender TEXT NOT NULL, message TEXT NOT NULL, purpose TEXT NOT NULL) STRICT;
CREATE TABLE sample_install(id INTEGER PRIMARY KEY CHECK(id=1), installed TEXT DEFAULT CURRENT_TIMESTAMP) STRICT;
CREATE VIEW collection AS SELECT l.*,p.description,p.dish,p.tip,p.asset,p.position FROM listed_pack l LEFT JOIN presentation p USING(product);
CREATE INDEX timeline ON event(subject,seq);
PRAGMA user_version=4;
