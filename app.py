import hashlib
from threading import Lock
import json
import logging
import secrets
import sqlite3
from flask import Flask, abort, g, redirect, request, session, url_for
from werkzeug.exceptions import HTTPException
import commerce as shop
import crm
import operations
import showroom
import storefront
from storefront import page_view
from controls import Budget
import team
import bulk
from owner_auth import AuthUnavailable, PasswordRejected
from datetime import date, datetime, timezone
import csv
import io


def create_app(test_db=None, owner_code=None, login_check=None, *, demo_port=None):
    app = Flask(__name__,static_folder="public/static",static_url_path="/static",template_folder=None)
    cookie="training_session" if login_check else (f"demo_{demo_port}" if demo_port else "session")
    app.config.update(SESSION_COOKIE_NAME=cookie,
                      SECRET_KEY=secrets.token_bytes(32), SESSION_COOKIE_SAMESITE="Strict",
                      MAX_CONTENT_LENGTH=8192, TRUSTED_HOSTS=["127.0.0.1","localhost"],
                      TESTING=test_db is not None)
    demo = app.testing
    code_expiry = shop.now()+900
    active_owner = None
    login_lock = Lock()
    budget=Budget()

    @app.before_request
    def guard():
        if request.endpoint in ("static","next_asset"):
            return
        g.retry=budget.admit(request)
        if g.retry:
            g.record_limit=budget.first_alert(request.endpoint)
            abort(429)
        if len(request.query_string)>1024:
            abort(414)
        if request.endpoint in ("browse","info","detail"):
            tracking={"utm_source","utm_medium","utm_campaign","utm_term","utm_content"}
            clean={key:request.args.getlist(key) for key in request.args if key not in tracking}
            if len(clean)!=len(request.args):
                from urllib.parse import urlencode
                return redirect(request.path+("?" + urlencode(clean,doseq=True) if clean else ""),302)
            if request.endpoint=="info" and request.args:
                abort(404)
        if request.endpoint=="profile_edit":
            request.max_content_length=4*1024*1024
        if request.method == "POST":
            if not demo:
                abort(404)
            if (request.headers.get("Origin") != request.host_url.rstrip("/")
                or not session.get("csrf") or request.form.get("csrf") != session["csrf"]
                or any(len(request.form.getlist(k))!=1 for k in request.form)):
                abort(403)
        if demo:
            g.db = shop.connect(test_db)
            if request.endpoint in ("photo","robots"):
                return
            if "guest" not in session:
                session.update(guest=shop.token(),csrf=shop.token())
                g.db.execute("INSERT INTO guest(id,expires) VALUES(?,?)",(guest(),shop.now()+7200))

    def guest():
        return hashlib.sha256(session["guest"].encode()).hexdigest()

    @app.teardown_request
    def close(error):
        if "db" in g:
            g.db.close()

    @app.after_request
    def protect(response):
        if response.status_code==429:
            response.headers["Retry-After"]=str(g.get("retry",60))
        if response.status_code==503:
            response.headers["Retry-After"]="30"
        if demo and (response.status_code==403 or g.get("record_limit")):
            # Log route identifiers only, after releasing any failed request transaction.
            # Bound flood evidence to the first denial per minute and endpoint for 429s.
            try:
                if "db" in g:
                    g.db.rollback()
                from contextlib import closing
                with closing(shop.connect(test_db)) as evidence, shop.transaction(evidence):
                    action="denied" if response.status_code==403 else "throttled"
                    target=request.endpoint or "unknown"
                    subject="security/"+target+"/"
                    if action=="denied" or not evidence.execute(
                        "SELECT 1 FROM event WHERE subject=? AND action=?",
                        (subject+str(shop.now()//60),action)).fetchone():
                        actor="unverified"
                        if active_owner and session.get("access")==active_owner and session.get("until",0)>shop.now():
                            actor="owner-test"
                        shop.event(evidence,actor,subject+(shop.token() if action=="denied" else str(shop.now()//60)),
                                   action,{"status":response.status_code})
            except sqlite3.Error:
                logging.error("Security evidence unavailable")
        response.headers.update({"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow",
            "X-Content-Type-Options":"nosniff", "Referrer-Policy":"same-origin",
            "X-Frame-Options":"DENY","Cross-Origin-Resource-Policy":"same-origin",
            "Permissions-Policy":"camera=(), microphone=(), geolocation=(), payment=()",
            "Content-Security-Policy":"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'"})
        # Only unfiltered storefront pages. Never compress reflected search, forms or account details.
        compress = (request.endpoint in ("browse","detail") and not request.query_string
                    and response.status_code==200 and response.mimetype=="text/html")
        if request.endpoint in ("static","next_asset") and response.status_code in (200,304):
            response.headers["Cache-Control"]="private, max-age=300, must-revalidate"
            if request.endpoint=="next_asset" and not storefront.development:
                response.headers["Cache-Control"]="private, max-age=31536000, immutable"
            compress=response.mimetype in ("text/css","text/javascript","application/javascript")
        if compress:
            response.vary.add("Accept-Encoding")
            if response.status_code==200 and request.method=="GET" and request.accept_encodings["gzip"]>0:
                import gzip
                response.direct_passthrough=False
                response.set_data(gzip.compress(response.get_data(),compresslevel=5,mtime=0))
                response.headers["Content-Encoding"]="gzip"
            if response.get_etag()[0]:
                response.set_etag(response.get_etag()[0],weak=True)
        if request.endpoint=="admin" and login_check and request.method=="GET":
            response.headers["X-Rice-Workspace"]="supabase-owner"
        if "nonce" in g:
            response.headers["Content-Security-Policy"] = storefront.policy(g.nonce)
        return response

    @app.errorhandler(HTTPException)
    @app.errorhandler(shop.Conflict)
    @app.errorhandler(PermissionError)
    @app.errorhandler(sqlite3.Error)
    def problem(error):
        if isinstance(error, shop.Conflict):
            code, message = 409, str(error)
        elif isinstance(error, PermissionError):
            code, message = 403, "Access denied."
        elif isinstance(error, HTTPException):
            code, message = error.code, error.name
        else:
            code, message = 503, "Temporarily unavailable. Please try again."
        if isinstance(error,sqlite3.IntegrityError) and str(error)=="Period closed":
            code,message=409,"This period is locked. No changes were recorded."
        if code==403 and request.endpoint=="admin" and demo:
            if login_check:
                return owner_login("Check your email, password and admin access. Reload if your session expired."),403
            # An invalid form never grants access. A new GET can also recover a lost session cookie.
            return owner_login("Sign-in failed. Check the workspace and use its latest unused code."),403
        return page_view(title=message,mode="error"), code

    def common():
        count = 0
        if demo and "db" in g and "guest" in session:
            try:
                count = g.db.execute("SELECT coalesce(sum(qty),0) FROM cart WHERE guest=?",(guest(),)).fetchone()[0]
            except sqlite3.Error:
                pass
        display=None
        samples=False
        if demo and "db" in g:
            try:
                display=g.db.execute("SELECT * FROM storefront").fetchone()
                samples=bool(g.db.execute("SELECT 1 FROM sample_install").fetchone())
            except sqlite3.Error:
                pass
        return dict(demo=demo,count=count,display=display,samples=samples,dishes=showroom.DISHES,
                    currency="PKR" if samples else "TEST")

    app.extensions["rice_context"]=common

    def fields(*names):
        if set(request.form)!={"csrf",*names}:
            abort(400)
        return [request.form[n].strip() for n in names]

    def number(raw):
        if not raw.isascii() or not raw.isdigit() or len(raw)>9:
            abort(400)
        return int(raw)

    @app.get("/_next/static/<path:filename>")
    def next_asset(filename):
        return storefront.asset(filename)

    @app.get("/robots.txt")
    def robots():
        return "User-agent: *\nAllow: /\n", 200, {"Content-Type":"text/plain"}

    @app.get("/")
    @app.get("/shop")
    def browse():
        home = request.path=="/"
        q = request.args.get("q","").strip()
        stock = request.args.get("stock")
        dish=request.args.get("dish","")
        if dish and dish not in showroom.DISHES:
            abort(404)
        page=request.args.get("page","1")
        if (set(request.args)-{"q","stock","page","dish"} or len(q)>60 or stock not in (None,"1")
            or not page.isascii() or not page.isdigit() or page.startswith("0") or len(page)>5
            or (home and request.args)
            or any(len(request.args.getlist(k))!=1 for k in request.args)):
            abort(404)
        page=int(page)
        if "page" in request.args and page==1:
            return redirect(url_for("browse",q=q or None,stock=stock,dish=dish or None),308)
        offers = []
        size=4 if home else 6
        if demo:
            offers=g.db.execute("""WITH ranked AS (
                SELECT *,row_number() OVER(PARTITION BY product ORDER BY available DESC,price,sku) preference,
                       count(*) OVER(PARTITION BY product) options
                FROM collection WHERE instr(lower(name),lower(?)) AND (?='' OR dish=?))
                SELECT * FROM ranked WHERE preference=1 AND (? IS NULL OR available=1)
                ORDER BY coalesce(position,99),name,product LIMIT ? OFFSET ?""",(q,dish,dish,stock,size+1,(page-1)*size)).fetchall()
        if page>1 and not offers:
            abort(404)
        return page_view(title="Rice for home and trade" if home else "Shop rice",
                               mode="home" if home else "shop", offers=offers[:size],q=q,stock=stock,dish=dish,
                               page=page,more=len(offers)>size)

    @app.get("/rice/<sku>")
    def detail(sku):
        if not demo or set(request.args)-{"option"} or len(request.args.getlist("option"))>1:
            abort(404)
        options=g.db.execute("""SELECT * FROM collection WHERE product=?
            ORDER BY available DESC,price,sku""",(sku,)).fetchall()
        if not options:
            abort(404)
        selected=request.args.get("option",options[0]["sku"])
        row=next((r for r in options if r["sku"]==selected),None)
        if not row:
            abort(404)
        return page_view(mode="detail",title=row["name"],item=row,options=options)

    @app.get("/<section>")
    def info(section):
        pages = {"about":("About us","Shaukat Rice Traders offers rice for households and businesses. The same price applies to both."),
            "wholesale":("Wholesale rice","Choose from the same collection at the same prices as retail customers. Wholesale enquiries are currently closed."),
            "delivery":("Delivery","Cash on delivery is planned for Pakistan. Service areas and delivery fees have yet to be confirmed."),
            "contact":("Contact us","Online enquiries are currently closed. Contact details will appear here once confirmed."),
            "policies":("Order policies","Ordering is closed while delivery and return terms are being confirmed.")}
        if section not in pages:
            abort(404)
        title, copy = pages[section]
        return page_view(mode=section,title=title,copy=copy,key=shop.token(),
                               areas=delivery_areas() if demo else [])

    def delivery_areas():
        return g.db.execute("""SELECT area,fee FROM delivery WHERE enabled=1 GROUP BY area
            HAVING count(*)=1 AND length(trim(terms))>0 AND revision>0 ORDER BY area""").fetchall()

    @app.get("/cart")
    def cart():
        return cart_page()

    def cart_page(message=None,destination=None,area=None,previous=None):
        rows = []
        areas = []
        revision = 0
        if demo:
            # Read the lines and version together, even while a second tab is editing.
            g.db.execute("BEGIN")
            revision=shop.guest_revision(g.db,guest())
            rows = g.db.execute("""SELECT c.sku,c.qty,o.name,o.price,o.pack,o.asset,o.product
                FROM cart c LEFT JOIN collection o ON o.sku=c.sku
                WHERE guest=? ORDER BY c.sku""",(guest(),)).fetchall()
            areas=delivery_areas()
        return page_view(mode="cart",title="Your cart",rows=rows,areas=areas,
                               subtotal=sum(r["price"]*r["qty"] for r in rows if r["price"]),
                               revision=revision,message=message,destination=destination,
                               selected_area=area,previous=previous or {},
                               complete=all(r["price"] for r in rows))

    if not demo:
        return app

    app.register_blueprint(team.portal)

    @app.get("/photo/<asset>")
    def photo(asset):
        row=g.db.execute("""SELECT photo FROM presentation p WHERE asset=? AND EXISTS
             (SELECT 1 FROM listed_pack l WHERE l.product=p.product)""",(asset,)).fetchone()
        if not row:
            abort(404)
        if request.args:
            if list(request.args.lists())!=[("size",["card"])]:
                abort(404)
            from PIL import Image
            with Image.open(io.BytesIO(row[0])) as image:
                image.thumbnail((400,400))
                out=io.BytesIO()
                image.save(out,"WEBP",quality=72,method=2)
                return out.getvalue(),200,{"Content-Type":"image/webp"}
        return row[0],200,{"Content-Type":"image/webp"}

    @app.post("/enquiry")
    def enquiry():
        if g.db.execute("SELECT 1 FROM sample_install").fetchone():
            crm.enquire(g.db,guest(),*fields("key","topic","sender","message","purpose"))
        else:
            crm.enquire(g.db,guest(),*fields("key","topic"))
        return page_view(mode="thanks",title="Test enquiry received",
                               copy="Saved in the test queue. No message was sent.")

    @app.post("/cart/<operation>")
    def update(operation):
        if operation not in ("add","set"):
            abort(404)
        if operation=="set":
            sku,qty,revision = fields("sku","qty","revision")
            shop.change_cart(g.db,guest(),sku,number(qty),expected=number(revision))
        else:
            sku,qty = fields("sku","qty")
            shop.change_cart(g.db,guest(),sku,number(qty),True)
        return redirect("/cart",303)

    @app.post("/review")
    def review():
        destination=None
        if g.db.execute("SELECT 1 FROM sample_install").fetchone():
            area,name,address,phone,revision=fields("area","name","address","phone","revision")
            destination=dict(name=name[:60],address=address[:180],phone=phone[:13])
            if not (1<=len(name)<=60 and 3<=len(address)<=180 and phone.isascii() and phone.isdigit() and 10<=len(phone)<=13):
                return cart_page("Check the sample name, address and 10–13 digit phone number.",destination,area),409
        else:
            area,revision = fields("area","revision")
        try:
            intent,attempt,data = shop.review(g.db,guest(),area,destination,number(revision))
        except shop.Conflict as error:
            return cart_page(str(error),destination,area),409
        return page_view(title="Review order",mode="review",data=data,intent=intent,attempt=attempt)

    @app.post("/place")
    def place():
        try:
            ref = shop.place(g.db,guest(),*fields("intent","attempt"))
        except shop.ReviewConflict as error:
            old=error.previous
            prices={line["sku"]:line["price"] for line in old["lines"]}
            return cart_page(str(error),old.get("destination"),old["area"],prices),409
        session["receipt"] = ref
        return redirect("/receipt",303)

    @app.get("/receipt")
    def receipt():
        shop.guest_revision(g.db,guest())
        row = g.db.execute("""SELECT ref,receipt FROM orders o JOIN intent i ON o.intent=i.id
            WHERE ref=? AND i.guest=? AND o.grant_expiry>?""",(session.get("receipt"),guest(),shop.now())).fetchone()
        if not row:
            abort(404)
        return page_view(title="Order placed",mode="receipt",
                               ref=row["ref"],data=json.loads(row["receipt"]))

    def owner_login(message=""):
        return page_view(title="Admin sign in" if login_check else "Temporary demo access",
                         mode="login",training=bool(login_check),message=message)

    @app.route("/admin",methods=["GET","POST"])
    def admin():
        nonlocal owner_code,active_owner
        if request.method=="POST":
            with login_lock:
                if login_check:
                    if set(request.form) != {"csrf","email","password"}:
                        abort(403)
                    try:
                        uid=login_check(request.form["email"].strip(),request.form["password"])
                    except AuthUnavailable:
                        return owner_login("Supabase sign-in is unavailable. Please retry later."),503
                    if not uid:
                        abort(403)
                    with shop.transaction(g.db):
                        shop.owner(g.db,"owner-test")
                        shop.event(g.db,"owner-test","login/"+shop.token(),"sign-in",{"uid":uid})
                else:
                    code, = fields("code")
                    if shop.now()>=code_expiry or not owner_code or not secrets.compare_digest(code.encode(),owner_code.encode()):
                        abort(403)
                owner_code = None
                session.clear()
                active_owner=shop.token()
                session.update(staff="owner-test",until=shop.now()+900,csrf=shop.token(),access=active_owner)
                if login_check:
                    session["owner_uid"]=uid
            return redirect("/admin",303)
        if session.get("until",0)<=shop.now():
            return owner_login(session.pop("notice","")),401
        g.db.execute("BEGIN")
        staff()
        day=request.args.get("day","")
        if day:
            try:
                day=date.fromisoformat(day).isoformat()
            except ValueError:
                abort(400)
        page=request.args.get("page","1")
        if not page.isascii() or not page.isdigit() or not 0<int(page[:6]) or len(page)>5:
            abort(400)
        page=int(page)
        status=request.args.get("status","")
        keyword=request.args.get("ref","").strip().lower()
        phases={"place":"Placed","dispatch":"Dispatched","cancel":"Cancelled","deliver":"Delivered",
                "fail":"Failed delivery","receive":"Received back","collect":"Awaiting settlement",
                "direct":"Paid to shop","reopen":"Settlement reversed",
                "settle":"Settled","return":"Returned","inspect":"Inspected","refund":"Refunded",
                "restock":"Restocked","damage":"Damaged"}
        if status and status not in phases or len(keyword)>32 or any(x not in "0123456789abcdef" for x in keyword):
            abort(400)
        selection=""" FROM orders o WHERE (?='' OR date(placed)=?) AND instr(o.ref,?)>0
            AND (?='' OR (SELECT action FROM order_timeline WHERE subject=o.ref
                          ORDER BY seq DESC LIMIT 1)=?)"""
        params=(day,day,keyword,status,status)
        total=g.db.execute("SELECT count(*)"+selection,params).fetchone()[0]
        if page>1 and (page-1)*10>=total:
            abort(404)
        summary=g.db.execute("""SELECT (SELECT count(*) FROM offer WHERE published=1) listed,
            (SELECT count(*) FROM lead) enquiries,(SELECT coalesce(sum(due),0) FROM collector) collecting,
            (SELECT coalesce(sum(due),0) FROM payable) unpaid""").fetchone()
        orders = []
        for row in g.db.execute("SELECT o.*"+selection+" ORDER BY o.rowid DESC LIMIT 10 OFFSET ?",(*params,(page-1)*10)):
            events=g.db.execute("""SELECT action,created,actor FROM order_timeline WHERE subject=?
                                ORDER BY seq""",(row["ref"],)).fetchall()
            last=events[-1]["action"]
            record=json.loads(row["receipt"])
            remaining=g.db.execute("SELECT due FROM collector WHERE ref=?",(row["ref"],)).fetchone()
            partial=remaining and remaining["due"]>0 and (last!="collect" or remaining["due"]<record["total"])
            orders.append(dict(ref=row["ref"],data=record,events=events,placed=row["placed"],
                               phase=phases[last],actions=[a for a in shop.NEXT.get(last,[]) if not partial or a!="settle"],
                               outstanding=remaining["due"] if partial else None))
        return page_view(mode="admin",title="Operations",orders=orders,training=bool(login_check),
                               message=session.pop("notice",""),
                               summary=summary,day=day,page=page,total=total,keyword=keyword,status=status,phases=phases,
                               pools=g.db.execute("""SELECT b.*,a.threshold, (SELECT name FROM offer WHERE pool=b.id AND published=1 LIMIT 1) label
                                  FROM balance b LEFT JOIN pool_alert a ON b.id=a.pool""").fetchall(),
                               sales=g.db.execute("SELECT coalesce(sum(amount),0) FROM journal WHERE credit='Sales'").fetchone()[0],
                               volume=g.db.execute("""SELECT json_extract(v.value,'$.name') product,sum(json_extract(v.value,'$.qty')) qty
                                  FROM orders o JOIN json_each(o.receipt,'$.lines') v GROUP BY product ORDER BY qty DESC LIMIT 6""").fetchall(),
                               leads=crm.queue(g.db,session["staff"]),
                               postings=g.db.execute("SELECT subject,debit,credit,amount FROM journal JOIN event ON source=seq ORDER BY seq DESC LIMIT 25").fetchall())

    sections = {"catalogue":"Catalogue", "stock":"Stock & sales", "purchasing":"Purchasing",
                "accounts":"Accounts", "customers":"Customers","reports":"Reports","settings":"Store settings","activity":"Audit history","team":"Team access"}

    def staff():
        if not active_owner or session.get("access")!=active_owner or session.get("until",0)<=shop.now():
            abort(403)
        shop.owner(g.db,session["staff"])
        return session["staff"]

    app.extensions["rice_sections"]=sections

    @app.post("/admin/password")
    def change_password():
        nonlocal active_owner
        if not login_check:
            abort(404)
        with login_lock:
            staff()
            if set(request.form)!={"csrf","email","current","password","confirm"}:
                abort(400)
            form=request.form
            try:
                if form["password"]!=form["confirm"] or len(form["password"])<12:
                    raise PasswordRejected
                uid=login_check(form["email"].strip(),form["current"],
                                owner=session["owner_uid"],new_password=form["password"])
                if uid!=session["owner_uid"]:
                    session["notice"]="Check your admin email and current password."
                else:
                    active_owner=None
                    session.clear()
                    session["notice"]="Password changed. Sign in with your new password."
            except PasswordRejected:
                session["notice"]="Choose a different password of at least 12 characters and repeat it exactly."
            except AuthUnavailable:
                session["notice"]="Could not confirm the change. Check your connection and try signing in again."
        return redirect("/admin",303)

    @app.post("/admin/team")
    def team_edit():
        actor=staff()
        code=team.manage(g.db,actor,*fields("member","role","action"))
        if not code:
            return redirect("/admin/team",303)
        return page_view(mode="workspace",section="issued",title="Single-use team code",issued=code)

    @app.post("/admin/install")
    def install():
        actor=staff()
        fields()
        showroom.install(g.db,actor)
        return redirect("/admin/catalogue",303)

    @app.post("/admin/profile")
    def profile_edit():
        actor=staff()
        product,rev,description,dish,tip,action=fields("product","revision","description","dish","tip","action")
        if set(request.files)-{"photo"} or len(request.files.getlist("photo"))>1:
            abort(400)
        showroom.profile(g.db,actor,product,number(rev),description,dish,tip,action,request.files.get("photo"))
        return redirect("/admin/catalogue#offer-"+product,303)

    @app.post("/admin/settings")
    def edit_settings():
        actor=staff()
        revision,*values=fields("revision","headline","accent","intro","about","policies")
        showroom.settings(g.db,actor,number(revision),*values)
        return redirect("/admin/settings",303)

    @app.post("/admin/alert")
    def alert():
        actor=staff()
        pool,value=fields("pool","threshold")
        with shop.transaction(g.db):
            shop.owner(g.db,actor)
            g.db.execute("INSERT INTO pool_alert VALUES(?,?) ON CONFLICT(pool) DO UPDATE SET threshold=excluded.threshold",(pool,number(value)))
            shop.event(g.db,actor,"threshold/"+shop.token(),"edit",dict(pool=pool,threshold=value))
        return redirect("/admin/stock",303)

    @app.post("/admin/prices/preview")
    def price_preview():
        preview=bulk.preview(g.db,staff(),*fields("prices","reason"))
        return page_view(mode="workspace",section="prices",title="Review owner prices",preview=preview)

    @app.post("/admin/prices/apply")
    def price_apply():
        bulk.apply(g.db,staff(),*fields("batch","digest"))
        return redirect("/admin/catalogue",303)

    @app.get("/admin/<section>")
    def workspace(section):
        g.db.execute("BEGIN IMMEDIATE" if section=="trial.csv" else "BEGIN")
        actor=staff()
        if section not in sections and section!="trial.csv":
            abort(404)
        today=datetime.now(timezone.utc).date().isoformat()
        try:
            through=date.fromisoformat(request.args.get("through",today)).isoformat()
        except ValueError:
            abort(400)
        if through>today:
            abort(400)
        if section=="trial.csv":
            trial=operations.statement(g.db,through)
            output=io.StringIO()
            writer=csv.writer(output)
            currency="PKR" if g.db.execute("SELECT 1 FROM sample_install").fetchone() else "TEST"
            writer.writerow(["Through UTC","Account","Debit "+currency,"Credit "+currency,"Net "+currency])
            writer.writerows([through,*r] for r in trial)
            shop.event(g.db,actor,"export/"+shop.token(),"trial-export",{"through":through})
            g.db.commit()
            return output.getvalue(),200,{"Content-Type":"text/csv","Content-Disposition":"attachment; filename=trial.csv"}
        def rows(sql,*args):
            return g.db.execute(sql,args).fetchall()

        q=request.args.get("q","").strip()
        if len(q)>60:
            abort(400)
        # Load only the selected panel. The renderer independently allowlists its fields.
        data=dict(today=today,through=through,q=q)
        if section in ("catalogue","stock","purchasing"):
            data["pools"]=rows("SELECT b.*,a.threshold FROM balance b LEFT JOIN pool_alert a ON b.id=a.pool")
        if section in ("catalogue","stock"):
            data["items"]=rows("SELECT * FROM offer JOIN product_pack USING(sku) WHERE archived=0 AND instr(lower(name),lower(?)) ORDER BY name,product,sku",q)
        if section=="catalogue":
            data["profiles"]={r["product"]:r for r in rows("SELECT product,description,dish,tip,asset,revision FROM presentation")}
            data["rules"]=rows("SELECT * FROM delivery ORDER BY area")
        elif section=="purchasing":
            data["suppliers"]=rows("SELECT * FROM supplier ORDER BY name")
            data["purchases"]=rows("SELECT * FROM supply")
            data["receipts"]=rows("SELECT * FROM unmatched WHERE remaining>0")
        elif section=="accounts":
            data["collector"]=rows("SELECT * FROM collector")
            data["bills"]=rows("SELECT * FROM payable")
            data["expenses"]=rows("""SELECT e.seq,e.subject,j.amount,j.credit FROM event e JOIN journal j ON j.source=e.seq
                WHERE e.action='expense' AND NOT EXISTS (SELECT 1 FROM event r WHERE r.subject='reverse/'||e.seq)
                ORDER BY e.seq DESC LIMIT 100""")
            data["reversible"]=rows("SELECT * FROM reversible ORDER BY seq DESC LIMIT 100")
        elif section=="reports":
            data["trial"]=operations.statement(g.db,through)
            data["sales"]=rows("""SELECT date(created) day,sum(amount) amount,count(*) entries FROM journal j
                JOIN event e ON j.source=e.seq WHERE j.credit='Sales' AND date(created)<=? GROUP BY day ORDER BY day DESC LIMIT 90""",through)
            data["products"]=rows("""SELECT json_extract(v.value,'$.name') product,sum(json_extract(v.value,'$.qty')) qty,
                sum(json_extract(v.value,'$.qty')*json_extract(v.value,'$.price')) total
                FROM orders o JOIN json_each(o.receipt,'$.lines') v WHERE date(o.placed)<=? GROUP BY product ORDER BY total DESC""",through)
            data["balances"]=operations.open_items(g.db,through)
            data["entries"]=rows("""SELECT e.created,e.subject,j.debit,j.credit,j.amount FROM event e JOIN journal j ON j.source=e.seq
                WHERE date(e.created)<=? AND instr(lower(e.subject),lower(?)) ORDER BY seq DESC LIMIT 200""",through,q)
            data["closed"]=rows("SELECT max(through) FROM period_close")[0][0]
        elif section=="customers":
            data["leads"]=rows("""SELECT l.id,e.topic,d.sender,d.message,d.purpose,f.stage,f.note,f.due,f.source,f.assignee,c.id customer,
                a.seq consent_revision,json_extract(a.detail,'$.choice') consent FROM lead l
                LEFT JOIN event a ON a.seq=(SELECT max(seq) FROM event WHERE action='consent' AND json_extract(detail,'$.lead')=l.id)
                JOIN enquiry e ON e.id=l.enquiry LEFT JOIN inquiry_detail d ON d.enquiry=e.id LEFT JOIN customer c ON c.lead=l.id
                LEFT JOIN followup f ON f.source=(SELECT max(source) FROM followup WHERE lead=l.id)
                ORDER BY f.due IS NULL,f.due""")
            data["assignees"]=rows("SELECT id FROM staff WHERE active=1 AND (role='CRM' OR id=?) ORDER BY id",actor)
            data["history"]=rows("""SELECT h.customer,h.ref,o.placed,json_extract(o.receipt,'$.total') total,
                coalesce(sum((j.debit='Receivable')*j.amount-(j.credit='Receivable')*j.amount),0) due
                FROM history h JOIN orders o ON o.ref=h.ref JOIN event e ON e.subject=o.ref
                LEFT JOIN journal j ON j.source=e.seq GROUP BY h.ref""")
            data["decisions"]=rows("""SELECT seq,created,actor,json_extract(detail,'$.lead') lead,
                json_extract(detail,'$.choice') choice FROM event WHERE action='consent' ORDER BY seq DESC LIMIT 100""")
            data["stages"]=rows("""WITH latest AS (SELECT lead,stage,row_number() OVER(PARTITION BY lead ORDER BY source DESC) n FROM followup)
                SELECT coalesce(stage,'New') stage,count(*) total FROM lead l LEFT JOIN latest ON latest.lead=l.id AND n=1
                GROUP BY coalesce(stage,'New')""")
            data["activity"]=rows("SELECT * FROM followup ORDER BY source DESC LIMIT 100")
        elif section=="team":
            data["team_roles"]=team.REPORTS.keys()
            data["members"]=rows("SELECT id,role,active FROM staff WHERE id IN (SELECT staff FROM team_login)")
        elif section=="activity":
            data["alerts"]=rows("SELECT created,actor,action,substr(subject,10,instr(substr(subject,10),'/')-1) AS surface FROM event WHERE action IN ('denied','throttled') ORDER BY seq DESC LIMIT 20")
            data["audit"]=rows("SELECT seq,created,actor,action,subject FROM event WHERE instr(lower(action||subject),lower(?)) ORDER BY seq DESC LIMIT 150",q)
        return page_view(mode="workspace",section=section,title=sections[section],**data)

    @app.post("/admin/work/<section>/<command>")
    def run_command(section,command):
        actor=staff()
        if section not in sections or command not in operations.COMMANDS:
            abort(404)
        try:
            result=operations.execute(g.db,actor,command,{k:v.strip() for k,v in request.form.items() if k!="csrf"})
        except sqlite3.IntegrityError as exc:
            raise shop.Conflict("Check the document, linked records and open period.") from exc
        if command in ("draft","variant","configure"):
            selected=request.form.get("sku") if command=="configure" else result
            return redirect(url_for("workspace",section=section,edit=selected,_anchor="offer-"+selected),303)
        return redirect("/admin/"+section,303)

    @app.post("/admin/<command>")
    def manage(command):
        nonlocal active_owner
        staff()
        if command=="logout":
            fields()
            active_owner=None
            session.clear()
            return redirect("/admin" if login_check else "/",303)
        if command=="link":
            crm.link(g.db,session["staff"],*fields("lead","ref"))
        elif command=="order":
            shop.progress(g.db,session["staff"],*fields("ref","action","evidence"))
        elif command in ("price","publish"):
            sku,rev,value,reason = fields("sku","revision","value","reason")
            shop.edit(g.db,session["staff"],sku,number(rev),command,number(value),reason)
        else:
            abort(404)
        if command in ("price","publish") and request.args.get("view")=="catalogue":
            return redirect(url_for("workspace",section="catalogue",edit=sku,_anchor="offer-"+sku),303)
        return redirect("/admin",303)

    return app


if __name__ == "__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=5050)
    logging.getLogger("werkzeug").disabled = True
    parser.add_argument("--dev",action="store_true")
    args=parser.parse_args()
    storefront.development=args.dev
    port=args.port
    if port==5050:
        from local_admin import serve
        serve()
    else:
        create_app().run(host="127.0.0.1",port=port,debug=False)


