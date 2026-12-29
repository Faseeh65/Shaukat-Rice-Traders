"""Isolated single-currency checkout. All amounts are integer test units."""
import json
import secrets
import sqlite3
import time
from pathlib import Path
from contextlib import contextmanager, nullcontext


class Conflict(Exception):
    pass


SUPERSEDED = -1  # Expiry is otherwise a nonnegative Unix timestamp.


class ReviewConflict(Conflict):
    """An authorized, unplaced review can be corrected in the same guest session."""
    def __init__(self, message, previous):
        super().__init__(message)
        self.previous = previous


def connect(path):
    db = sqlite3.connect(path, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize(db):
    if db.execute("PRAGMA user_version").fetchone()[0]:
        raise Conflict("Expected a new test database.")
    with db:
        db.executescript("BEGIN;" + Path(__file__).with_name("schema.sql").read_text())
        for table in ("orders", "event", "allocation", "journal", "activity", "history"):
            for op in ("UPDATE", "DELETE"):
                db.execute(f"""CREATE TRIGGER protect_{table}_{op} BEFORE {op} ON {table}
                    BEGIN SELECT RAISE(ABORT,'immutable'); END""")
    migrate(db)


def migrate(db):
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version == 6:
        return
    if version == 5:
        with db:
            db.executescript("BEGIN IMMEDIATE;" + Path(__file__).with_name("migration_006.sql").read_text())
            for table in ("invoice","application","correction","credit_receipt"):
                for op in ("UPDATE","DELETE"):
                    db.execute(f"""CREATE TRIGGER protect6_{table}_{op} BEFORE {op} ON {table}
                        BEGIN SELECT RAISE(ABORT,'immutable'); END""")
        return
    if version == 4:
        with db:
            db.executescript('BEGIN IMMEDIATE;' + Path(__file__).with_name('migration_005.sql').read_text())
        return migrate(db)
    if version == 3:
        with db:
            db.executescript('BEGIN IMMEDIATE;' + Path(__file__).with_name('migration_004.sql').read_text())
        return migrate(db)
    if version == 2:
        with db:
            db.executescript('BEGIN IMMEDIATE;' + Path(__file__).with_name('migration_003.sql').read_text())
        return migrate(db)
    if version != 1:
        raise Conflict("Expected a version 1 fixture.")
    with db:
        db.executescript("BEGIN IMMEDIATE;" + Path(__file__).with_name("migration_002.sql").read_text())
        for table in ("supplier", "purchase", "delivery_note", "invoice", "application",
                      "movement", "settlement", "followup", "period_close","price_preview"):
            for operation in ("UPDATE", "DELETE"):
                db.execute(f"""CREATE TRIGGER protect_{table}_{operation} BEFORE {operation} ON {table}
                    BEGIN SELECT RAISE(ABORT,'immutable'); END""")

    migrate(db)


@contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    with db:
        yield


def token():
    return secrets.token_hex(16)


def now():
    return int(time.time())


def owner(db, actor):
    if not db.execute("SELECT 1 FROM staff WHERE id=? AND active=1 AND role='owner'", (actor,)).fetchone():
        raise PermissionError


def event(db, actor, subject, action, detail):
    return db.execute("INSERT INTO event(actor,subject,action,detail) VALUES(?,?,?,?)",
                      (actor, subject, action, json.dumps(detail))).lastrowid


def edit(db, actor, sku, revision, action, value, reason):
    with nullcontext() if db.in_transaction else transaction(db):
        owner(db, actor)
        row = db.execute("SELECT * FROM offer WHERE sku=? AND revision=?", (sku, revision)).fetchone()
        if not row or row["archived"] or not reason.strip() or len(reason)>120:
            raise Conflict("Check the current revision and enter a reason.")
        if action == "price" and type(value) is int and 0 < value <= 100000000:
            field = "price"
        elif action == "publish" and type(value) is int and value in (0, 1):
            if value and not all(row[k] for k in ("pack","pool","units","price")):
                raise Conflict("Add a pack, stock mapping and owner price before publishing.")
            field = "published"
        else:
            raise Conflict("Invalid offer change.")
        db.execute(f"UPDATE offer SET {field}=?,revision=revision+1 WHERE sku=?", (value, sku))
        event(db, actor, f"offer/{sku}/{revision}", action,
              dict(old=row[field], new=value, reason=reason, authority="owner"))


PUBLIC = """SELECT sku,name,pack,price, (on_hand-reserved>=units) available
            FROM offer JOIN balance ON pool=balance.id WHERE published=1 AND archived=0"""


def guest_revision(db, guest):
    row = db.execute("SELECT revision FROM guest WHERE id=? AND expires>?", (guest, now())).fetchone()
    if not row:
        raise PermissionError
    return row[0]


def change_cart(db, guest, sku, qty, add=False, expected=None):
    with transaction(db):
        current = guest_revision(db, guest)
        if expected is not None and expected != current:
            raise Conflict("Your cart changed in another tab. Review it again.")
        if type(qty) is not int or not (int(add) <= qty <= 99):
            raise Conflict("Check the quantity.")
        if add:
            qty += db.execute("SELECT coalesce(sum(qty),0) FROM cart WHERE guest=? AND sku=?",
                              (guest, sku)).fetchone()[0]
        if qty:
            if qty>99 or not db.execute(PUBLIC+" AND sku=? AND on_hand-reserved>=units*?", (sku,qty)).fetchone():
                raise Conflict("This quantity is unavailable.")
            db.execute("INSERT INTO cart VALUES(?,?,?) ON CONFLICT DO UPDATE SET qty=excluded.qty",
                       (guest,sku,qty))
        else:
            db.execute("DELETE FROM cart WHERE guest=? AND sku=?", (guest,sku))
        db.execute("UPDATE guest SET revision=revision+1 WHERE id=?", (guest,))


def snapshot(db, guest, area, destination=None):
    rev = guest_revision(db, guest)
    rules = db.execute("SELECT fee,terms,revision FROM delivery WHERE area=? AND enabled=1", (area,)).fetchall()
    if len(rules)!=1 or not rules[0]["terms"].strip() or rules[0]["revision"]<1:
        raise Conflict("Delivery is unavailable for this area.")
    lines = [dict(row) for row in db.execute("""
        SELECT c.sku,o.name,o.pack,c.qty,o.price,o.revision,o.pool,o.units,(o.published=1 AND o.archived=0) published
        FROM cart c JOIN offer o USING(sku) WHERE guest=? ORDER BY c.sku""", (guest,))]
    if not lines or any(not line.pop("published") for line in lines):
        raise Conflict("Review your cart. An item is missing or unavailable.")
    demand = {}
    for line in lines:
        pool = line["pool"]
        demand[pool] = demand.get(pool,0) + line["units"]*line["qty"]
    for pool, units in demand.items():
        if units > db.execute("SELECT on_hand-reserved FROM balance WHERE id=?", (pool,)).fetchone()[0]:
            raise Conflict("Insufficient stock. Reduce your quantity.")
    fee, terms, rule = rules[0]
    return dict(lines=lines, destination=destination, demand=demand, revision=rev, area=area, fee=fee, terms=terms, rule=rule,
                total=fee+sum(x["price"]*x["qty"] for x in lines), currency="PKR" if db.execute("SELECT 1 FROM sample_install").fetchone() else "TEST", method="COD")


def review(db, guest, area, destination=None, expected=None):
    with transaction(db):
        if expected is not None and guest_revision(db,guest)!=expected:
            raise Conflict("Your cart changed in another tab. Check the quantities before reviewing.")
        data = snapshot(db,guest,area,destination)
        intent, attempt = token(), token()
        # A newer review replaces unplaced quotes only. Rollback restores the previous one.
        db.execute("""UPDATE intent SET expires=? WHERE guest=? AND expires>?
                      AND NOT EXISTS (SELECT 1 FROM orders WHERE orders.intent=intent.id)""",
                   (SUPERSEDED,guest,SUPERSEDED))
        db.execute("INSERT INTO intent VALUES(?,?,?,?,?)",
                   (intent,guest,json.dumps(data),now()+600,attempt))
        return intent, attempt, data


def place(db, guest, intent, attempt):
    with transaction(db):
        guest_revision(db, guest)
        quote = db.execute("SELECT * FROM intent WHERE id=? AND guest=? AND attempt=?",
                           (intent,guest,attempt)).fetchone()
        if not quote:
            raise PermissionError
        prior = db.execute("SELECT ref,grant_expiry FROM orders WHERE intent=?", (intent,)).fetchone()
        if prior:
            if prior["grant_expiry"]<=now():
                raise PermissionError
            return prior["ref"]
        data = json.loads(quote["snapshot"])
        if quote["expires"]==SUPERSEDED:
            raise Conflict("This review was replaced. Use the latest review or return to your cart.")
        if quote["expires"]<=now():
            raise ReviewConflict("This review has expired. Check the current prices and delivery fee.",data)
        try:
            current = snapshot(db,guest,data["area"],data.get("destination"))
        except Conflict as error:
            raise ReviewConflict(str(error),data) from error
        if current!=data:
            changes=[]
            if current["lines"]!=data["lines"] or current["revision"]!=data["revision"]:
                changes.append("Check your updated items and prices.")
            if current["fee"]!=data["fee"]:
                changes.append(f'Delivery changed from {data["fee"]} to {current["fee"]} {current["currency"]}.')
            if current["terms"]!=data["terms"]:
                changes.append("Delivery terms have changed.")
            raise ReviewConflict(" ".join(changes) or "Order details changed. Review them again.",data)
        ref = token()
        db.execute("INSERT INTO orders(ref,intent,receipt,grant_expiry) VALUES(?,?,?,?)",
                   (ref,intent,quote["snapshot"],now()+3600))
        for pool, units in data["demand"].items():
            db.execute("INSERT INTO allocation VALUES(?,?,?)",(ref,pool,units))
        event(db,"guest",ref,"place",{"policy":"test-v1","posting":"none"})
        db.execute("DELETE FROM cart WHERE guest=?", (guest,))
        db.execute("UPDATE guest SET revision=revision+1 WHERE id=?", (guest,))
        return ref


# Whole-order, single collector simulation. No external integrations.
NEXT = {"place":["dispatch","cancel"], "dispatch":["deliver","fail"],
        "fail":["receive"], "receive":["restock","damage"],
        "deliver":["collect","direct"], "direct":["return"], "collect":["settle","return"],
        "reopen":["return"], "settle":["return"],
        "return":["inspect"], "inspect":["refund"], "refund":["restock","damage"]}
POST = {"deliver":("Receivable","Sales"), "collect":("Collector","Receivable"),
        "settle":("Cash","Collector"), "inspect":("Returns","Refund due"),
        "refund":("Refund due","Cash"), "direct":("Cash","Receivable")}


def progress(db, actor, ref, action, evidence):
    with transaction(db):
        owner(db,actor)
        order = db.execute("SELECT receipt FROM orders WHERE ref=?", (ref,)).fetchone()
        last = db.execute("SELECT action FROM order_timeline WHERE subject=? ORDER BY seq DESC LIMIT 1",(ref,)).fetchone()
        if not order or action not in NEXT.get(last[0],[]) or not 1<=len(evidence.strip())<=120:
            raise Conflict("Check the order status and evidence.")
        if action == "settle":
            due = db.execute("SELECT due FROM collector WHERE ref=?", (ref,)).fetchone()
            if not due or due[0] != json.loads(order[0])["total"]:
                raise Conflict("Record the remaining balance in Accounts.")
            settle(db,actor,ref,due[0],0,ref,evidence)
            return
        seq = event(db,actor,ref,action,dict(evidence=evidence,policy="test-v1"))
        if action in POST:
            db.execute("INSERT INTO journal VALUES(?,?,?,?)",
                       (seq,*POST[action],json.loads(order[0])["total"]))


def settle(db,actor,ref,cash,fee,statement,evidence):
    """Caller owns the write transaction. One test collector per order."""
    if not db.in_transaction:
        raise Conflict("Settlement requires a transaction.")
    owner(db,actor)
    due = db.execute("SELECT due FROM collector WHERE ref=?", (ref,)).fetchone()
    if (not due or any(type(x) is not int or x<0 for x in (cash,fee))
            or not 0<cash+fee<=due[0] or not 1<=len(evidence.strip())<=120
            or not 1<=len(statement.strip())<=64):
        raise Conflict("Check the outstanding balance and settlement evidence.")
    key = "statement/" + statement.strip().casefold()
    if db.execute("SELECT 1 FROM event WHERE subject=?", (key,)).fetchone():
        raise Conflict("Statement already recorded.")
    seq = event(db,actor,key,"payment",dict(ref=ref,evidence=evidence,policy="test-v2"))
    db.execute("INSERT INTO settlement VALUES(?,?,?,?)",(seq,ref,cash,fee))
    for account,amount in (("Cash",cash),("Collector fees",fee)):
        if amount:
            db.execute("INSERT INTO journal VALUES(?,?,?,?)",(seq,account,"Collector",amount))
    if cash+fee == due[0] and not db.execute("SELECT 1 FROM event WHERE subject=? AND action='return'",(ref,)).fetchone():
        if db.execute("SELECT 1 FROM event WHERE subject=? AND action='settle'",(ref,)).fetchone():
            event(db,actor,"resettle/"+str(seq),"resettle",dict(source=seq,ref=ref))
        else:
            event(db,actor,ref,"settle",dict(source=seq))
    return seq

