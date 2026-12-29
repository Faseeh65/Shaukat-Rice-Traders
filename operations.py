"""Owner operations for the isolated TEST ledger. No external effects."""
import re
from contextlib import nullcontext
from datetime import date
import commerce as c
import crm

COMMANDS = {
    "draft": "name",
    "variant": "sku revision pack pool units",
    "configure": "sku revision name pack pool units",
    "archive": "sku revision reason",
    "supplier": "document name",
    "purchase": "document supplier pool units cost",
    "receive": "document purchase accepted rejected",
    "invoice": "document receipt supplier amount",
    "pay": "document bill amount",
    "return": "document bill units",
    "recover": "document bill amount reason",
    "unwind": "source amount reason",
    "adjust": "document pool expected direction units reason",
    "counter": "document sku revision units",
    "reverse": "source amount reason",
    "transfer": "document account amount reason",
    "consent": "lead revision choice reason",
    "expense": "document amount account reason",
    "settlement": "document ref cash fee reason",
    "follow": "lead revision stage due reason",
    "assign": "lead revision assignee reason",
    "coverage": "area revision fee terms enabled",
    "close": "through reason",
}
NUMBERS = set("source revision units cost accepted rejected amount receipt bill expected cash fee enabled".split())


def ensure(ok, message):
    if not ok:
        raise c.Conflict(message)


def parse(command, data):
    ensure(command in COMMANDS and set(data)==set(COMMANDS[command].split()), "Check the submitted fields.")
    values = {}
    for key,raw in data.items():
        ensure(isinstance(raw,str) and len(raw)<=120, "Use at most 120 characters per field.")
        value=raw.strip()
        ensure(value or key=="due", f"Provide {key}.")
        if key in NUMBERS:
            ensure(re.fullmatch(r"[0-9]{1,7}",value), f"Check {key}.")
            value=int(value)
            if key in ("amount","units","cost"):
                ensure(value>0, f"Enter a positive {key}.")
        elif key=="document":
            ensure(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,39}",value),"Use a short document reference.")
            value=value.upper()
        elif key in ("through","due") and value:
            try:
                value=date.fromisoformat(value).isoformat()
            except ValueError:
                raise c.Conflict("Check the date.") from None
        values[key]=value
    return values


