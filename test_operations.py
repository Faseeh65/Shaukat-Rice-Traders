from contextlib import closing
import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from datetime import datetime,timezone
from fixture import fixture
from app import create_app
import operations as ops
import commerce as c
import crm
import bulk
import rehearsal
from cryptography.fernet import Fernet, InvalidToken
from time import perf_counter

OWNER="owner-test"


class Operations(unittest.TestCase):
    def setUp(self):
        self.path=self.enterContext(fixture())
        self.db=self.enterContext(closing(c.connect(self.path)))
        self.sql=self.db.execute

    def act(self,command,**fields):
        return ops.execute(self.db,OWNER,command,{k:str(v) for k,v in fields.items()})

    def scalar(self,query):
        return self.sql(query).fetchone()[0]

    def order(self):
        self.sql("INSERT INTO guest(id,expires) VALUES('G',?)",(c.now()+7200,))
        c.change_cart(self.db,"G","A",1)
        return ("G",*c.review(self.db,"G","Test area")[:2])

    def bill(self):
        self.act("supplier",document="S",name="Test supplier")
        self.act("purchase",document="P1",supplier="S",pool="P",units=12,cost=10)
        source=self.act("receive",document="R1",purchase="P1",accepted=10,rejected=2)
        self.assertEqual(self.scalar("SELECT remaining FROM supply"),2)
        self.assertEqual(self.scalar("SELECT on_hand FROM balance"),1010)
        for supplier,amount in (("S",120),("unknown",100)):
            with self.assertRaises(c.Conflict):
                self.act("invoice",document="I",receipt=source,supplier=supplier,amount=amount)
        bill=self.act("invoice",document="I",receipt=source,supplier="S",amount=100)
        with self.assertRaises(c.Conflict):
            self.act("invoice",document="I2",receipt=source,supplier="S",amount=100)
        return bill

    def test_partial_payment_and_return(self):
        bill=self.bill()
        self.act("pay",document="PAY",bill=bill,amount=70)
        self.assertEqual(self.scalar("SELECT due FROM payable"),30)
        for key,amount in (("PAY",1),("other",31)):
            with self.assertRaises(c.Conflict):
                self.act("pay",document=key,bill=bill,amount=amount)
        self.act("return",document="RET",bill=bill,units=3)
        self.assertEqual(self.scalar("SELECT due FROM payable"),0)
        self.assertEqual(self.scalar("SELECT on_hand FROM balance"),1007)
        balances={r["account"]:r["net"] for r in ops.statement(self.db,"9999-01-01")}
        self.assertEqual(balances,{"Cash":-70,"Goods received":0,"Inventory":70,"Payable":0})

    def test_partial_collector(self):
        ref=c.place(self.db,*self.order())
        for action in ("dispatch","deliver","collect"):
            c.progress(self.db,OWNER,ref,action,"test")
        def settle(doc,cash,fee=0):
            self.act("settlement",ref=ref,document=doc,cash=cash,fee=fee,reason="test")
        settle("A",60,5)
        self.assertEqual(self.scalar("SELECT due FROM collector"),35)
        for doc,amount in (("A",1),("B",36)):
            with self.assertRaises(c.Conflict):
                settle(doc,amount)
        with self.assertRaises(c.Conflict):
            c.progress(self.db,OWNER,ref,"settle","test")
        settle("B",30)
        self.assertEqual(self.scalar("SELECT due FROM collector"),5)
        settle("C",5)
        self.assertEqual(self.scalar("SELECT due FROM collector"),0)
        self.assertEqual(self.scalar("SELECT sum(cash) FROM settlement"),95)
        self.assertEqual(self.scalar("SELECT sum(fee) FROM settlement"),5)
        c.progress(self.db,OWNER,ref,"return","test")
        self.assertEqual(self.scalar("SELECT quarantine FROM balance"),600)

    def test_manual_race(self):
        args=self.order()
        barrier=Barrier(2)
        def run(web):
            with closing(c.connect(self.path)) as db:
                barrier.wait(5)
                try:
                    if web:
                        c.place(db,*args)
                    else:
                        ops.execute(db,OWNER,"counter",dict(document="POS",sku="A",revision="2",units="1"))
                    return True
                except c.Conflict:
                    return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(run,[True,False])),1)
        self.assertEqual(self.scalar("SELECT on_hand-reserved FROM balance"),400)

    def test_adjustment_and_rollback(self):
        c.place(self.db,*self.order())
        with self.assertRaises(c.Conflict):
            self.act("adjust",document="LOSS",pool="P",expected=1000,direction="loss",units=401,reason="test")
        self.sql("CREATE TRIGGER fail BEFORE INSERT ON journal BEGIN SELECT RAISE(ABORT,'injected'); END")
        with self.assertRaises(sqlite3.IntegrityError):
            self.bill()
        self.assertEqual(self.scalar("SELECT count(*) FROM movement"),0)
        self.assertEqual(self.scalar("SELECT count(*) FROM delivery_note"),0)

    def test_coverage_and_cart(self):
        args=self.order()
        self.act("coverage",area="Test area",revision=1,fee=20,terms="test",enabled=1)
        with self.assertRaises(c.Conflict):
            c.place(self.db,*args)
        with self.assertRaises(c.Conflict):
            c.change_cart(self.db,"G","A",0,expected=0)
        self.assertEqual(self.scalar("SELECT qty FROM cart"),1)

    def test_draft(self):
        sku=self.act("draft",name="Private test")
        with self.assertRaises(c.Conflict):
            c.edit(self.db,OWNER,sku,0,"publish",1,"test")
        self.act("configure",sku=sku,revision=0,name="Private test",pack="Test",pool="P",units=20)
        c.edit(self.db,OWNER,sku,1,"price",50,"test")
        self.assertFalse(self.sql(c.PUBLIC+" AND sku=?",(sku,)).fetchone())
        c.edit(self.db,OWNER,sku,2,"publish",1,"test")
        self.assertTrue(self.sql(c.PUBLIC+" AND sku=?",(sku,)).fetchone())
        self.act("archive",sku=sku,revision=3,reason="test")
        with self.assertRaises(c.Conflict):
            c.edit(self.db,OWNER,sku,4,"publish",1,"test")

    def test_staff_and_period(self):
        with self.assertRaises(PermissionError):
            ops.execute(self.db,"editor-test","draft",dict(name="test"))
        self.act("close",through=datetime.now(timezone.utc).date(),reason="test")
        with self.assertRaises(sqlite3.IntegrityError):
            self.act("expense",document="EXP",amount=50,account="Bank",reason="test")
        self.assertEqual(self.scalar("SELECT count(*) FROM event WHERE action='expense'"),0)

    def test_pages(self):
        self.bill()
        self.order()
        crm.enquire(self.db,"G",c.token(),"Delivery")
        lead=self.scalar("SELECT id FROM lead")
        self.act("follow",lead=lead,revision=0,stage="Discussion",due="2026-01-02",reason="test")
        with self.assertRaises(c.Conflict):
            self.act("follow",lead=lead,revision=0,stage="Won",due="",reason="stale")
        client=create_app(self.path,"once").test_client()
        self.assertEqual(client.get("/admin/trial.csv").status_code,403)
        with client.session_transaction() as sess:
            csrf=sess["csrf"]
        self.assertEqual(client.post("/admin",data=dict(code="once",csrf=csrf),
            headers={"Origin":"http://localhost"}).status_code,303)
        for section in ("catalogue","purchasing","accounts","reports","stock","customers","trial.csv"):
            response=client.get("/admin/"+section)
            self.assertEqual(response.status_code,200,section)
            self.assertIn("no-store",response.headers["Cache-Control"])
        self.sql("UPDATE staff SET active=0")
        self.assertEqual(client.get("/admin/trial.csv").status_code,403)

    def test_batch(self):
        for text in ("sku,price\nA,0","sku,price\nB,1\nB,2","sku,price,role\nB,500,owner"):
            with self.assertRaises(c.Conflict):
                bulk.preview(self.db,OWNER,text,"test")
        text="sku,price\nA,200\nB,300"
        batch=bulk.preview(self.db,OWNER,text,"test")
        with self.assertRaises(c.Conflict):
            bulk.apply(self.db,OWNER,batch["batch"],"wrong")
        c.edit(self.db,OWNER,"B",2,"price",150,"test")
        with self.assertRaises(c.Conflict):
            bulk.apply(self.db,OWNER,batch["batch"],batch["digest"])
        self.assertEqual(self.scalar("SELECT price FROM offer WHERE sku='A'"),100)
        batch=bulk.preview(self.db,OWNER,text,"test")
        args=(self.db,OWNER,batch["batch"],batch["digest"])
        self.sql("UPDATE staff SET active=0")
        with self.assertRaises(PermissionError):
            bulk.apply(*args)
        self.sql("UPDATE staff SET active=1")
        self.assertTrue(bulk.apply(*args))
        self.assertFalse(bulk.apply(*args))
        self.assertEqual(self.scalar("SELECT sum(price) FROM offer"),500)

    def test_logout_and_order_filter(self):
        c.place(self.db,*self.order())
        client=create_app(self.path,"once").test_client()
        client.get("/admin")
        def post(path,**values):
            with client.session_transaction() as state:
                values["csrf"]=state["csrf"]
            return client.post(path,data=values,headers={"Origin":"http://localhost"})
        self.assertEqual(post("/admin",code="once").status_code,303)
        self.assertIn("Orders (1)",client.get("/admin").text)
        self.assertIn("Orders (0)",client.get("/admin?day=2000-01-01").text)
        self.assertEqual(client.get("/admin?page=2").status_code,404)
        cookie=client.get_cookie("session")
        self.assertEqual(post("/admin/logout").status_code,303)
        client.set_cookie("session",cookie.value)
        self.assertEqual(client.get("/admin/reports").status_code,403)
        self.assertEqual(client.get("/admin/trial.csv").status_code,403)

    def test_cash_and_corrections(self):
        self.act("counter",document="C1",sku="A",revision=2,units=1)
        self.act("transfer",document="T1",account="Cash",amount=40,reason="fixture")
        voucher=self.act("expense",document="X1",account="Bank",amount=12,reason="fixture")
        before=self.scalar("SELECT count(*) FROM event")
        with self.assertRaises(c.Conflict):
            self.act("reverse",source=voucher,amount=13,reason="wrong")
        with self.assertRaises(c.Conflict):
            self.act("transfer",document="T2",account="Bank",amount=29,reason="over")
        self.assertEqual(before,self.scalar("SELECT count(*) FROM event"))
        self.act("reverse",source=voucher,amount=12,reason="duplicate bill")
        with self.assertRaises(c.Conflict):
            self.act("reverse",source=voucher,amount=12,reason="repeat")
        totals={r["account"]:r["net"] for r in ops.statement(self.db,"9999-12-31")}
        self.assertEqual((totals["Bank"],totals["Expenses"],sum(totals.values())),(40,0,0))

    def test_consent_history(self):
        self.order()
        crm.enquire(self.db,"G",c.token(),"Delivery")
        lead=self.scalar("SELECT id FROM lead")
        first=self.act("consent",lead=lead,revision=0,choice="Granted",reason="fixture")
        self.act("consent",lead=lead,revision=first,choice="Withdrawn",reason="fixture")
        with self.assertRaises(c.Conflict):
            self.act("consent",lead=lead,revision=first,choice="Granted",reason="stale")
        self.assertEqual(self.scalar("SELECT count(*) FROM activity"),2)
        self.assertEqual(self.scalar("SELECT json_extract(detail,'$.choice') FROM event WHERE action='consent' ORDER BY seq DESC LIMIT 1"),"Withdrawn")

    def test_connected_rehearsal(self):
        import showroom
        showroom.install(self.db,OWNER)
        sku=self.scalar("SELECT sku FROM collection WHERE position=1 AND pack='1 kg'")
        self.sql("INSERT INTO guest(id,expires) VALUES('buyer',?)",(c.now()+7200,))
        crm.enquire(self.db,"buyer",c.token(),"Delivery")
        lead=self.scalar("SELECT id FROM lead")
        c.change_cart(self.db,"buyer",sku,2)
        intent,attempt=c.review(self.db,"buyer","Lahore",{"name":"Demo","address":"Demo Street 12","phone":"00000000000"})[:2]
        ref=c.place(self.db,"buyer",intent,attempt)
        self.assertEqual(ref,c.place(self.db,"buyer",intent,attempt))
        party=crm.link(self.db,OWNER,lead,ref)
        self.assertEqual(self.scalar("SELECT reserved FROM balance WHERE id='Rice-1'"),2)
        for action in ("dispatch","deliver","collect","settle"):
            c.progress(self.db,OWNER,ref,action,"local synthetic evidence")
        self.assertEqual(self.scalar("SELECT on_hand FROM balance WHERE id='Rice-1'"),498)
        self.assertEqual(self.scalar("SELECT due FROM collector"),0)
        balances={r["account"]:r["net"] for r in ops.statement(self.db,"9999-12-31")}
        self.assertEqual((balances["Cash"],balances["Receivable"],sum(balances.values())),(1070,0,0))
        key=Fernet.generate_key()
        result=rehearsal.verify(rehearsal.snapshot(self.db,OWNER,key),key)
        self.assertEqual(result["history"],[(ref,party)])
        self.assertEqual(len(result["presentation"]),4)
        self.assertEqual(len(result["orders"]),1)
        self.assertEqual(len(result["journal"]),3)

    def test_restore(self):
        self.bill()
        ref=c.place(self.db,*self.order())
        for step in ("dispatch","deliver","collect","settle"):
            c.progress(self.db,OWNER,ref,step,"test")
        key=Fernet.generate_key()
        with self.assertRaises(PermissionError):
            rehearsal.snapshot(self.db,"editor-test",key)
        encrypted=rehearsal.snapshot(self.db,OWNER,key)
        with self.assertRaises(InvalidToken):
            rehearsal.verify(encrypted[10:],key)
        start=perf_counter()
        restored=rehearsal.verify(encrypted,key)
        print("Isolated restore and validation %.3fs"%(perf_counter()-start))
        for table,records in restored.items():
            self.assertEqual(records,[tuple(row) for row in self.sql(f"SELECT * FROM {table}")])

    def test_pagination(self):
        for n in range(5):
            sku=self.act("draft",name="Fixture test "+str(n))
            self.act("configure",sku=sku,revision=0,name="Fixture test "+str(n),pack="Test",pool="P",units=1)
            c.edit(self.db,OWNER,sku,1,"price",1,"test")
            c.edit(self.db,OWNER,sku,2,"publish",1,"test")
        client=create_app(self.path).test_client()
        self.assertEqual(client.get("/shop?page=1").location,"/shop")
        self.assertIn('rel="next"',client.get("/shop").text)
        self.assertIn('rel="prev"',client.get("/shop?page=2").text)
        self.assertEqual(client.get("/shop?page=3").status_code,404)

