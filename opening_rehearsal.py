"""T-17 private opening rehearsal. No file path, web route, persistent connection or real import."""
from datetime import date
import hashlib
import json
import re

import commerce as c
from operations import ensure

# Signed control convention in this fixture only. Positive assets, negative liabilities and capital.
ACCOUNTS = {"Cash", "Bank", "Inventory", "Receivable", "Collector", "Payable", "Opening equity"}


class Opening:
    def __init__(self):
        self.db = c.connect(":memory:")
        c.initialize(self.db)
        self.db.execute("INSERT INTO staff VALUES ('owner-test','owner',1)")
        self.db.execute("""CREATE TABLE opening_control (
            id INTEGER PRIMARY KEY CHECK(id=1), cutoff TEXT UNIQUE, digest TEXT, reviewer TEXT, batch TEXT
        ) STRICT""")
        self.previews = {}

    def close(self):
        self.db.close()

    def preview(self, actor, cutoff, details, totals):
        c.owner(self.db, actor)
        try:
            cutoff = date.fromisoformat(cutoff).isoformat()
        except (ValueError,TypeError):
            raise c.Conflict("Invalid opening date.") from None
        ensure(isinstance(details,list) and 0<len(details)<=100, "Check opening lines.")
        actual = {account:0 for account in ACCOUNTS}
        ids = set()
        for line in details:
            ensure(isinstance(line,dict) and set(line)=={"ref","account","amount","units"}, "Check fields.")
            ref,account,amount,units = (line[k] for k in ("ref","account","amount","units"))
            ensure(isinstance(ref,str) and re.fullmatch("TEST-[A-Z0-9]{1,16}",ref) and ref not in ids,
                   "Only distinct synthetic sources are permitted.")
            ids.add(ref)
            ensure(isinstance(account,str) and account in ACCOUNTS and type(amount) is int and 0<amount<=10**8,
                   "Check amount and account.")
            ensure(type(units) is int and (0<units<=10**7 if account=="Inventory" else units==0),
                   "Only inventory can have a physical count.")
            actual[account] += -amount if account in {"Payable","Opening equity"} else amount
        ensure(totals==actual and all(type(v) is int for v in totals.values()) and sum(actual.values())==0,
               "Opening details must match all signed controls and balance.")
        payload = json.dumps([actor,cutoff,details,actual],sort_keys=True)
        digest = hashlib.sha256(payload.encode()).hexdigest()
        self.previews[digest] = (payload,c.now()+600)
        return digest

    def apply(self, actor, batch, digest, cutoff, details, totals):
        with c.transaction(self.db):
            c.owner(self.db,actor)
            payload,expiry = self.previews.get(digest,(None,0))
            ensure(expiry>c.now() and payload==json.dumps([actor,cutoff,details,totals],sort_keys=True),
                   "Review the current batch again.")
            ensure(not self.db.execute("SELECT 1 FROM opening_control").fetchone(), "Opening already recorded.")
            ensure(isinstance(batch,str) and re.fullmatch("TEST-[A-Z0-9]{1,16}",batch),"Use a synthetic reference.")
            self.db.execute("INSERT INTO opening_control VALUES(1,?,?,?,?)",(cutoff,digest,actor,batch))
            # Work exclusively from the immutable reviewed bytes.
            for line in json.loads(payload)[2]:
                account = line["account"]
                source = c.event(self.db,actor,"opening/"+line["ref"],"opening",
                                 dict(line,cutoff=cutoff,policy="opening-test-v1"))
                if account=="Inventory":
                    self.db.execute("INSERT INTO pool VALUES(?,?)",(line["ref"],line["units"]))
                if account!="Opening equity":
                    debit,credit = ("Opening equity",account) if account=="Payable" else (account,"Opening equity")
                    self.db.execute("INSERT INTO journal VALUES(?,?,?,?)",(source,debit,credit,line["amount"]))
            from operations import statement
            actual = {account:0 for account in ACCOUNTS}
            actual.update({r["account"]:r["net"] for r in statement(self.db,"9999-12-31")})
            ensure(actual==totals,"Opening ledger does not reconcile.")
            return actual
