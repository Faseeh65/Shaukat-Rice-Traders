"""Loopback-only, local data with Supabase owner authentication."""
from owner_auth import authenticate
import logging
from pathlib import Path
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


SIGN_IN = "http://127.0.0.1:5051/admin"


def training_online():
    from http.client import HTTPConnection
    connection=HTTPConnection("127.0.0.1",5051,timeout=15)
    try:
        connection.request("GET","/admin")
        response=connection.getresponse()
        if response.status!=401 or response.getheader("X-Rice-Workspace")!="supabase-owner":
            raise SystemExit("Port 5051 is not serving the current training sign-in. Check npm run start:training.")
        return True
    except ConnectionRefusedError:
        return False
    finally:
        connection.close()


def show_login(open_browser=False):
    print("Sign in with your Supabase owner account at", SIGN_IN, flush=True)
    if open_browser:
        import webbrowser
        webbrowser.open(SIGN_IN)


def serve(login=False,open_browser=False):
    # Both local entry points use the same process, signing key and private owner store.
    from threading import Thread
    import storefront
    app=create_app(STORE,login_check=authenticate)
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
    if sys.argv[1:] ==["open"]:
        open_browser=True
        if training_online():
            show_login(open_browser)
        else:
            serve(login=True,open_browser=open_browser)
    elif not sys.argv[1:]:
        serve()
    else:
        raise SystemExit("Usage: python local_admin.py [open]")
