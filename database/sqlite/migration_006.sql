-- Training v6. Retain immutable v5 originals during the transition from one invoice per receipt.
ALTER TABLE invoice RENAME TO invoice_v5;
ALTER TABLE application RENAME TO application_v5;
CREATE TABLE invoice(
 source INTEGER PRIMARY KEY REFERENCES event, receipt INTEGER NOT NULL REFERENCES delivery_note,
 amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE INDEX invoice_by_receipt ON invoice(receipt);
CREATE TABLE application(
 source INTEGER PRIMARY KEY REFERENCES event, bill INTEGER NOT NULL REFERENCES invoice,
 amount INTEGER NOT NULL CHECK(amount>0), returned INTEGER NOT NULL CHECK(returned>=0)
) STRICT;
CREATE INDEX applied_to ON application(bill);
INSERT INTO invoice SELECT * FROM invoice_v5;
INSERT INTO application SELECT * FROM application_v5;
CREATE TRIGGER freeze_old_invoices BEFORE INSERT ON invoice_v5 BEGIN SELECT RAISE(ABORT,'retired'); END;
CREATE TRIGGER freeze_old_allocations BEFORE INSERT ON application_v5 BEGIN SELECT RAISE(ABORT,'retired'); END;

CREATE TABLE correction(
 source INTEGER PRIMARY KEY REFERENCES event, original INTEGER NOT NULL UNIQUE REFERENCES event
) STRICT;
CREATE TABLE credit_receipt(
 source INTEGER PRIMARY KEY REFERENCES event, bill INTEGER NOT NULL REFERENCES invoice,
 amount INTEGER NOT NULL CHECK(amount>0)
) STRICT;
CREATE VIEW unmatched AS
 SELECT n.source,n.purchase,n.accepted,p.supplier,p.cost,
 n.accepted-coalesce(sum(i.amount),0)/p.cost remaining
 FROM delivery_note n JOIN purchase p ON p.id=n.purchase LEFT JOIN invoice i ON i.receipt=n.source
 GROUP BY n.source;
CREATE TRIGGER match_limit BEFORE INSERT ON invoice WHEN NOT EXISTS(
 SELECT 1 FROM unmatched WHERE source=NEW.receipt AND NEW.amount%cost=0 AND NEW.amount/cost<=remaining)
 BEGIN SELECT RAISE(ABORT,'Invoice mismatch'); END;

DROP VIEW payable;
CREATE VIEW payable AS
 WITH movements AS (
 SELECT bill,sum(amount) applied,sum(returned) returned FROM application a
 WHERE NOT EXISTS(SELECT 1 FROM correction WHERE original=a.source) GROUP BY bill
 ), recoveries AS (SELECT bill,sum(amount) paid FROM credit_receipt GROUP BY bill)
 SELECT i.source bill,e.subject document,p.supplier,p.pool,p.cost,i.amount/p.cost accepted,i.amount,
 max(i.amount-coalesce(m.applied,0),0) due,coalesce(m.returned,0) returned,
 max(coalesce(m.applied,0)-i.amount,0)-coalesce(r.paid,0) credit
 FROM invoice i JOIN event e ON e.seq=i.source JOIN delivery_note n ON n.source=i.receipt
 JOIN purchase p ON p.id=n.purchase LEFT JOIN movements m ON m.bill=i.source
 LEFT JOIN recoveries r ON r.bill=i.source;

DROP VIEW collector;
CREATE VIEW collector AS
 SELECT o.ref,j.amount gross,j.amount-coalesce(sum(CASE WHEN x.source IS NULL THEN s.cash+s.fee END),0) due
 FROM orders o JOIN event e ON e.subject=o.ref AND e.action='collect'
 JOIN journal j ON j.source=e.seq AND j.debit='Collector'
 LEFT JOIN settlement s ON s.ref=o.ref LEFT JOIN correction x ON x.original=s.source
 WHERE NOT EXISTS(SELECT 1 FROM event WHERE subject=o.ref AND action='settle'
 AND NOT EXISTS(SELECT 1 FROM settlement WHERE ref=o.ref)) GROUP BY o.ref;

-- Keep order history append-only when a previously settled statement is reversed or replaced.
CREATE VIEW order_timeline AS
 SELECT seq,subject,action,created,actor FROM event WHERE action!='link'
 UNION ALL SELECT seq,json_extract(detail,'$.ref'),CASE action WHEN 'reopen' THEN 'reopen' ELSE 'settle' END,
 created,actor FROM event WHERE action IN ('reopen','resettle');

CREATE VIEW reversible AS
 SELECT e.seq,e.subject,e.action,e.created,a.amount,a.bill, NULL ref
 FROM event e JOIN application a ON e.seq=a.source JOIN payable p ON p.bill=a.bill
 WHERE a.returned=0 AND p.credit=0 AND NOT EXISTS(SELECT 1 FROM credit_receipt WHERE bill=a.bill)
 AND NOT EXISTS(SELECT 1 FROM correction WHERE original=e.seq)
 UNION ALL
 SELECT e.seq,e.subject,e.action,e.created,s.cash+s.fee,NULL,s.ref
 FROM event e JOIN settlement s ON e.seq=s.source
 WHERE NOT EXISTS(SELECT 1 FROM correction WHERE original=e.seq)
 AND NOT EXISTS(SELECT 1 FROM event WHERE subject=s.ref AND action='return');

CREATE TRIGGER immutable_pool BEFORE UPDATE OF opening ON pool BEGIN SELECT RAISE(ABORT,'Opening is immutable'); END;
CREATE TRIGGER valid_posting BEFORE INSERT ON journal WHEN NOT EXISTS(
 SELECT 1 FROM event WHERE seq=NEW.source AND date(created)=date('now'))
 OR NEW.debit NOT IN ('Cash','Bank','Inventory','Goods received','Payable','Supplier credit','Sales','Receivable','Collector','Collector fees','Expenses','Returns','Refund due','Opening equity')
 OR NEW.credit NOT IN ('Cash','Bank','Inventory','Goods received','Payable','Supplier credit','Sales','Receivable','Collector','Collector fees','Expenses','Returns','Refund due','Opening equity')
 OR ('Opening equity' IN (NEW.debit,NEW.credit) AND (SELECT action FROM event WHERE seq=NEW.source)<>'opening')
 BEGIN SELECT RAISE(ABORT,'Invalid test posting'); END;
PRAGMA user_version=6;
