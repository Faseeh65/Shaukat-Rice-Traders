"""Bounded price-only CSV preview and atomic application to a fixture."""
from hashlib import sha256
import csv
import io
import json
import re

import commerce as c
from operations import ensure


def preview(db, actor, text, reason):
    with c.transaction(db):
        c.owner(db,actor)
        ensure(len(text.encode())<=4096 and 1<=len(reason.strip())<=100,"Check CSV size and reason.")
        try:
            rows=list(csv.reader(io.StringIO(text),strict=True))
        except csv.Error:
            raise c.Conflict("Invalid CSV.") from None
        ensure(2<=len(rows)<=51 and rows[0]==["sku","price"],"Use sku,price and 1–50 data rows.")
        seen=set()
        changes=[]
        for i,row in enumerate(rows[1:],2):
            ensure(len(row)==2 and re.fullmatch("[1-9][0-9]{0,8}",row[1])
                   and int(row[1])<=100000000 and row[0] not in seen, f"Invalid or duplicate row {i}.")
            sku,price=row
            seen.add(sku)
            item=db.execute("SELECT * FROM offer WHERE sku=? AND archived=0",(sku,)).fetchone()
            ensure(item is not None, f"Unknown offer on row {i}.")
            changes.append(dict(sku=sku,name=item["name"],old=item["price"],price=int(price),revision=item["revision"]))
        batch=c.token()
        body=json.dumps(dict(target="test-prices-v1",actor=actor,source=sha256(text.encode()).hexdigest(),
                             changes=changes,reason=reason))
        digest=sha256(body.encode()).hexdigest()
        db.execute("INSERT INTO price_preview VALUES(?,?,?,?,?)",(batch,actor,body,digest,c.now()+600))
        c.event(db,actor,"batch/"+batch,"preview",dict(digest=digest,count=len(changes)))
        return dict(batch=batch,digest=digest,changes=changes,reason=reason)


def apply(db,actor,batch,digest):
    with c.transaction(db):
        c.owner(db,actor)
        preview=db.execute("SELECT * FROM price_preview WHERE id=? AND actor=?",(batch,actor)).fetchone()
        ensure(preview and preview["digest"]==digest==sha256(preview["body"].encode()).hexdigest(),
               "Price preview mismatch. Review the file again.")
        subject="batch/"+batch
        if db.execute("SELECT 1 FROM event WHERE subject=? AND action='apply'",(subject,)).fetchone():
            return False
        ensure(preview["expires"]>c.now(),"Price preview expired.")
        data=json.loads(preview["body"])
        ensure(data["target"]=="test-prices-v1" and data["actor"]==actor,"Review this batch again.")
        for change in data["changes"]:
            c.edit(db,actor,change["sku"],change["revision"],"price",change["price"],data["reason"])
        c.event(db,actor,subject,"apply",dict(digest=digest,count=len(data["changes"])))
        return True

