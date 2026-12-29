"""Separate read-only training logins. Never grants write or owner authority."""
import hashlib
import secrets
import re

from flask import Blueprint, request, session, g, abort, redirect
import commerce as c
from storefront import page_view

portal=Blueprint("team",__name__)
REPORTS={
    "CRM":("Assigned follow-ups","Lead|Topic|Stage|Next date",
        """SELECT substr(f.lead,1,8),e.topic,f.stage,f.due FROM followup f
           JOIN lead l ON l.id=f.lead JOIN enquiry e ON e.id=l.enquiry
           WHERE f.assignee=? AND f.due IS NOT NULL
           AND f.source=(SELECT max(source) FROM followup WHERE lead=f.lead)
           ORDER BY f.due,f.source"""),
    "Warehouse":("Stock by pool","Pool|On hand|Reserved|Transit|Quarantine","SELECT id,on_hand,reserved,transit,quarantine FROM balance ORDER BY id"),
    "Catalogue":("Published packs","Product|Pack|Price|Available","SELECT name,pack,price,CASE WHEN available THEN 'Yes' ELSE 'No' END FROM listed_pack ORDER BY name"),
    "Purchasing":("Purchase queue","Order|Supplier|Units|Remaining|Rejected","SELECT id,name,units,remaining,rejected FROM supply ORDER BY id"),
    "Bookkeeper":("Ledger entries","UTC|Source|Debit|Credit|Amount","SELECT e.created,e.subject,j.debit,j.credit,j.amount FROM journal j JOIN event e ON e.seq=j.source ORDER BY seq DESC"),
    "Fulfilment":("Orders","Reference|UTC|Latest action","SELECT ref,placed,(SELECT action FROM order_timeline WHERE subject=o.ref ORDER BY seq DESC LIMIT 1) FROM orders o ORDER BY placed DESC")
}


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def manage(db,actor,member,role,action):
    with c.transaction(db):
        c.owner(db,actor)
        if not re.fullmatch("[a-zA-Z][a-zA-Z0-9_-]{2,30}",member) or role not in REPORTS or action not in ("issue","disable"):
            raise c.Conflict("Check the team ID and role.")
        prior=db.execute("SELECT * FROM staff WHERE id=?",(member,)).fetchone()
        if prior and prior["role"] not in REPORTS:
            raise PermissionError
        if action=="disable" and not prior:
            raise c.Conflict("Unknown team member.")
        code=secrets.token_urlsafe(18) if action=="issue" else None
        db.execute("""INSERT INTO staff VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET
          role=excluded.role,active=excluded.active""",(member,role,int(bool(code))))
        db.execute("""INSERT INTO team_login(staff,code,code_until) VALUES(?,?,?)
            ON CONFLICT(staff) DO UPDATE SET code=excluded.code,code_until=excluded.code_until,grant=NULL,grant_until=0""",
            (member,digest(code) if code else None,c.now()+900))
        c.event(db,actor,"team/"+c.token(),action,dict(member=member,role=role))
        return code


@portal.route("/team",methods=["GET","POST"])
def dashboard():
    db=g.db
    if request.method=="POST":
        with c.transaction(db):
            if "logout" in request.form:
                db.execute("UPDATE team_login SET grant=NULL WHERE grant=?",(digest(session.get("team","")),))
                session.clear()
                return redirect("/team",303)
            record=db.execute("""SELECT staff FROM team_login JOIN staff ON staff.id=team_login.staff
                WHERE code=? AND code_until>? AND active=1""",(digest(request.form.get("code","").strip()),c.now())).fetchone()
            if not record:
                abort(403)
            key=c.token()
            db.execute("UPDATE team_login SET code=NULL,grant=?,grant_until=? WHERE staff=?",
                       (digest(key),c.now()+900,record[0]))
            c.event(db,record[0],"team/"+c.token(),"login",{})
            session.clear()
            session.update(team=key,csrf=c.token())
        return redirect("/team",303)
    db.execute("BEGIN")
    record=db.execute("""SELECT role,staff.id FROM team_login JOIN staff ON staff.id=team_login.staff
          WHERE grant=? AND grant_until>? AND active=1""",(digest(session.get("team","")),c.now())).fetchone()
    if not record or record[0] not in REPORTS:
        return page_view(mode="login",title="Team sign in"),401
    title,columns,query=REPORTS[record[0]]
    params=(record[1],) if record[0]=="CRM" else ()
    return page_view(mode="team",title=title,columns=columns.split("|"),records=db.execute(query+" LIMIT 100",params).fetchall())

