-- Applies only to local test stores at v1. Preserve historical rows.
ALTER TABLE offer ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1));
ALTER TABLE delivery ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
CREATE TABLE supplier(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL) STRICT;
CREATE TABLE purchase(
 id TEXT PRIMARY KEY, supplier TEXT NOT NULL REFERENCES supplier, pool TEXT NOT NULL REFERENCES pool,
 units INTEGER NOT NULL CHECK(units>0), cost INTEGER NOT NULL CHECK(cost>0)
) STRICT;
CREATE TABLE delivery_note(
 source INTEGER PRIMARY KEY REFERENCES event, purchase TEXT NOT NULL REFERENCES purchase,
 accepted INTEGER NOT NULL CHECK(accepted>=0), rejected INTEGER NOT NULL CHECK(rejected>=0),
 CHECK(accepted+rejected>0)
) STRICT;
CREATE TABLE invoice(
 source INTEGER PRIMARY KEY REFERENCES event, receipt INTEGER NOT NULL UNIQUE REFERENCES delivery_note,
 amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE TABLE application(
 source INTEGER PRIMARY KEY REFERENCES event, bill INTEGER NOT NULL REFERENCES invoice,
 amount INTEGER NOT NULL CHECK(amount>0), returned INTEGER NOT NULL CHECK(returned>=0)
) STRICT;
CREATE TABLE movement(
 source INTEGER PRIMARY KEY REFERENCES event, pool TEXT NOT NULL REFERENCES pool, delta INTEGER NOT NULL CHECK(delta<>0)
) STRICT;
CREATE TABLE settlement(
 source INTEGER PRIMARY KEY REFERENCES event, ref TEXT NOT NULL REFERENCES orders,
 cash INTEGER NOT NULL CHECK(cash>=0), fee INTEGER NOT NULL CHECK(fee>=0), CHECK(cash+fee>0)
) STRICT;
CREATE TABLE followup(
 source INTEGER PRIMARY KEY REFERENCES event, lead TEXT NOT NULL REFERENCES lead,
 stage TEXT NOT NULL CHECK(stage IN ('New','Qualified','Discussion','Won','Lost')),
 due TEXT, assignee TEXT NOT NULL REFERENCES staff, note TEXT NOT NULL
) STRICT;
CREATE TABLE period_close(source INTEGER PRIMARY KEY REFERENCES event, through TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE price_preview(
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES staff, body TEXT NOT NULL,
 digest TEXT NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE TRIGGER lock_period BEFORE INSERT ON journal
 WHEN (SELECT date(created) FROM event WHERE seq=NEW.source)<=(SELECT max(through) FROM period_close)
 BEGIN SELECT RAISE(ABORT,'Period closed'); END;
CREATE VIEW payable AS
 SELECT i.source bill, e.subject document, p.supplier, p.pool, p.cost, n.accepted,i.amount,
 i.amount-coalesce(sum(a.amount),0) due,coalesce(sum(a.returned),0) returned
 FROM invoice i JOIN event e ON e.seq=i.source JOIN delivery_note n ON n.source=i.receipt
 JOIN purchase p ON p.id=n.purchase LEFT JOIN application a ON a.bill=i.source GROUP BY i.source;
CREATE VIEW supply AS
 SELECT p.*,s.name,p.units-coalesce(sum(n.accepted),0) remaining,coalesce(sum(n.rejected),0) rejected
 FROM purchase p JOIN supplier s ON p.supplier=s.id LEFT JOIN delivery_note n ON n.purchase=p.id GROUP BY p.id;
CREATE VIEW collector AS
 SELECT o.ref,j.amount gross,j.amount-coalesce(sum(s.cash+s.fee),0) due
 FROM orders o JOIN event e ON e.subject=o.ref AND e.action='collect'
 JOIN journal j ON j.source=e.seq AND j.debit='Collector'
 LEFT JOIN settlement s ON s.ref=o.ref
 WHERE NOT EXISTS(SELECT 1 FROM event WHERE subject=o.ref AND action='settle'
 AND NOT EXISTS(SELECT 1 FROM settlement WHERE ref=o.ref)) GROUP BY o.ref;
DROP VIEW balance;
CREATE VIEW balance AS SELECT p.id,p.opening,
 coalesce(sum(CASE WHEN d.seq IS NULL AND c.seq IS NULL THEN a.units ELSE 0 END),0) reserved,
 p.opening+coalesce((SELECT sum(delta) FROM movement WHERE pool=p.id),0)
 -coalesce(sum(CASE WHEN d.seq IS NOT NULL AND r.seq IS NULL THEN a.units ELSE 0 END),0) on_hand,
 coalesce(sum(CASE WHEN d.seq IS NOT NULL AND delivered.seq IS NULL AND received.seq IS NULL THEN a.units ELSE 0 END),0) transit,
 coalesce(sum(CASE WHEN (received.seq IS NOT NULL OR ret.seq IS NOT NULL) AND r.seq IS NULL AND damaged.seq IS NULL THEN a.units ELSE 0 END),0) quarantine,
 coalesce(sum(CASE WHEN damaged.seq IS NOT NULL THEN a.units ELSE 0 END),0) damaged
 FROM pool p LEFT JOIN allocation a ON p.id=a.pool
 LEFT JOIN event d ON d.subject=a.ref AND d.action='dispatch'
 LEFT JOIN event c ON c.subject=a.ref AND c.action='cancel'
 LEFT JOIN event r ON r.subject=a.ref AND r.action='restock'
 LEFT JOIN event delivered ON delivered.subject=a.ref AND delivered.action='deliver'
 LEFT JOIN event received ON received.subject=a.ref AND received.action='receive'
 LEFT JOIN event ret ON ret.subject=a.ref AND ret.action='return'
 LEFT JOIN event damaged ON damaged.subject=a.ref AND damaged.action='damage'
 GROUP BY p.id;
PRAGMA user_version=2;

