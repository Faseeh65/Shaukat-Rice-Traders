"""Executable cases for AUDIT findings 1–9. All fixtures are private and disposable."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import Barrier
from datetime import datetime, timezone
import sqlite3
import unittest

from app import create_app
import commerce as c
import crm
from fixture import fixture
import operations as ops
import team

OWNER = "owner-test"


class Acceptance(unittest.TestCase):
    def setUp(self):
        self.path = self.enterContext(fixture())
        self.db = self.enterContext(closing(c.connect(self.path)))
        self.sql = self.db.execute

    def value(self, sql, *args):
        return self.sql(sql, args).fetchone()[0]

    def act(self, command, **data):
        return ops.execute(self.db, OWNER, command, {k:str(v) for k,v in data.items()})

    def order(self, guest="g", sku="A"):
        self.sql("INSERT INTO guest(id,expires) VALUES(?,?)",(guest,c.now()+7200))
        c.change_cart(self.db,guest,sku,1)
        return guest,*c.review(self.db,guest,"Test area")[:2]

    def advance(self, ref, *steps):
        for step in steps:
            c.progress(self.db,OWNER,ref,step,"test evidence")

    def race(self, first, second):
        start=Barrier(2)
        def run(fn):
            with closing(c.connect(self.path)) as conn:
                start.wait(timeout=10)
                try:
                    fn(conn)
                    return True
                except c.Conflict:
                    return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(run,[first,second])),1)

    def supply(self):
        self.act("supplier",document="S",name="Supplier")
        self.act("purchase",document="P",supplier="S",pool="P",units=10,cost=10)
        return self.act("receive",document="R",purchase="P",accepted=10,rejected=0)

    def bill(self):
        return self.act("invoice",document="I",receipt=self.supply(),supplier="S",amount=100)

    def controls(self):
        end="9999-01-01"
        balances={r["account"]:r["net"] for r in ops.statement(self.db,end)}
        self.assertEqual(sum(balances.values()),0)
        items=ops.open_items(self.db,end)
        for account,field in (("Supplier credit","credit"),("Payable","payable"),
                              ("Receivable","receivable"),("Collector","collector")):
            total=sum(r[field] for r in items)
            self.assertGreaterEqual(total,0)
            self.assertEqual(total,balances.get(account,0)*(-1 if field=="payable" else 1))
        self.assertEqual(sum(r["payable"] for r in items),self.value("SELECT coalesce(sum(due),0) FROM payable"))
        self.assertEqual(sum(r["collector"] for r in items),self.value("SELECT coalesce(sum(due),0) FROM collector"))
        self.assertEqual(sum(r["credit"] for r in items),self.value("SELECT coalesce(sum(credit),0) FROM payable"))
        self.assertFalse(ops.open_items(self.db,"2000-01-01"))
        return balances

    def test_T07_multiple_pools_rollback_at_each_write(self):
        self.sql("INSERT INTO pool VALUES ('Q',500)")
        self.sql("UPDATE offer SET pool='Q' WHERE sku='B'")
        self.order()
        c.change_cart(self.db,"g","B",1)
        pair=c.review(self.db,"g","Test area")[:2]
        baseline=self.value("SELECT count(*) FROM event")
        for op,table,condition in (("INSERT","orders","1"),("INSERT","allocation","NEW.pool='Q'"),
                                   ("INSERT","event","NEW.action='place'"),("DELETE","cart","1"),
                                   ("UPDATE","guest","1")):
            with self.subTest(table=table):
                self.sql(f"""CREATE TEMP TRIGGER stop AFTER {op} ON {table} WHEN {condition}
                             BEGIN SELECT RAISE(ABORT,'fixture'); END""")
                with self.assertRaises(sqlite3.IntegrityError):
                    c.place(self.db,"g",*pair)
                self.sql("DROP TRIGGER temp.stop")
                self.assertEqual(self.value("SELECT count(*) FROM event"),baseline)
                self.assertEqual(self.value("SELECT count(*) FROM cart"),2)
                for name in ("orders","allocation","settlement","journal"):
                    self.assertEqual(self.value(f"SELECT count(*) FROM {name}"),0)
        ref=c.place(self.db,"g",*pair)
        self.assertEqual(ref,c.place(self.db,"g",*pair))
        c.edit(self.db,OWNER,"A",2,"publish",0,"change pool")
        self.act("configure",sku="A",revision=3,name="Fixture A",pack="Test",pool="Q",units=2)
        self.advance(ref,"dispatch")
        self.assertEqual([tuple(r) for r in self.sql("SELECT id,on_hand,reserved,transit FROM balance ORDER BY id")],
                         [("P",400,0,600),("Q",0,0,500)])

    def test_T11_dispatch_cancel_and_inspector_races(self):
        ref=c.place(self.db,*self.order())
        def action(name):
            return lambda db:c.progress(db,OWNER,ref,name,"evidence")
        self.race(action("dispatch"),action("cancel"))
        if self.value("SELECT count(*) FROM event WHERE action='cancel'"):
            self.assertEqual(self.value("SELECT reserved FROM balance"),0)
            ref=c.place(self.db,*self.order("other"))
            self.advance(ref,"dispatch")
        self.advance(ref,"fail","receive")
        self.assertEqual(self.value("SELECT quarantine FROM balance"),600)
        with self.assertRaises(c.Conflict):
            self.advance(ref,"return")
        self.race(action("restock"),action("damage"))
        stock=self.sql("SELECT * FROM balance").fetchone()
        self.assertEqual(stock["on_hand"]+stock["damaged"],1000)
        self.assertEqual(stock["reserved"]+stock["transit"]+stock["quarantine"],0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql("UPDATE pool SET opening=5000")

    def test_T12_split_invoice_and_paid_return(self):
        receipt=self.supply()
        one=self.act("invoice",document="I1",receipt=receipt,supplier="S",amount=40)
        for amount in (15,70):
            with self.assertRaises(c.Conflict):
                self.act("invoice",document="I2",receipt=receipt,supplier="S",amount=amount)
        self.assertEqual(self.value("SELECT remaining FROM unmatched"),6)
        self.act("invoice",document="I2",receipt=receipt,supplier="S",amount=60)
        self.assertEqual(self.controls()["Goods received"],0)
        self.act("pay",document="PAY",bill=one,amount=30)
        self.act("return",document="RET",bill=one,units=3)
        self.assertEqual(self.controls()["Supplier credit"],20)
        self.assertEqual(self.value("SELECT on_hand FROM balance"),1007)
        with self.assertRaises(c.Conflict):
            self.act("return",document="EXCESS",bill=one,units=2)
        with self.assertRaises(c.Conflict):
            self.act("recover",document="REC",bill=one,amount=21,reason="test")
        self.act("recover",document="REC",bill=one,amount=20,reason="receipt")
        self.assertEqual(self.controls()["Cash"],-10)
        self.assertEqual(self.value("SELECT sum(credit) FROM payable"),0)

    def test_T14_payment_race_linked_reversal(self):
        bill=self.bill()
        def pay(doc):
            return lambda db:ops.execute(db,OWNER,"pay",dict(document=doc,bill=str(bill),amount="70"))
        self.race(pay("A"),pay("B"))
        self.assertEqual(self.controls()["Payable"],-30)
        payment=self.value("SELECT source FROM application")
        for amount in (69,71):
            with self.assertRaises(c.Conflict):
                self.act("unwind",source=payment,amount=amount,reason="wrong confirmation")
        self.act("unwind",source=payment,amount=70,reason="correction")
        with self.assertRaises(c.Conflict):
            self.act("unwind",source=payment,amount=70,reason="duplicate")
        self.assertEqual(self.controls()["Payable"],-100)
        self.assertEqual(self.controls()["Cash"],0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql("DELETE FROM correction")

    def test_T13_T15_collector_reopen_and_replace(self):
        ref=c.place(self.db,*self.order())
        self.advance(ref,"dispatch","deliver","collect")
        first=self.act("settlement",ref=ref,document="A",cash=60,fee=5,reason="fee")
        self.act("settlement",ref=ref,document="B",cash=35,fee=0,reason="receipt")
        self.act("unwind",source=first,amount=65,reason="statement corrected")
        self.assertEqual(self.controls()["Collector"],65)
        self.assertEqual(self.controls()["Collector fees"],0)
        self.assertEqual(self.value("SELECT action FROM order_timeline WHERE subject=? ORDER BY seq DESC",ref),"reopen")
        with self.assertRaises(c.Conflict):
            self.act("settlement",ref=ref,document="A",cash=65,fee=0,reason="reused")
        self.act("settlement",ref=ref,document="C",cash=65,fee=0,reason="replacement")
        self.assertEqual(self.controls()["Cash"],100)
        self.advance(ref,"return","inspect","refund","restock")
        self.assertEqual(self.controls()["Cash"],0)

    def test_T13_refund_before_settlement_and_direct_cash(self):
        ref=c.place(self.db,*self.order())
        self.advance(ref,"dispatch","deliver","collect","return","inspect","refund","restock")
        self.assertEqual(self.controls()["Collector"],100)
        self.act("settlement",ref=ref,document="ST",cash=100,fee=0,reason="later receipt")
        with self.assertRaises(c.Conflict):
            self.advance(ref,"return")
        direct=c.place(self.db,*self.order("other"))
        self.advance(direct,"dispatch","deliver","direct")
        self.assertEqual(self.controls()["Cash"],100)
        with self.assertRaises(c.Conflict):
            self.advance(direct,"collect")
        self.assertEqual(self.value("SELECT count(*) FROM collector"),1)

    def test_T15_journal_failure_rolls_back_correction_and_close(self):
        bill=self.bill()
        pay=self.act("pay",document="PAY",bill=bill,amount=70)
        self.sql("CREATE TEMP TRIGGER stop AFTER INSERT ON journal BEGIN SELECT RAISE(ABORT,'test'); END")
        for case in ("failure","locked"):
            with self.subTest(case=case),self.assertRaises(sqlite3.IntegrityError):
                self.act("unwind",source=pay,amount=70,reason="test")
            self.assertEqual(self.value("SELECT count(*) FROM correction"),0)
            self.assertEqual(self.controls()["Payable"],-30)
            if case=="failure":
                self.sql("DROP TRIGGER temp.stop")
                self.act("close",through=datetime.now(timezone.utc).date(),reason="test")

    def test_T09_enquiry_rollback_replay_and_abuse(self):
        self.order()
        key=c.token()
        self.sql("CREATE TEMP TRIGGER stop AFTER INSERT ON lead BEGIN SELECT RAISE(ABORT,'test'); END")
        with self.assertRaises(sqlite3.IntegrityError):
            crm.enquire(self.db,"g",key,"Delivery")
        self.assertEqual(self.value("SELECT count(*) FROM enquiry"),0)
        self.sql("DROP TRIGGER temp.stop")
        for k in (key,key,c.token(),c.token()):
            crm.enquire(self.db,"g",k,"Delivery")
        for bad in (key,c.token()):
            with self.assertRaises(c.Conflict):
                crm.enquire(self.db,"g",bad,"Availability")
        self.assertEqual(self.value("SELECT count(*) FROM lead"),3)

    def test_T18_reassign_and_revoke(self):
        self.order()
        crm.enquire(self.db,"g",c.token(),"Delivery","Private test","restricted","contact")
        lead=self.value("SELECT id FROM lead")
        app=create_app(self.path,"unused")
        def login(member):
            code=team.manage(self.db,OWNER,member,"CRM","issue")
            client=app.test_client()
            client.get("/team")
            with client.session_transaction() as sess:
                token=sess["csrf"]
            self.assertEqual(client.post("/team",data={"code":code,"csrf":token},
                headers={"Origin":"http://localhost"}).status_code,303)
            return client
        alice,bob=login("rep1"),login("rep2")
        initial=self.act("follow",lead=lead,revision=0,due="2026-12-29",stage="New",reason="test")
        assigned=self.act("assign",lead=lead,revision=initial,assignee="rep1",reason="test")
        self.assertIn(lead[:8],alice.get("/team").text)
        self.assertNotIn("restricted",alice.get("/team").text)
        self.assertNotIn(lead[:8],bob.get("/team").text)
        with self.assertRaises(c.Conflict):
            self.act("assign",lead=lead,revision=initial,assignee="rep2",reason="stale")
        moved=self.act("assign",lead=lead,revision=assigned,assignee="rep2",reason="test")
        self.assertNotIn(lead[:8],alice.get("/team").text)
        self.assertIn(lead[:8],bob.get("/team").text)
        self.assertEqual(bob.get("/admin/accounts").status_code,403)
        team.manage(self.db,OWNER,"rep2","CRM","disable")
        self.assertEqual(bob.get("/team").status_code,401)
        back=self.act("assign",lead=lead,revision=moved,assignee=OWNER,reason="test")
        self.act("follow",lead=lead,revision=back,stage="Won",due="",reason="test")
        self.assertEqual(self.value("SELECT count(*) FROM followup"),5)


    def test_T17_opening_preview_guard_and_atomicity(self):
        from opening_rehearsal import Opening
        from unittest.mock import patch
        store=Opening()
        self.addCleanup(store.close)
        today=datetime.now(timezone.utc).date().isoformat()
        totals={"Cash":30,"Bank":10,"Inventory":50,"Collector":20,
                "Receivable":15,"Payable":-25,"Opening equity":-100}
        lines=[dict(ref=f"TEST-{i}",account=a,amount=abs(n),units=5 if a=="Inventory" else 0)
               for i,(a,n) in enumerate(totals.items())]
        preview=store.preview(OWNER,today,lines,totals)
        for invalid in (lines+lines[:1],lines[:-1],lines+[dict(lines[0],ref="TEST-8",amount=-12)]):
            with self.assertRaises(c.Conflict):
                store.preview(OWNER,today,invalid,totals)
        with self.assertRaises(c.Conflict):
            store.apply(OWNER,"TEST-B",preview,today,lines[::-1],totals)
        with self.assertRaises(PermissionError):
            store.apply("worker","TEST-A",preview,today,lines,totals)
        with patch("commerce.now",return_value=c.now()+601),self.assertRaises(c.Conflict):
            store.apply(OWNER,"TEST-A",preview,today,lines,totals)
        store.db.execute("""CREATE TEMP TRIGGER fault AFTER INSERT ON journal WHEN NEW.debit='Collector'
                            BEGIN SELECT RAISE(ABORT,'interrupted'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            store.apply(OWNER,"TEST-A",preview,today,lines,totals)
        for table in ("pool","event","journal","opening_control"):
            self.assertEqual(store.db.execute("SELECT count(*) FROM "+table).fetchone()[0],0)
        store.db.execute("DROP TRIGGER temp.fault")
        self.assertEqual(store.apply(OWNER,"TEST-A",preview,today,lines,totals),totals)
        with self.assertRaises(c.Conflict):
            store.apply(OWNER,"TEST-B",preview,today,lines,totals)
        self.assertEqual(store.db.execute("SELECT sum(on_hand) FROM balance").fetchone()[0],5)
        self.assertEqual(store.db.execute("SELECT count(*) FROM journal").fetchone()[0],6)

    def test_T24_v5_upgrade_preserves_bills_and_rollback(self):
        from pathlib import Path
        with closing(c.connect(":memory:")) as db:
            for filename in ("schema.sql","migration_002.sql","migration_003.sql","migration_004.sql","migration_005.sql"):
                db.executescript(Path(__file__).with_name(filename).read_text(encoding="utf8"))
            db.execute("INSERT INTO pool VALUES('P',10)")
            db.execute("INSERT INTO supplier VALUES('S','Supplier')")
            db.execute("INSERT INTO purchase VALUES('PO','S','P',10,10)")
            for key in ("receive","invoice","pay"):
                c.event(db,OWNER,key+"/TEST",key,{})
            db.execute("INSERT INTO delivery_note VALUES(1,'PO',10,0)")
            db.execute("INSERT INTO invoice VALUES(2,1,100)")
            db.execute("INSERT INTO application VALUES(3,2,70,0)")
            before=tuple(db.execute("SELECT * FROM payable").fetchone())
            db.execute("CREATE TABLE correction(dummy TEXT)")
            with self.assertRaises(sqlite3.OperationalError):
                c.migrate(db)
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0],5)
            self.assertEqual(tuple(db.execute("SELECT * FROM payable").fetchone()),before)
            db.execute("ALTER TABLE correction RENAME TO simulated_conflict")
            c.migrate(db)
            c.migrate(db)
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0],6)
            self.assertEqual(tuple(db.execute("SELECT * FROM payable").fetchone()),before+(0,))
            self.assertFalse(db.execute("PRAGMA foreign_key_check").fetchall())
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute("UPDATE invoice SET amount=200")
            self.assertEqual(db.execute("SELECT remaining FROM unmatched").fetchone()[0],0)

    def test_T19_role_matrix_and_nested_fields(self):
        app=create_app(self.path,"unused")
        for index,role in enumerate(team.REPORTS):
            with self.subTest(role=role):
                member=f"rep{index}"
                code=team.manage(self.db,OWNER,member,role,"issue")
                user=app.test_client()
                user.get("/team")
                def post(path,**fields):
                    with user.session_transaction() as state:
                        fields["csrf"]=state["csrf"]
                    return user.post(path,data=fields,headers={"Origin":"http://localhost"})
                self.assertEqual(post("/team",code=code).status_code,303)
                self.assertIn(team.REPORTS[role][0],user.get("/team").text)
                for path in ("trial.csv","reports","team","customers","accounts","catalogue","stock"):
                    self.assertEqual(user.get("/admin/"+path).status_code,403)
                for path in ("price","publish","prices/preview","prices/apply","work/accounts/unwind",
                             "work/catalogue/variant","work/customers/assign","profile","settings","order"):
                    self.assertEqual(post("/admin/"+path,**{"sku":"A","offer[price]":"1"}).status_code,403)
                with self.assertRaises(PermissionError):
                    c.edit(self.db,member,"A",2,"price",1,"test")
                team.manage(self.db,OWNER,member,role,"disable")
                self.assertEqual(user.get("/team").status_code,401)
        self.assertEqual(self.value("SELECT price FROM offer WHERE sku='A'"),100)
        self.assertEqual(self.value("SELECT count(*) FROM journal"),0)
        self.assertEqual(self.value("SELECT count(*) FROM event WHERE action='trial-export'"),0)


    def test_T05_competing_prices_and_counter_parity(self):
        ref=c.place(self.db,*self.order("old","B"))
        def change(value):
            return lambda conn:c.edit(conn,OWNER,"B",2,"price",value,"test revision")
        self.race(change(121),change(122))
        current=self.value("SELECT price FROM listed_pack WHERE sku='B'")
        self.assertIn(current,(121,122))
        self.assertEqual(self.value("SELECT json_extract(receipt,'$.total') FROM orders WHERE ref=?",ref),100)
        self.act("counter",document="POS",sku="B",revision=3,units=1)
        self.assertEqual(self.value("SELECT amount FROM journal WHERE credit='Sales'"),current)
        self.assertEqual(self.value("SELECT actor FROM event WHERE subject='offer/B/2'"),OWNER)
        client=create_app(self.path).test_client()
        self.assertIn("Sold out",client.get("/rice/B").text)
        self.assertNotIn("Fixture B",client.get("/shop?stock=1").text)
        with self.assertRaises(c.Conflict):
            c.change_cart(self.db,"old","B",1,add=True)

    def test_T07A_committed_with_actual_media_revocation(self):
        import showroom
        showroom.install(self.db,OWNER)
        product,asset=self.sql("SELECT product,asset FROM presentation ORDER BY position").fetchone()
        self.sql("INSERT INTO guest(id,expires) VALUES('guest',?)",(c.now()+5000,))
        c.change_cart(self.db,"guest",product,1)
        request=("guest",*c.review(self.db,"guest","Lahore")[:2])
        ref=c.place(self.db,*request)
        client=create_app(self.path).test_client()
        for path in ("/photo/"+asset,"/photo/"+asset+"?size=card"):
            self.assertEqual(client.get(path).status_code,200)
        for row in self.sql("SELECT sku,revision FROM offer JOIN product_pack USING(sku) WHERE product=?",(product,)).fetchall():
            c.edit(self.db,OWNER,row["sku"],row["revision"],"publish",0,"withdraw")
        for path in ("/photo/"+asset,"/photo/"+asset+"?size=card","/rice/"+product):
            self.assertEqual(client.get(path).status_code,404)
        def state():
            return [[tuple(r) for r in self.sql("SELECT * FROM "+table)]
                    for table in ("orders","allocation","event","intent","journal","settlement","balance")]
        before=state()
        self.assertEqual(c.place(self.db,*request),ref)
        self.assertEqual(state(),before)
        self.assertEqual(client.get("/receipt").status_code,404)

    def test_T07B_invalid_fee_and_terms_preserve_cart(self):
        args=self.order()
        self.sql("UPDATE delivery SET terms=' '")
        with self.assertRaises(c.Conflict):
            c.place(self.db,*args)
        with self.assertRaises(c.Conflict):
            c.review(self.db,"g","Test area")
        self.assertEqual(self.value("SELECT count(*) FROM cart"),1)
        self.assertEqual(self.value("SELECT count(*) FROM orders"),0)
        self.assertEqual(self.value("SELECT reserved FROM balance"),0)

    def test_T18_shared_phone_keeps_identity_separate(self):
        parties=[]
        for guest in ("first","second"):
            self.sql("INSERT INTO guest(id,expires) VALUES(?,?)",(guest,c.now()+7200,))
            c.change_cart(self.db,guest,"B",1)
            intent,attempt,_=c.review(self.db,guest,"Test area",{"name":guest,"phone":"00000000000"})
            ref=c.place(self.db,guest,intent,attempt)
            crm.enquire(self.db,guest,c.token(),"Delivery")
            lead=self.value("SELECT l.id FROM lead l JOIN enquiry e ON e.id=l.enquiry WHERE e.guest=?",guest)
            if parties:
                with self.assertRaises(PermissionError):
                    crm.link(self.db,OWNER,parties[0][0],ref)
            parties.append((lead,crm.link(self.db,OWNER,lead,ref)))
        self.assertNotEqual(parties[0][1],parties[1][1])
        with self.assertRaises(PermissionError):
            crm.note(self.db,OWNER,parties[0][0],parties[1][1],"mixed identity")
        self.assertEqual(self.value("SELECT count(*) FROM activity"),2)

    def test_T22_offline_html_sitemap_and_offer_parity(self):
        import json
        import subprocess
        import xml.etree.ElementTree as xml
        from pathlib import Path
        import showroom
        showroom.install(self.db,OWNER)
        origin="https://store.test"
        client=create_app(self.path).test_client()
        listing=client.get("/shop").text
        groups={}
        for row in self.sql("SELECT product,sku,pack,name,price,available,asset FROM collection"):
            groups.setdefault(row["product"],[]).append(dict(row))
        script="""import {candidate} from './web/catalog.mts';
            import {readFileSync} from 'node:fs';
            console.log(JSON.stringify(candidate('https://store.test',JSON.parse(readFileSync(0,'utf8')))))"""
        result=subprocess.run(["node","--input-type=module","-e",script],cwd=Path(__file__).parent,
            input=json.dumps(list(groups.values())),capture_output=True,text=True,check=True)
        report=json.loads(result.stdout)
        urls=[n.text for n in xml.fromstring(report["sitemap"]).iterfind(".//{*}loc")]
        expected=[origin+"/",origin+"/shop"]+[origin+"/rice/"+k for k in groups]
        self.assertCountEqual(urls,expected)
        self.assertEqual(len(report["graphs"]),len(groups))
        for graph in report["graphs"]:
            path=graph["canonical"].removeprefix(origin)
            self.assertIn('href="'+path+'"',listing)
            variants=graph["schema"]["hasVariant"]
            rows=groups[graph["schema"]["productGroupID"]]
            self.assertEqual(len(variants),len(rows))
            for variant,row in zip(variants,rows):
                target=variant["url"].removeprefix(origin)
                self.assertEqual(target,path+"?option="+row["sku"])
                res=client.get(target)
                self.assertEqual(res.status_code,200)
                self.assertIn("noindex",res.headers["X-Robots-Tag"])
                self.assertEqual(variant["offers"]["price"],row["price"])
                self.assertIn(f'PKR {row["price"]:,}',res.text)
                self.assertIn(row["name"],res.text)
                self.assertNotIn("owner-test",res.text)
                self.assertNotIn("on_hand",res.text)


    def test_T09_contact_preview_is_inert(self):
        from urllib.parse import urlsplit,parse_qs
        number="10000000000"
        for destination,verified in ((None,True),(number,False)):
            self.assertIsNone(crm.contact_preview(destination,verified,"Availability"))
        url=urlsplit(crm.contact_preview(number,True,"Availability"))
        self.assertEqual((url.hostname,url.path),("whatsapp.test","/"+number))
        self.assertEqual(parse_qs(url.query),{"text":["Which rice packs are available?"]})
        with self.assertRaises(c.Conflict):
            crm.contact_preview(number,True,"Private note")
        self.assertEqual(self.value("SELECT count(*) FROM lead"),0)
        self.assertEqual(self.value("SELECT count(*) FROM enquiry"),0)

