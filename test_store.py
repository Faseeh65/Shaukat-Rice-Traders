from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import Barrier
import re
import sqlite3
import unittest
from app import create_app
import commerce as s
import crm
from fixture import fixture

OWNER = "owner-test"
AREA = "Test area"


class Store(unittest.TestCase):
    def setUp(self):
        self.path = self.enterContext(fixture())
        self.db = self.enterContext(closing(s.connect(self.path)))
        self.sql = self.db.execute

    def buyer(self, name="guest", sku="A"):
        self.sql("INSERT INTO guest(id,expires) VALUES(?,?)",(name,s.now()+5000))
        s.change_cart(self.db,name,sku,1)
        return (name,*s.review(self.db,name,AREA)[:2])

    def counts(self):
        return [self.sql(f"SELECT count(*) FROM {table}").fetchone()[0]
                for table in ("orders","allocation","event","journal")]

    def balance(self):
        return tuple(self.sql("SELECT on_hand,reserved FROM balance").fetchone())

    def mutate(self, change, intent):
        if change=="price":
            s.edit(self.db,OWNER,"A",2,"price",123,"test")
        elif change=="expiry":
            self.sql("UPDATE intent SET expires=0 WHERE id=?",(intent,))
        elif change=="stock":
            s.place(self.db,*self.buyer("second","B"))
        elif change=="withdraw":
            rev=self.sql("SELECT revision FROM offer WHERE sku='A'").fetchone()[0]
            s.edit(self.db,OWNER,"A",rev,"publish",0,"test")
        else:
            self.sql({"fee":"UPDATE delivery SET fee=1","area":"UPDATE delivery SET area='Other'",
                      "cod":"UPDATE delivery SET enabled=0","terms":"UPDATE delivery SET terms='v2'",
                      "overlap":"INSERT INTO delivery SELECT * FROM delivery"}[change])

    def test_A_committed(self):
        for case in ("price","expiry","stock","withdraw","combined"):
            with self.subTest(case=case), fixture() as path, closing(s.connect(path)) as db:
                self.db,self.sql=db,db.execute
                args=self.buyer(sku="B")
                ref=s.place(db,*args)
                for change in (["price","expiry","stock","withdraw"] if case=="combined" else [case]):
                    if change in ("price","withdraw"):
                        rev=self.sql("SELECT revision FROM offer WHERE sku='B'").fetchone()[0]
                        s.edit(db,OWNER,"B",rev,"price" if change=="price" else "publish",
                               132 if change=="price" else 0,"test")
                    else:
                        self.mutate(change,args[1])
                before=self.counts(),self.balance()
                self.assertEqual(s.place(db,*args),ref)
                self.assertEqual(before,(self.counts(),self.balance()))
                self.assertIn('"total": 100',self.sql("SELECT receipt FROM orders WHERE ref=?",(ref,)).fetchone()[0])
                with self.assertRaises(PermissionError):
                    s.place(db,args[0],args[1],"different")
                with self.assertRaises(PermissionError):
                    s.place(db,"different",*args[1:])
                self.sql("UPDATE guest SET expires=0 WHERE id='guest'")
                with self.assertRaises(PermissionError):
                    s.place(db,*args)

    def test_B_fresh(self):
        for case in ("price","expiry","stock","withdraw","fee","area","cod","terms","overlap"):
            with self.subTest(case=case), fixture() as path, closing(s.connect(path)) as db:
                self.db,self.sql=db,db.execute
                args=self.buyer()
                self.mutate(case,args[1])
                before=self.counts(),self.balance()
                with self.assertRaises(s.Conflict):
                    s.place(db,*args)
                self.assertEqual(before,(self.counts(),self.balance()))

    def race(self,pairs):
        barrier=Barrier(2)
        def call(args):
            with closing(s.connect(self.path)) as db:
                barrier.wait(timeout=5)
                try:
                    return s.place(db,*args)
                except s.Conflict:
                    return None
        with ThreadPoolExecutor(2) as workers:
            return list(workers.map(call,pairs))

    def test_last_unit(self):
        results=self.race([self.buyer("one"),self.buyer("two")])
        self.assertEqual(results.count(None),1)
        self.assertEqual(self.balance(),(1000,600))
        ref=next(filter(bool,results))
        s.progress(self.db,OWNER,ref,"dispatch","test")
        self.assertEqual(self.balance(),(400,0))

    def test_duplicate(self):
        args=self.buyer()
        a,b=self.race([args,args])
        self.assertTrue(a)
        self.assertEqual(a,b)
        self.assertEqual(self.counts()[:2],[1,1])

    def test_review_replacement_rollback(self):
        original=self.buyer()
        self.sql("""CREATE TRIGGER fail_quote BEFORE INSERT ON intent
                    BEGIN SELECT RAISE(ABORT,'test'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            s.review(self.db,"guest",AREA,expected=1)
        self.assertEqual(self.sql("SELECT count(*) FROM intent").fetchone()[0],1)
        self.assertTrue(s.place(self.db,*original))
        self.assertEqual(self.counts()[:2],[1,1])

    def test_concurrent_reviews(self):
        initial=self.buyer()
        barrier=Barrier(2)
        def review(address):
            with closing(s.connect(self.path)) as db:
                barrier.wait(timeout=5)
                intent,attempt,_=s.review(db,"guest",AREA,{"address":address},expected=1)
                return "guest",intent,attempt
        with ThreadPoolExecutor(2) as workers:
            reviews=list(workers.map(review,["Earlier street","Other street"]))
        with self.assertRaises(s.Conflict):
            s.place(self.db,*initial)
        self.assertEqual(self.race(reviews).count(None),1)
        self.assertEqual(self.counts()[:2],[1,1])
        self.assertEqual(self.balance(),(1000,600))

    def test_expired_receipt_does_not_reopen_sale(self):
        original=self.buyer()
        ref=s.place(self.db,*original)
        from unittest.mock import patch
        with patch("commerce.now",return_value=s.now()+3601):
            with self.assertRaises(PermissionError):
                s.place(self.db,*original)
            self.assertEqual(self.sql("SELECT ref FROM orders").fetchone()[0],ref)
            self.assertEqual(self.counts()[:2],[1,1])

    def test_aggregate_and_newer_edits(self):
        args=self.buyer()
        s.change_cart(self.db,"guest","B",1)
        with self.assertRaises(s.Conflict):
            s.review(self.db,"guest",AREA)
        s.change_cart(self.db,"guest","B",0)
        with self.assertRaises(s.Conflict):
            s.place(self.db,*args)
        self.assertEqual(self.counts()[:2],[0,0])
        self.assertEqual(self.sql("SELECT qty FROM cart").fetchone()[0],1)

    def test_failure_rollback(self):
        args=self.buyer()
        self.sql("""CREATE TRIGGER inject BEFORE INSERT ON event
                    BEGIN SELECT RAISE(ABORT,'test'); END""")
        with self.assertRaises(sqlite3.IntegrityError):
            s.place(self.db,*args)
        self.assertEqual(self.counts()[:2],[0,0])
        self.assertEqual(self.balance(),(1000,0))

    def test_price_authority(self):
        with self.assertRaises(PermissionError):
            s.edit(self.db,"editor-test","A",2,"price",5,"test")
        with self.assertRaises(s.Conflict):
            s.edit(self.db,OWNER,"A",1,"price",5,"test")
        self.sql("UPDATE staff SET active=0")
        with self.assertRaises(PermissionError):
            s.edit(self.db,OWNER,"A",2,"price",5,"test")

    def test_delivery_return(self):
        ref=s.place(self.db,*self.buyer())
        with self.assertRaises(s.Conflict):
            s.progress(self.db,OWNER,ref,"settle","test")
        for action in ("dispatch","deliver","collect","settle","return","inspect","refund","restock"):
            s.progress(self.db,OWNER,ref,action,"test")
            with self.assertRaises(s.Conflict):
                s.progress(self.db,OWNER,ref,action,"test")
        self.assertEqual(self.balance(),(1000,0))
        self.assertEqual(self.counts()[-1],5)
        for account in ("Cash","Collector","Receivable","Refund due"):
            self.assertEqual(self.sql("SELECT sum(amount*((debit=?)-(credit=?))) FROM journal",
                                      (account,account)).fetchone()[0],0)
        with self.assertRaises(sqlite3.IntegrityError):
            self.sql("UPDATE journal SET amount=5")

    def test_failure_and_cancel(self):
        for i,chain in enumerate([["cancel"],["dispatch","fail","receive","damage"]]):
            ref=s.place(self.db,*self.buyer(str(i)))
            for action in chain:
                s.progress(self.db,OWNER,ref,action,"test")
        self.assertEqual(self.balance(),(400,0))
        self.assertEqual(self.counts()[-1],0)

    def test_crm_scope_and_retry(self):
        args=self.buyer()
        key=s.token()
        for _ in range(2):
            crm.enquire(self.db,"guest",key,"Delivery")
        leads=crm.queue(self.db,OWNER)
        self.assertEqual(len(leads),1)
        lead=leads[0]["id"]
        ref=s.place(self.db,*args)
        with self.assertRaises(PermissionError):
            crm.link(self.db,"editor-test",lead,ref)
        customer=crm.link(self.db,OWNER,lead,ref)
        crm.note(self.db,OWNER,lead,None,"lead only")
        crm.note(self.db,OWNER,None,customer,"customer only")
        with self.assertRaises(s.Conflict):
            crm.note(self.db,OWNER,None,None,"neither")
        with self.assertRaises(PermissionError):
            crm.note(self.db,OWNER,lead,"missing","unknown")
        self.assertEqual(self.sql("SELECT count(*) FROM activity WHERE lead=? OR customer=?",
                                  (lead,customer)).fetchone()[0],3)
        s.progress(self.db,OWNER,ref,"dispatch","test")
        self.assertEqual(self.balance(),(400,0))

    def test_preview(self):
        client=create_app().test_client()
        for route in ("/","/shop","/cart","/delivery","/policies","/contact","/about","/wholesale"):
            response=client.get(route)
            self.assertEqual(response.status_code,200)
            self.assertIn("noindex",response.headers["X-Robots-Tag"])
            self.assertNotIn(b"Fixture",response.data)
            self.assertNotIn(b"wa.me",response.data)
        for route in ("/rice/A","/admin","/receipt","/shop?page=-1"):
            self.assertEqual(client.get(route).status_code,404)

    def test_http(self):
        app=create_app(self.path,"once")
        client=app.test_client()
        client.get("/")
        with client.session_transaction() as session:
            csrf=session["csrf"]
        def post(url,**kwargs):
            return client.post(url,data=dict(csrf=csrf,**kwargs),headers={"Origin":"http://localhost"})
        self.assertEqual(client.post("/review").status_code,403)
        self.assertEqual(post("/cart/add",sku="A",qty=1,price=0).status_code,400)
        self.assertEqual(post("/cart/add",sku="A",qty=1).status_code,303)
        review=post("/review",area=AREA,revision=1)
        fields=dict(re.findall('name="(intent|attempt)" value="([^"]+)"',review.text))
        self.assertEqual(post("/place",**fields).status_code,303)
        s.edit(self.db,OWNER,"A",2,"publish",0,"test")
        self.assertEqual(client.get("/rice/A").status_code,404)
        self.assertEqual(post("/place",**fields).status_code,303)
        self.assertIn("Fixture A",client.get("/receipt").text)
        self.assertEqual(app.test_client().get("/receipt").status_code,404)
        self.assertEqual(client.get("/admin").status_code,401)
        self.assertEqual(post("/admin",code="once").status_code,303)
        self.assertIn("Reserved 600",client.get("/admin").text)
        self.sql("UPDATE staff SET active=0")
        self.assertEqual(client.get("/admin").status_code,403)

