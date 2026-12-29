CREATE TABLE staff (id TEXT PRIMARY KEY, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1) STRICT;
CREATE TABLE guest (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE pool (id TEXT PRIMARY KEY, opening INTEGER NOT NULL CHECK(opening>=0)) STRICT;
CREATE TABLE offer (
 sku TEXT PRIMARY KEY, name TEXT NOT NULL, pack TEXT, pool TEXT REFERENCES pool,
 units INTEGER CHECK(units>0), price INTEGER CHECK(price BETWEEN 1 AND 100000000),
 published INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0,
 CHECK(published=0 OR (length(trim(name))>0 AND pack IS NOT NULL AND length(trim(pack))>0
 AND pool IS NOT NULL AND units IS NOT NULL AND price IS NOT NULL))
) STRICT;
CREATE TABLE cart (guest TEXT REFERENCES guest, sku TEXT REFERENCES offer, qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99), PRIMARY KEY(guest,sku)) STRICT;
CREATE TABLE delivery (area TEXT NOT NULL, fee INTEGER NOT NULL CHECK(fee>=0), terms TEXT NOT NULL, enabled INTEGER NOT NULL) STRICT;
CREATE TABLE intent (
 id TEXT PRIMARY KEY, guest TEXT NOT NULL REFERENCES guest, snapshot TEXT NOT NULL,
 expires INTEGER NOT NULL, attempt TEXT NOT NULL UNIQUE
) STRICT;
CREATE TABLE orders (
 ref TEXT PRIMARY KEY, intent TEXT NOT NULL UNIQUE REFERENCES intent, receipt TEXT NOT NULL,
 grant_expiry INTEGER NOT NULL, placed TEXT DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE allocation (
 ref TEXT REFERENCES orders, pool TEXT REFERENCES pool, units INTEGER NOT NULL CHECK(units>0),
 PRIMARY KEY(ref,pool)
) STRICT;
CREATE TABLE event (
 seq INTEGER PRIMARY KEY, actor TEXT NOT NULL, subject TEXT NOT NULL, action TEXT NOT NULL,
 detail TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(subject,action)
) STRICT;
CREATE TABLE journal (
 source INTEGER REFERENCES event, debit TEXT NOT NULL, credit TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0), PRIMARY KEY(source,debit,credit), CHECK(debit<>credit)
) STRICT;
CREATE TABLE enquiry (
 id TEXT PRIMARY KEY, guest TEXT NOT NULL REFERENCES guest, request_key TEXT NOT NULL UNIQUE,
 topic TEXT NOT NULL, created INTEGER NOT NULL
) STRICT;
CREATE TABLE lead (id TEXT PRIMARY KEY, enquiry TEXT NOT NULL UNIQUE REFERENCES enquiry) STRICT;
CREATE TABLE customer (id TEXT PRIMARY KEY, lead TEXT UNIQUE REFERENCES lead) STRICT;
CREATE TABLE history (ref TEXT PRIMARY KEY REFERENCES orders, customer TEXT NOT NULL REFERENCES customer) STRICT;
CREATE TABLE activity (
 id TEXT PRIMARY KEY, lead TEXT REFERENCES lead, customer TEXT REFERENCES customer,
 note TEXT NOT NULL, actor TEXT NOT NULL REFERENCES staff, created TEXT DEFAULT CURRENT_TIMESTAMP,
 CHECK(lead IS NOT NULL OR customer IS NOT NULL)
) STRICT;
CREATE VIEW balance AS SELECT p.id,p.opening,
 coalesce(sum(CASE WHEN d.seq IS NULL AND c.seq IS NULL THEN a.units ELSE 0 END),0) reserved,
 p.opening-coalesce(sum(CASE WHEN d.seq IS NOT NULL AND r.seq IS NULL THEN a.units ELSE 0 END),0) on_hand
 FROM pool p LEFT JOIN allocation a ON p.id=a.pool
 LEFT JOIN event d ON d.subject=a.ref AND d.action='dispatch'
 LEFT JOIN event c ON c.subject=a.ref AND c.action='cancel'
 LEFT JOIN event r ON r.subject=a.ref AND r.action='restock'
 GROUP BY p.id;
PRAGMA user_version=1;
