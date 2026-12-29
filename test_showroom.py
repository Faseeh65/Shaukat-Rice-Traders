from contextlib import closing
from io import BytesIO
from pathlib import Path
import re
import unittest
from app import create_app
import commerce
from fixture import fixture
import team


class Showroom(unittest.TestCase):
    def setUp(self):
        self.path=self.enterContext(fixture())
        self.db=self.enterContext(closing(commerce.connect(self.path)))
        self.app=create_app(self.path,"once")
        self.admin=self.app.test_client()
        self.admin.get("/admin")
        self.post(self.admin,"/admin",code="once")
        self.admin.get("/admin")
        self.assertEqual(self.post(self.admin,"/admin/install").status_code,303)
        self.buyer=self.app.test_client()

    def post(self,client,path,**values):
        with client.session_transaction() as sess:
            values["csrf"]=sess["csrf"]
        return client.post(path,data=values,headers={"Origin":"http://localhost"})

    def test_cards_cart_and_settings(self):
        self.post(self.admin,"/admin/install")
        self.assertEqual(self.db.execute("SELECT count(*) FROM listed_pack").fetchone()[0],16)
        self.assertEqual(self.buyer.get("/").text.count('class="product"'),4)
        self.assertEqual(self.buyer.get("/shop?dish=Pulao").text.count('class="product"'),1)
        sku=self.db.execute("SELECT sku FROM collection WHERE dish='Biryani' AND pack='5 kg'").fetchone()[0]
        self.post(self.buyer,"/cart/add",sku=sku,qty=2)
        self.assertIn("PKR 4600",self.buyer.get("/cart").text)
        response=self.post(self.buyer,"/review",area="Lahore",name="Demo",phone="00000000000",address="Demo street",revision=1)
        self.assertIn("PKR 4750",response.text)
        self.assertIn("Demo street",response.text)
        self.assertEqual(self.post(self.admin,"/admin/settings",revision=0,headline="Headline",accent="Second",
            intro="Intro",about="Demo",policies="Test").status_code,303)
        self.assertIn("Headline",self.buyer.get("/").text)

    def test_compression_is_limited_to_unfiltered_storefront_and_assets(self):
        import gzip
        headers={"Accept-Encoding":"gzip"}
        home=self.buyer.get("/",headers=headers)
        self.assertIn("Accept-Encoding",home.vary)
        self.assertEqual(home.headers["Content-Encoding"],"gzip")
        self.assertIn(b"<main",gzip.decompress(home.data))
        product=self.db.execute("SELECT product FROM collection LIMIT 1").fetchone()[0]
        for path in ("/shop","/rice/"+product):
            self.assertIn(b"<main",gzip.decompress(self.buyer.get(path,headers=headers).data))
        for path in ("/?q=test","/shop?q=test","/cart","/admin","/contact","/receipt"):
            self.assertNotIn("Content-Encoding",self.buyer.get(path,headers=headers).headers)

    def test_next_server_components_and_private_fields(self):
        home=self.buyer.get("/")
        shop=self.buyer.get("/shop")
        for response in (home,shop):
            self.assertEqual(response.status_code,200)
            self.assertIn('/_next/static/',response.text)
            self.assertIn('no-store',response.headers['Cache-Control'])
            self.assertIn('noindex',response.headers['X-Robots-Tag'])
            self.assertNotIn("RICE_RENDER_KEY",response.text)
            self.assertNotIn("x-view",response.text)
            self.assertNotIn("owner-test",response.text)
            self.assertNotIn('on_hand',response.text)
            self.assertNotIn('SELECT ',response.text)
            self.assertIn('<a class="row"',response.text)
        self.assertNotEqual(home.headers['Content-Security-Policy'],shop.headers['Content-Security-Policy'])
        html=shop.text.split("</main>")[0]
        self.assertEqual(len(re.findall('<img [^>]*fetchpriority="high"',html,re.I)),2)
        self.assertIn('loading="lazy"',html)
        self.assertNotIn('<script>unsafe',self.buyer.get('/shop',query_string={'q':'<script>unsafe'}).text)
        self.assertEqual(self.buyer.get('/view').status_code,404)

    def sample_cart(self):
        self.buyer.get("/")
        sku=self.db.execute("SELECT sku FROM collection WHERE dish='Biryani' AND pack='5 kg'").fetchone()[0]
        self.assertEqual(self.post(self.buyer,"/cart/add",sku=sku,qty=2).status_code,303)
        return sku,dict(area="Lahore",name="Sample buyer",phone="00000000000",address="Test lane",revision=1)

    def quote(self,form):
        result=self.post(self.buyer,"/review",**form)
        self.assertEqual(result.status_code,200)
        keys=dict(re.findall('name="(intent|attempt)" value="([^"]+)"',result.text))
        self.assertEqual(len(keys),2)
        return keys

    def test_newest_review_and_committed_replay(self):
        sku,form=self.sample_cart()
        first=self.quote(form)
        second=self.quote(dict(form,address="Replacement lane"))
        self.assertEqual(self.post(self.buyer,"/place",**first).status_code,409)
        self.assertEqual(self.db.execute("SELECT count(*) FROM orders").fetchone()[0],0)
        self.assertEqual(self.post(self.buyer,"/place",**second).status_code,303)
        self.post(self.buyer,"/cart/add",sku=sku,qty=1)
        self.quote(dict(form,revision=3))
        self.assertEqual(self.post(self.buyer,"/place",**second).status_code,303)
        self.assertIn("Replacement lane",self.buyer.get("/receipt").text)
        self.assertEqual(self.db.execute("SELECT count(*) FROM orders").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT qty FROM cart").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT sum(units) FROM allocation").fetchone()[0],10)

    def test_changes_require_fresh_review(self):
        sku,form=self.sample_cart()
        keys=self.quote(form)
        rev=self.db.execute("SELECT revision FROM offer WHERE sku=?",(sku,)).fetchone()[0]
        commerce.edit(self.db,"owner-test",sku,rev,"price",2400,"Test price")
        self.db.execute("UPDATE delivery SET fee=200 WHERE area='Lahore'")
        stale=self.post(self.buyer,"/place",**keys)
        self.assertEqual(stale.status_code,409)
        self.assertIn("no-store",stale.headers["Cache-Control"])
        for label in ("Previously PKR 2300","PKR 2400 each","Delivery changed from 150 to 200",'value="Test lane"'):
            self.assertIn(label,stale.text)
        self.assertNotIn('id="place"',stale.text)
        self.assertEqual(self.db.execute("SELECT count(*) FROM allocation").fetchone()[0],0)
        updated=self.quote(form)
        self.assertNotEqual(keys,updated)
        self.assertEqual(self.post(self.buyer,"/place",**updated).status_code,303)
        self.assertIn("PKR 5000",self.buyer.get("/receipt").text)

    def test_cart_revision_and_safe_correction(self):
        sku,form=self.sample_cart()
        self.post(self.buyer,"/cart/set",sku=sku,qty=1,revision=1)
        stale=self.post(self.buyer,"/review",**form)
        self.assertEqual(stale.status_code,409)
        self.assertIn("changed in another tab",stale.text)
        self.assertIn('value="Test lane"',stale.text)
        invalid=self.post(self.buyer,"/review",**dict(form,revision=2,name="A & B",phone="123"))
        self.assertEqual(invalid.status_code,409)
        self.assertIn('value="A &amp; B"',invalid.text)
        self.assertEqual(self.db.execute("SELECT count(*) FROM intent").fetchone()[0],0)
        self.assertEqual(self.post(self.buyer,"/review",**dict(form,revision=2,fee=0)).status_code,400)

    def test_expiry_area_and_withdrawal(self):
        sku,form=self.sample_cart()
        keys=self.quote(form)
        self.db.execute("UPDATE intent SET expires=0")
        expired=self.post(self.buyer,"/place",**keys)
        self.assertEqual(expired.status_code,409)
        self.assertIn("review has expired",expired.text)
        self.assertIn('value="Test lane"',expired.text)
        keys=self.quote(form)
        self.db.execute("UPDATE delivery SET enabled=0 WHERE area='Lahore'")
        blocked=self.post(self.buyer,"/place",**keys)
        self.assertEqual(blocked.status_code,409)
        self.assertIn("Choose another area",blocked.text)
        keys=self.quote(dict(form,area="Karachi"))
        rev=self.db.execute("SELECT revision FROM offer WHERE sku=?",(sku,)).fetchone()[0]
        commerce.edit(self.db,"owner-test",sku,rev,"publish",0,"Test withdrawal")
        blocked=self.post(self.buyer,"/place",**keys)
        self.assertEqual(blocked.status_code,409)
        self.assertIn("Remove item",blocked.text)
        self.assertNotIn('action="/review"',blocked.text)
        self.assertNotIn("Royal Basmati",blocked.text)
        self.assertEqual(self.db.execute("SELECT count(*) FROM orders").fetchone()[0],0)

    def test_photo_lifecycle(self):
        product,asset=self.db.execute("SELECT product,asset FROM presentation LIMIT 1").fetchone()
        data=dict(product=product,description="Sample",dish="Pulao",tip="Sample tip",revision=1)
        path="/admin/profile"
        self.assertEqual(self.buyer.get("/photo/"+asset).status_code,200)
        self.assertFalse(self.buyer.get("/photo/"+asset).headers.get("Set-Cookie"))
        self.assertEqual(self.buyer.get("/photo/"+asset+"?size=card").status_code,200)
        self.assertEqual(self.buyer.get("/photo/"+asset+"?size=other").status_code,404)
        self.buyer.get("/shop")
        self.assertEqual(self.post(self.buyer,path,**data,action="remove").status_code,403)
        self.assertEqual(self.post(self.admin,path,**data,action="replace",photo=(BytesIO(b"no"),"a.png")).status_code,409)
        image=BytesIO(Path("demo_art/1.webp").read_bytes())
        self.assertEqual(self.post(self.admin,path,**data,action="replace",photo=(image,"new.webp")).status_code,303)
        self.assertEqual(self.buyer.get("/photo/"+asset).status_code,404)
        self.assertEqual(self.buyer.get("/photo/"+asset+"?size=card").status_code,404)
        data["revision"]=2
        asset=self.db.execute("SELECT asset FROM presentation WHERE product=?",(product,)).fetchone()[0]
        self.assertEqual(self.buyer.get("/photo/"+asset).mimetype,"image/webp")
        self.post(self.admin,path,**data,action="remove")
        self.assertEqual(self.buyer.get("/photo/"+asset).status_code,404)
        self.assertEqual(self.buyer.get("/photo/"+asset+"?size=card").status_code,404)

    def test_team(self):
        for index,role in enumerate(team.REPORTS):
            member=f"person{index}"
            code=team.manage(self.db,"owner-test",member,role,"issue")
            user=self.app.test_client()
            user.get("/team")
            self.assertEqual(self.post(user,"/team",code=code).status_code,303)
            self.assertEqual(user.get("/team").status_code,200)
            self.assertEqual(user.get("/admin/catalogue").status_code,403)
            self.assertEqual(self.post(user,"/admin/price",sku="A",revision=3,reason="test",value=1).status_code,403)
            team.manage(self.db,"owner-test",member,role,"disable")
            self.assertEqual(user.get("/team").status_code,401)

    def test_private_contact(self):
        self.buyer.get("/contact")
        form=dict(key=commerce.token(),sender="Example",message="Test note 031",topic="Delivery",purpose="contact")
        for __ in range(2):
            self.assertEqual(self.post(self.buyer,"/enquiry",**form).status_code,200)
        self.assertEqual(self.db.execute("SELECT count(*) FROM lead").fetchone()[0],1)
        self.assertIn(form["message"],self.admin.get("/admin/customers").text)
        self.assertNotIn(form["message"],self.buyer.get("/").text)

