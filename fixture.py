"""Explicit, temporary test store. No persistent business storage."""
from contextlib import contextmanager, closing
import logging
from pathlib import Path
from tempfile import TemporaryDirectory
import secrets
import sys
from threading import Thread
from werkzeug.serving import make_server
import commerce as shop
from app import create_app


def seed_fixture(db):
    shop.initialize(db)
    db.execute("INSERT INTO staff VALUES('owner-test','owner',1)")
    db.execute("INSERT INTO staff VALUES('editor-test','editor',1)")
    db.execute("INSERT INTO pool VALUES('P',1000)")
    db.execute("INSERT INTO delivery(area,fee,terms,enabled) VALUES('Test area',0,'Synthetic terms v1',1)")
    for sku,units in [('A',600),('B',500)]:
        db.execute("INSERT INTO offer(sku,name,pack,pool,units) VALUES(?,?,?,'P',?)",
                   (sku,"Fixture "+sku,"Test option",units))
        shop.edit(db,"owner-test",sku,0,"price",100,"Test price")
        shop.edit(db,"owner-test",sku,1,"publish",1,"Test only")


@contextmanager
def fixture():
    with TemporaryDirectory(prefix="rice-test-") as folder:
        path = Path(folder)/"fixture.sqlite"
        with closing(shop.connect(path)) as db:
            seed_fixture(db)
        yield path


if __name__ == "__main__":
    import argparse
    parser=argparse.ArgumentParser()
    modes=parser.add_mutually_exclusive_group()
    for name in ("browser-test","showroom-test","samples"):
        modes.add_argument("--"+name,action="store_true")
    parser.add_argument("--port",type=int,default=5053)
    args=parser.parse_args()
    if not 1024<=args.port<=65535:
        parser.error("Choose a local port from 1024 through 65535.")
    logging.getLogger("werkzeug").disabled = True
    import storefront
    storefront.start()
    with fixture() as path:
        code = secrets.token_urlsafe(24)
        automated = args.browser_test or args.showroom_test
        if args.showroom_test or args.samples:
            import showroom
            with closing(shop.connect(path)) as db:
                showroom.install(db,"owner-test")
        app=create_app(path,code,demo_port=None if automated else args.port)
        with make_server("127.0.0.1",0 if automated else args.port,app,threaded=True) as server:
            if automated:
                Thread(target=server.serve_forever,daemon=True).start()
                print(server.server_port,code,flush=True)
                sys.stdin.read()
                server.shutdown()
            else:
                print(f"Temporary test store http://127.0.0.1:{server.server_port} · /admin single-use code",code,flush=True)
                server.serve_forever()