def execute(db,actor,command,fields):
    with nullcontext() if db.in_transaction else c.transaction(db):
        c.owner(db,actor)
        v=parse(command,fields)
        def row(query,*args):
            result=db.execute(query,args).fetchone()
            ensure(result is not None, "Record unavailable or changed. Refresh and review.")
            return result

        def post(debit,credit,amount):
            db.execute("INSERT INTO journal VALUES(?,?,?,?)",(seq,debit,credit,amount))

        def move(pool,delta):
            available=row("SELECT on_hand-reserved FROM balance WHERE id=?",pool)[0]
            ensure(available+delta>=0,"This would consume reserved or unavailable units.")
            db.execute("INSERT INTO movement VALUES(?,?,?)",(seq,pool,delta))

        doc=v.get("document")
        if command=="settlement":
            return c.settle(db,actor,v["ref"],v["cash"],v["fee"],doc,v["reason"])
        if command in ("reverse","unwind"):
            doc=str(v["source"])
        subject=command+"/"+(doc or c.token())
        ensure(not db.execute("SELECT 1 FROM event WHERE subject=?",(subject,)).fetchone(),
               "Document already recorded. Check history before retrying.")
        seq=c.event(db,actor,subject,command,dict(v,policy="test-v2"))
        if command=="draft":
            sku=c.token()[:12]
            db.execute("INSERT INTO offer(sku,name) VALUES(?,?)",(sku,v["name"]))
            c.event(db,actor,"offer/"+sku,"created",dict(source=seq))
            return sku
        if command in ("configure","archive","counter","variant"):
            item=row("SELECT * FROM offer WHERE sku=? AND revision=? AND archived=0",v["sku"],v["revision"])
            group=row("SELECT product FROM product_pack WHERE sku=?",v["sku"])[0]
            if command in ("configure","variant"):
                row("SELECT id FROM pool WHERE id=?",v["pool"])
                siblings=db.execute("""SELECT name,pack FROM product_pack m JOIN offer o ON m.sku=o.sku
                    WHERE product=? AND archived=0 AND (?='variant' OR m.sku<>?)""",(group,command,v["sku"])).fetchall()
                ensure(all((r["pack"] or "").casefold()!=v["pack"].casefold() for r in siblings),
                       "A pack with this label already exists for this product.")
                ensure(all(r["name"]==v.get("name",item["name"]) for r in siblings),
                       "All packs of a product must have the same product name.")
            if command=="variant":
                ensure(item["pack"], "Configure the original pack first.")
                sku=c.token()[:12]
                db.execute("INSERT INTO offer(sku,name,pack,pool,units) VALUES(?,?,?,?,?)",
                           (sku,item["name"],v["pack"],v["pool"],v["units"]))
                db.execute("UPDATE product_pack SET product=? WHERE sku=?",(group,sku))
                c.event(db,actor,"offer/"+sku,"created",dict(source=seq,product=group))
                return sku
            if command=="configure":
                ensure(not item["published"],"Withdraw this offer before changing the stock mapping.")
                db.execute("UPDATE offer SET name=?,pack=?,pool=?,units=?,revision=revision+1 WHERE sku=?",
                           (v["name"],v["pack"],v["pool"],v["units"],v["sku"]))
            elif command=="archive":
                db.execute("UPDATE offer SET archived=1,published=0,revision=revision+1 WHERE sku=?",(v["sku"],))
            else:
                ensure(item["published"] and v["units"]<=99,"Select a published option and a quantity from 1 to 99.")
                move(item["pool"],-item["units"]*v["units"])
                post("Cash","Sales",item["price"]*v["units"])
        elif command=="supplier":
            ensure(not db.execute("SELECT 1 FROM supplier WHERE name=? COLLATE NOCASE",(v["name"],)).fetchone(),
                   "Supplier already exists.")
            db.execute("INSERT INTO supplier VALUES(?,?)",(doc,v["name"]))
        elif command=="purchase":
            row("SELECT id FROM supplier WHERE id=?",v["supplier"])
            row("SELECT id FROM pool WHERE id=?",v["pool"])
            db.execute("INSERT INTO purchase VALUES(?,?,?,?,?)",(doc,v["supplier"],v["pool"],v["units"],v["cost"]))
        elif command=="receive":
            po=row("SELECT * FROM supply WHERE id=?",v["purchase"])
            accepted,rejected=v["accepted"],v["rejected"]
            ensure(0<accepted+rejected<=po["remaining"],"Check quantities against unreceived supply.")
            db.execute("INSERT INTO delivery_note VALUES(?,?,?,?)",(seq,po["id"],accepted,rejected))
            if accepted:
                move(po["pool"],accepted)
                post("Inventory","Goods received",accepted*po["cost"])
        elif command=="invoice":
            receipt=row("SELECT * FROM unmatched WHERE source=?",v["receipt"])
            units,variance=divmod(v["amount"],receipt["cost"])
            ensure(receipt["supplier"]==v["supplier"] and not variance and 0<units<=receipt["remaining"],
                   "Check supplier, unbilled quantity and original unit cost.")
            db.execute("INSERT INTO invoice VALUES(?,?,?)",(seq,v["receipt"],v["amount"]))
            post("Goods received","Payable",v["amount"])
        elif command in ("pay","return"):
            bill=row("SELECT * FROM payable WHERE bill=?",v["bill"])
            units=v.get("units",0)
            amount=v.get("amount",units*bill["cost"])
            ensure((units or amount<=bill["due"]) and units+bill["returned"]<=bill["accepted"],
                   "Exceeds the unpaid invoice or eligible receipt.")
            if units:
                move(bill["pool"],-units)
            db.execute("INSERT INTO application VALUES(?,?,?,?)",(seq,bill["bill"],amount,units))
            relief=min(amount,bill["due"])
            if relief:
                post("Payable","Inventory" if units else "Cash",relief)
            if amount>relief:
                post("Supplier credit","Inventory",amount-relief)
        elif command=="recover":
            bill=row("SELECT credit FROM payable WHERE bill=?",v["bill"])
            ensure(v["amount"]<=bill["credit"],"Receipt exceeds outstanding supplier credit.")
            db.execute("INSERT INTO credit_receipt VALUES(?,?,?)",(seq,v["bill"],v["amount"]))
            post("Cash","Supplier credit",v["amount"])
        elif command=="unwind":
            source=row("SELECT * FROM reversible WHERE seq=?",v["source"])
            ensure(source["amount"]==v["amount"],"Confirm the full original payment including any fee.")
            entries=db.execute("SELECT * FROM journal WHERE source=?",(source["seq"],)).fetchall()
            ensure(sum(x["amount"] for x in entries)==v["amount"],"Check the original journal.")
            settled=source["ref"] and row("SELECT due FROM collector WHERE ref=?",source["ref"])[0]==0
            db.execute("INSERT INTO correction VALUES(?,?)",(seq,source["seq"]))
            for entry in entries:
                post(entry["credit"],entry["debit"],entry["amount"])
            if settled:
                c.event(db,actor,"reopen/"+str(seq),"reopen",dict(source=seq,ref=source["ref"]))
        elif command=="adjust":
            stock=row("SELECT on_hand FROM balance WHERE id=?",v["pool"])
            ensure(stock[0]==v["expected"] and v["direction"] in ("gain","loss"),"Recheck the current count.")
            move(v["pool"],v["units"] if v["direction"]=="gain" else -v["units"])
        elif command=="reverse":
            original=row("""SELECT debit,credit,amount FROM journal JOIN event ON source=seq
                WHERE seq=? AND action='expense' AND debit='Expenses' AND credit IN ('Bank','Cash')""",v["source"])
            ensure(original["amount"]==v["amount"],"Review the original voucher amount.")
            post(original["credit"],original["debit"],original["amount"])
        elif command=="transfer":
            ensure(v["account"] in ("Bank","Cash"),"Select the source account.")
            balance=row("""SELECT coalesce(sum(CASE WHEN debit=? THEN amount ELSE -amount END),0)
                FROM journal WHERE debit=? OR credit=?""",v["account"],v["account"],v["account"])[0]
            ensure(balance>=v["amount"],"Insufficient recorded funds.")
            post("Bank" if v["account"]=="Cash" else "Cash",v["account"],v["amount"])
        elif command=="consent":
            ensure(v["choice"] in ("Granted","Withdrawn"),"Choose a valid decision.")
            row("SELECT id FROM lead WHERE id=?",v["lead"])
            last=row("SELECT coalesce(max(seq),0) FROM event WHERE action='consent' AND json_extract(detail,'$.lead')=? AND seq<?",v["lead"],seq)[0]
            ensure(last==v["revision"],"Consent changed. Refresh the lead before continuing.")
            crm.note(db,actor,v["lead"],None,"WhatsApp consent: "+v["choice"])
        elif command=="expense":
            ensure(v["account"] in ("Cash","Bank"),"Choose a payment account.")
            post("Expenses",v["account"],v["amount"])
        elif command in ("follow","assign"):
            lead=v["lead"]
            last=db.execute("SELECT * FROM followup WHERE lead=? ORDER BY source DESC LIMIT 1",(lead,)).fetchone()
            ensure((last["source"] if last else 0)==v["revision"],"A newer activity is available. Refresh before editing.")
            assignee=last["assignee"] if last else actor
            if command=="assign":
                ensure(last and last["due"] and v["assignee"]!=assignee,"Choose a new assignee for an open follow-up.")
                assignee=v["assignee"]
                v.update(stage=last["stage"],due=last["due"])
            if assignee!=actor:
                row("SELECT id FROM staff WHERE id=? AND active=1 AND role='CRM'",assignee)
            ensure(v["stage"] in ("New","Qualified","Discussion","Won","Lost"),"Select a valid stage.")
            ensure(bool(v["due"]) == (v["stage"] not in ("Won","Lost")), "Open leads require a date. Clear it for closed leads.")
            crm.note(db,actor,lead,None,v["reason"])
            db.execute("INSERT INTO followup VALUES(?,?,?,?,?,?)",(seq,lead,v["stage"],v["due"] or None,assignee,v["reason"]))
        elif command=="coverage":
            ensure(v["enabled"] in (0,1),"Select a delivery status.")
            old=db.execute("SELECT * FROM delivery WHERE area=?",(v["area"],)).fetchall()
            ensure(len(old)<=1 and (old[0]["revision"] if old else 0)==v["revision"],"Check the latest delivery rule.")
            if old:
                db.execute("UPDATE delivery SET fee=?,terms=?,enabled=?,revision=revision+1 WHERE area=?",
                           (v["fee"],v["terms"],v["enabled"],v["area"]))
            else:
                db.execute("INSERT INTO delivery(area,fee,terms,enabled,revision) VALUES(?,?,?,?,1)",
                           (v["area"],v["fee"],v["terms"],v["enabled"]))
        elif command=="close":
            today=row("SELECT date('now')")[0]
            prior=row("SELECT coalesce(max(through),'') FROM period_close")[0]
            ensure(prior<v["through"]<=today,"Check the last close and current UTC date.")
            ensure(not db.execute("SELECT 1 FROM collector WHERE due>0").fetchone(),"Resolve collector balances first.")
            db.execute("INSERT INTO period_close VALUES(?,?)",(seq,v["through"]))
        return seq


