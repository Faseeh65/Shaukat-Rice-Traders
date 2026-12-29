"""Test-only enquiry queue. No personal contact fields or outbound work."""
from commerce import transaction, token, guest_revision, now, owner, event, Conflict


def enquire(db, guest, key, topic, sender="",message="",purpose=""):
    if (sender or message or purpose) and (not 1<=len(sender)<=70 or not 1<=len(message)<=400 or purpose not in ("contact","wholesale")):
        raise Conflict("Check the name and message.")
    if topic not in ("Availability","Delivery") or len(key)!=32:
        raise Conflict("Select an enquiry topic.")
    with transaction(db):
        guest_revision(db,guest)
        prior = db.execute("SELECT guest,topic,coalesce(sender,''),coalesce(message,''),coalesce(purpose,'') FROM enquiry e LEFT JOIN inquiry_detail d ON d.enquiry=e.id WHERE request_key=?",(key,)).fetchone()
        if prior:
            if tuple(prior)!=(guest,topic,sender,message,purpose):
                raise Conflict("Request could not be repeated.")
            return
        recent = db.execute("SELECT count(*) FROM enquiry WHERE guest=? AND created>?",
                            (guest,now()-60)).fetchone()[0]
        if recent>=3:
            raise Conflict("Please wait a minute before trying again.")
        enquiry,lead=token(),token()
        db.execute("INSERT INTO enquiry VALUES(?,?,?,?,?)",(enquiry,guest,key,topic,now()))
        db.execute("INSERT INTO lead VALUES(?,?)",(lead,enquiry))
        if sender:
            db.execute("INSERT INTO inquiry_detail VALUES(?,?,?,?)",(enquiry,sender,message,purpose))
        event(db,"guest",lead,"enquiry",{"source":purpose or "wholesale"})


def note(db,actor,lead,customer,text):
    owner(db,actor)
    if not (lead or customer) or not 1<=len(text.strip())<=120:
        raise Conflict("Check the activity.")
    if lead and not db.execute("SELECT 1 FROM lead WHERE id=?",(lead,)).fetchone():
        raise PermissionError
    if customer:
        record=db.execute("SELECT lead FROM customer WHERE id=?",(customer,)).fetchone()
        if not record or (lead and record[0]!=lead):
            raise PermissionError
    db.execute("INSERT INTO activity(id,lead,customer,note,actor) VALUES(?,?,?,?,?)",
               (token(),lead,customer,text,actor))


def link(db,actor,lead,ref):
    with transaction(db):
        owner(db,actor)
        # Require an explicit owner decision and matching isolated guest context.
        match=db.execute("""SELECT 1 FROM lead l JOIN enquiry e ON e.id=l.enquiry
            JOIN intent i ON i.guest=e.guest JOIN orders o ON o.intent=i.id
            WHERE l.id=? AND o.ref=?""",(lead,ref)).fetchone()
        if not match:
            raise PermissionError
        if db.execute("SELECT 1 FROM history WHERE ref=?",(ref,)).fetchone():
            raise Conflict("Already linked.")
        row=db.execute("SELECT id FROM customer WHERE lead=?",(lead,)).fetchone()
        customer=row[0] if row else token()
        if not row:
            db.execute("INSERT INTO customer VALUES(?,?)",(customer,lead))
        db.execute("INSERT INTO history VALUES(?,?)",(ref,customer))
        note(db,actor,lead,customer,"Order linked after fixture identity review")
        event(db,actor,ref,"link",{"customer":customer})
        return customer


def queue(db,actor):
    owner(db,actor)
    return db.execute("""SELECT l.id,e.topic,c.id AS customer,o.ref,h.ref AS linked
        FROM lead l JOIN enquiry e ON e.id=l.enquiry
        LEFT JOIN customer c ON l.id=c.lead
        LEFT JOIN intent i ON i.guest=e.guest AND EXISTS(SELECT 1 FROM orders WHERE intent=i.id)
        LEFT JOIN orders o ON o.intent=i.id
        LEFT JOIN history h ON h.ref=o.ref
        WHERE h.customer IS NULL OR h.customer=c.id ORDER BY e.created DESC LIMIT 100""").fetchall()


def contact_preview(destination, verified, topic):
    """Offline T-09 contract. A reserved .test host cannot deliver a WhatsApp message."""
    from urllib.parse import urlencode
    import re
    if not destination or verified is not True:
        return None
    prompts={"Availability":"Which rice packs are available?", "Delivery":"Which areas have delivery?"}
    if not re.fullmatch(r"[1-9][0-9]{7,14}",destination) or topic not in prompts:
        raise Conflict("Check the test destination and topic.")
    return "https://whatsapp.test/"+destination+"?"+urlencode({"text":prompts[topic]})
