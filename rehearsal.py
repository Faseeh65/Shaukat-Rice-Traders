"""In-memory rehearsal only. Never write over an existing database or contact external services."""
import base64
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
from cryptography.fernet import Fernet
import commerce as c


def snapshot(db, actor, key):
    with c.transaction(db):
        c.owner(db,actor)
        content=db.serialize()
        static=Path(__file__).with_name("public")/"static"
        artwork={p.relative_to(static).as_posix():base64.b64encode(p.read_bytes()).decode()
                 for p in sorted(static.rglob("*")) if p.is_file() and p.suffix in (".woff2",".webp",".css",".js",".mjs",".txt")}
        artwork=json.dumps(artwork).encode()
        manifest={"time":c.now(),"version":db.execute("PRAGMA user_version").fetchone()[0]}
        for name,value in (("store",content),("art",artwork)):
            manifest[name]=base64.b64encode(value).decode()
            manifest[name+"_digest"]=sha256(value).hexdigest()
        return Fernet(key).encrypt(json.dumps(manifest).encode())


def verify(ciphertext,key):
    manifest=json.loads(Fernet(key).decrypt(ciphertext))
    files={}
    for name in ("store","art"):
        files[name]=base64.b64decode(manifest[name],validate=True)
        if sha256(files[name]).hexdigest()!=manifest[name+"_digest"]:
            raise c.Conflict("Invalid manifest.")
    media=json.loads(files["art"])
    if not {"impression-580.webp","impression-1024.webp","atelier.css","field.webp","field-compact.webp","biryani.webp","biryani-compact.webp","rice.webp","site.css","checkout.css","collection.css"}<=media.keys():
        raise c.Conflict("Missing storefront files.")
    for value in media.values():
        if not base64.b64decode(value,validate=True):
            raise c.Conflict("Empty storefront file.")
    with closing(c.connect(":memory:")) as restored:
        restored.deserialize(files["store"])
        restored.execute("PRAGMA query_only=ON")
        if (manifest["version"] not in (5,6) or restored.execute("PRAGMA user_version").fetchone()[0]!=manifest["version"]
            or restored.execute("PRAGMA integrity_check").fetchone()[0]!="ok"
            or restored.execute("PRAGMA foreign_key_check").fetchone()
            or restored.execute("SELECT 1 FROM balance WHERE on_hand<reserved").fetchone()):
            raise c.Conflict("Restore validation failed.")
        more=()
        if manifest["version"]==6:
            more=("credit_receipt","correction","unmatched","team_login","cart","intent","lead","customer","enquiry")
            if (restored.execute("SELECT 1 FROM unmatched WHERE remaining<0").fetchone()
                or restored.execute("SELECT 1 FROM payable WHERE credit<0").fetchone()
                or restored.execute("SELECT 1 FROM collector WHERE due<0").fetchone()):
                raise c.Conflict("Restore control balances invalid.")
        return {table:[tuple(r) for r in restored.execute(f"SELECT * FROM {table}")]
                for table in more+("staff","balance","orders","journal","event","allocation","supplier",
                              "product_pack","presentation","storefront","payable","collector","history","price_preview","followup","activity","movement","application","period_close","settlement","invoice","delivery_note","purchase","offer","pool_alert")}

