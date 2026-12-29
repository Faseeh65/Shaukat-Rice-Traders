"""Loopback-only, persistent synthetic workspace. No external connections."""
import hashlib
import logging
from pathlib import Path
import secrets
import sys
from contextlib import closing
from werkzeug.serving import make_server

from app import create_app
import commerce as shop
from fixture import seed_fixture

STORE = Path(__file__).resolve().parent / "instance" / "training.sqlite"
TRAINING_ID = 0x53525431


def prepare(path):
    path.parent.mkdir(exist_ok=True)
    fresh = not path.exists()
    with closing(shop.connect(path)) as db:
        if fresh:
            seed_fixture(db)
            db.execute(f"PRAGMA application_id={TRAINING_ID}")
        elif db.execute("PRAGMA application_id").fetchone()[0] != TRAINING_ID:
            raise RuntimeError("Unrecognized database. Only the dedicated training store is allowed.")
        shop.migrate(db)


def issue(path):
    if not path.is_file():
        raise RuntimeError("Start the training store first.")
    with closing(shop.connect(path)) as db, shop.transaction(db):
        if db.execute("PRAGMA application_id").fetchone()[0] != TRAINING_ID:
            raise RuntimeError("This is not a training store.")
        shop.owner(db,"owner-test")
        code=secrets.token_urlsafe(18)
        digest=hashlib.sha256(code.encode()).hexdigest()
        db.execute("INSERT INTO test_login VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires",
                   (digest,shop.now()+900))
        shop.event(db,"owner-test","login/"+shop.token(),"issue",{"scope":"local training"})
        return code


def consume(db,code):
    with shop.transaction(db):
        shop.owner(db,"owner-test")
        digest=hashlib.sha256(code.encode()).hexdigest()
        accepted=db.execute("DELETE FROM test_login WHERE id=1 AND digest=? AND expires>?",
                            (digest,shop.now())).rowcount==1
        if accepted:
            shop.event(db,"owner-test","login/"+shop.token(),"sign-in",{"scope":"local training"})
        return accepted


SIGN_IN = "http://127.0.0.1:5051/admin"


def training_online():
    from http.client import HTTPConnection
    connection=HTTPConnection("127.0.0.1",5051,timeout=15)
    try:
        connection.request("GET","/admin")
        response=connection.getresponse()
        if response.status!=401 or response.getheader("X-Rice-Workspace")!="training":
            raise SystemExit("Port 5051 is not serving the current training sign-in. Check npm start.")
        return True
    except ConnectionRefusedError:
        return False
    finally:
        connection.close()


def show_login(open_browser=False):
    print("Training admin",SIGN_IN)
    print("This code is for the training workspace only. Temporary demos have their own codes.")
    print("One-time training code (15 minutes):",issue(STORE),flush=True)
    if open_browser:
        import webbrowser
        webbrowser.open(SIGN_IN)


def serve(login=False,open_browser=False):
    # Both local entry points use the same process, signing key and private owner store.
    from threading import Thread
    import storefront
    app=create_app(STORE,login_check=consume)
    with make_server("127.0.0.1",5050,app,threaded=True) as site, make_server("127.0.0.1",5051,app,threaded=True) as owner:
        storefront.start()
        prepare(STORE)
        Thread(target=owner.serve_forever,daemon=True).start()
        print("Training storefront http://127.0.0.1:5050/ | Admin",SIGN_IN,flush=True)
        try:
            if login:
                print("Keep this window open while using the training workspace.")
                show_login(open_browser)
            site.serve_forever()
        finally:
            owner.shutdown()


if __name__=="__main__":
    logging.getLogger("werkzeug").disabled=True
    if sys.argv[1:] in (["code"],["open"]):
        open_browser=sys.argv[1]=="open"
        if training_online():
            show_login(open_browser)
        else:
            serve(login=True,open_browser=open_browser)
    elif not sys.argv[1:]:
        serve()
    else:
        raise SystemExit("Usage: python local_admin.py [code|open]")
