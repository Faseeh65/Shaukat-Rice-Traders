import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from app import create_app
import commerce as c
import local_admin
import operations


class Training(unittest.TestCase):
    def setUp(self):
        folder=self.enterContext(TemporaryDirectory(prefix="training-check-"))
        self.path=Path(folder)/"training.sqlite"
        local_admin.prepare(self.path)
        self.db=self.enterContext(closing(c.connect(self.path)))
        self.auth=self.enterContext(patch("local_admin.authenticate",return_value="test-uid"))
        self.client=create_app(self.path,login_check=self.auth).test_client()
        self.credentials={"email":"owner@example.test","password":" test password "}

    def post(self,path,**form):
        with self.client.session_transaction() as session:
            form["csrf"]=session["csrf"]
        return self.client.post(path,data=form,headers={"Origin":"http://localhost"})

    def test_restart_and_access(self):
        self.assertEqual(self.client.get("/admin").status_code,401)
        self.assertEqual(self.post("/admin",code="old").status_code,403)
        self.auth.assert_not_called()
        self.auth.return_value=None
        self.assertEqual(self.post("/admin",**self.credentials).status_code,403)
        self.auth.return_value="test-uid"
        self.assertEqual(self.post("/admin",**self.credentials).status_code,303)
        self.auth.assert_called_with("owner@example.test"," test password ")
        self.assertEqual(self.post("/admin/price",sku="A",revision=2,value=125,reason="test").status_code,303)
        self.client.get("/admin")
        self.assertEqual(self.post("/admin/logout").status_code,303)
        local_admin.prepare(self.path)
        self.assertEqual(self.client.get("/admin").status_code,401)
        self.assertEqual(self.db.execute("SELECT price FROM offer WHERE sku='A'").fetchone()[0],125)
        self.assertEqual(self.db.execute("SELECT count(*) FROM offer").fetchone()[0],2)
        self.post("/admin",**self.credentials)
        with patch("commerce.now",return_value=c.now()+901):
            self.assertEqual(self.client.get("/admin").status_code,401)

    def test_owner_password_change(self):
        self.client.get("/admin")
        self.post("/admin",**self.credentials)
        self.assertIn("Change password",self.client.get("/admin").text)
        new="a different test password"
        form=dict(email=self.credentials["email"],current=self.credentials["password"],password=new,confirm=new)
        self.assertEqual(self.post("/admin/password",**form).status_code,303)
        self.auth.assert_called_with(form["email"],form["current"],owner="test-uid",new_password=new)
        self.assertEqual(self.client.get("/admin").status_code,401)
        self.assertEqual(self.client.get("/admin/reports").status_code,403)

    def test_private_and_published_packs(self):
        actor="owner-test"
        fields=dict(sku="A",revision="2",pack="Fixture pack C",pool="P",units="200")
        sku=operations.execute(self.db,actor,"variant",fields)
        with self.assertRaises(c.Conflict):
            operations.execute(self.db,actor,"variant",fields)
        url="/rice/A?option="+sku
        self.assertEqual(self.client.get(url).status_code,404)
        self.assertNotIn("Fixture pack C",self.client.get("/rice/A").text)
        c.edit(self.db,actor,sku,0,"price",35,"test")
        c.edit(self.db,actor,sku,1,"publish",1,"test")
        self.assertIn("2 packs",self.client.get("/shop").text)
        self.assertIn("Fixture pack C · TEST 35",self.client.get(url).text)
        self.assertEqual(self.client.get("/rice/B?option="+sku).status_code,404)
        self.assertEqual(self.post("/cart/add",sku=sku,qty=2).status_code,303)
        self.assertIn("TEST 70",self.client.get("/cart").text)
        c.edit(self.db,actor,sku,2,"publish",0,"test")
        self.assertEqual(self.client.get(url).status_code,404)
        self.assertEqual(self.post("/review",area="Test area",revision=1).status_code,409)

    def test_unknown_database(self):
        other=self.path.with_name("other.sqlite")
        with closing(c.connect(other)) as db:
            db.execute("CREATE TABLE sentinel(value)")
        with self.assertRaises(RuntimeError):
            local_admin.prepare(other)


    def test_workspace_mismatch_and_recovery(self):
        from fixture import fixture
        with fixture() as demo_path:
            demo=create_app(demo_path,"demo-only",demo_port=5053).test_client()
            other=create_app(demo_path,"other-demo",demo_port=5054).test_client()
            home=self.client.get("/admin")
            self.assertEqual(home.headers["X-Rice-Workspace"],"supabase-owner")
            self.assertIn('name="email"',home.text)
            self.assertIn('name="password"',home.text)
            self.assertNotIn('name="code"',home.text)
            self.assertIn("Temporary demo access",demo.get("/admin").text)
            other.get("/admin")
            self.assertTrue(demo.get_cookie("demo_5053"))
            self.assertTrue(other.get_cookie("demo_5054"))
            self.assertTrue(self.client.get_cookie("training_session"))
            current="not-a-demo-code"
            with demo.session_transaction() as session:
                csrf=session["csrf"]
            response=demo.post("/admin",data=dict(csrf=csrf,code=current),headers={"Origin":"http://localhost"})
            self.assertEqual(response.status_code,403)
            self.assertIn(local_admin.SIGN_IN,response.text)
            self.assertIn('role="alert"',response.text)
            self.assertNotIn(current,response.text)
            self.assertEqual(demo.get("/admin/reports").status_code,403)
            self.assertEqual(self.post("/admin",code="demo-only").status_code,403)
            self.assertEqual(self.post("/admin",**self.credentials).status_code,303)
            self.assertIn("Operations",self.client.get("/admin").text)
            self.assertEqual(demo.post("/admin",data=dict(csrf=csrf,code="demo-only"),
                headers={"Origin":"http://localhost"}).status_code,303)

    def test_missing_session_requires_reload(self):
        denied=self.client.post("/admin",data=self.credentials,headers={"Origin":"http://localhost"})
        self.assertEqual(denied.status_code,403)
        self.assertIn("Reload sign-in",denied.text)
        self.assertNotIn(self.credentials["password"],denied.text)
        self.client.get("/admin")
        self.assertEqual(self.post("/admin",**self.credentials).status_code,303)

    def test_launcher_opens_only_training_url(self):
        with patch.object(local_admin,"STORE",self.path), patch("webbrowser.open") as launch, patch("builtins.print"):
            local_admin.show_login(open_browser=True)
            launch.assert_called_once_with("http://127.0.0.1:5051/admin")