def open_items(db,through):
    """Use signed postings through the same UTC cutoff as the trial, including later corrections."""
    return db.execute("""WITH sources AS (
        SELECT source,source bill FROM invoice UNION ALL
        SELECT source,bill FROM application UNION ALL SELECT source,bill FROM credit_receipt
    ), mapped AS (
        SELECT e.seq,coalesce(p.supplier,o.ref,s.ref) party,coalesce(p.document,o.ref,s.ref) document
        FROM event e LEFT JOIN correction r ON r.source=e.seq
        LEFT JOIN sources a ON a.source=coalesce(r.original,e.seq)
        LEFT JOIN payable p ON p.bill=a.bill
        LEFT JOIN orders o ON o.ref=e.subject
        LEFT JOIN settlement s ON s.source=coalesce(r.original,e.seq)
        WHERE date(e.created)<=?
    ) SELECT party,document,
        sum(((credit='Payable')-(debit='Payable'))*amount) payable,
        sum(((debit='Supplier credit')-(credit='Supplier credit'))*amount) credit,
        sum(((debit='Receivable')-(credit='Receivable'))*amount) receivable,
        sum(((debit='Collector')-(credit='Collector'))*amount) collector
        FROM mapped JOIN journal j ON j.source=seq WHERE party IS NOT NULL
        GROUP BY party,document ORDER BY party,document""",(through,)).fetchall()


def statement(db,through):
    return db.execute("""WITH legs AS (
        SELECT j.debit account,j.amount debit,0 credit FROM journal j JOIN event e ON e.seq=j.source WHERE date(e.created)<=?
        UNION ALL
        SELECT j.credit,0,j.amount FROM journal j JOIN event e ON e.seq=j.source WHERE date(e.created)<=?)
        SELECT account,sum(debit) debit,sum(credit) credit,sum(debit-credit) net
        FROM legs GROUP BY account ORDER BY account""",(through,through)).fetchall()

