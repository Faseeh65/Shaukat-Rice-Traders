from contextlib import closing
import gzip
import unittest
from unittest.mock import patch
import commerce
import storefront
from app import create_app
from fixture import fixture


class Controls(unittest.TestCase):
    def setUp(self):
        path=self.enterContext(fixture())
        self.db=self.enterContext(closing(commerce.connect(path)))
        self.client=create_app(path,"one-use").test_client()
        self.client.get("/admin")

    def login(self,code):
        with self.client.session_transaction() as state:
            token=state["csrf"]
        return self.client.post("/admin",data={"csrf":token,"code":code},headers={"Origin":"http://localhost"})

    def test_denial_limit_redaction_recovery(self):
        with patch("controls.time.monotonic",return_value=1000) as clock:
            for _ in range(8):
                self.assertEqual(self.login("private-attempt").status_code,403)
            for _ in range(2):
                res=self.login("one-use")
                self.assertEqual(res.status_code,429)
                self.assertIn("Retry-After",res.headers)
            clock.return_value=1061
            self.assertEqual(self.login("one-use").status_code,303)
        evidence=list(self.db.execute("SELECT subject,action,detail FROM event WHERE action IN ('denied','throttled')"))
        self.assertEqual(len(evidence),9)
        self.assertNotIn("private-attempt",str([tuple(r) for r in evidence]))
        self.assertIn("Recent access alerts",self.client.get("/admin/activity").text)
        self.assertEqual(self.client.get("/admin/trial.csv").status_code,200)
        self.assertEqual(self.db.execute("SELECT count(*) FROM event WHERE action='trial-export'").fetchone()[0],1)

    def test_routes_and_headers(self):
        self.assertEqual(self.client.get("/shop?utm_source=test&page=2").location,"/shop?page=2")
        self.assertEqual(self.client.get("/shop?page=1").status_code,308)
        for path in ("/shop?dish=invalid","/shop?page=0","/shop?page=999","/about?bad=1","/sitemap.xml"):
            self.assertEqual(self.client.get(path).status_code,404)
        self.assertEqual(self.client.get("/shop?q="+"a"*1100).status_code,414)
        for path in ("/admin","/cart","/receipt","/","/shop","/team","/admin/trial.csv"):
            res=self.client.get(path)
            self.assertIn("noindex",res.headers["X-Robots-Tag"])
            self.assertEqual(res.headers["X-Frame-Options"],"DENY")
            self.assertIn("no-store",res.headers["Cache-Control"])
            self.assertNotIn('rel="canonical"',res.text)
            self.assertNotIn('application/ld+json',res.text)
        self.assertEqual(self.client.get("/robots.txt").text,"User-agent: *\nAllow: /\n")

    def test_renderer_static_and_recovery(self):
        res=self.client.get("/shop")
        self.assertIn('class="row"',res.text)
        self.assertIn('Compare rice varieties',res.text)
        self.assertIsNotNone(storefront._worker)
        with self.assertLogs(level="ERROR"), patch("storefront.render",side_effect=OSError):
            unavailable=self.client.get("/shop")
            self.assertEqual(unavailable.status_code,503)
            self.assertEqual(unavailable.headers["Retry-After"],"30")
        self.assertEqual(self.client.get("/shop").status_code,200)
        with self.client.get("/static/site.css",headers={"Accept-Encoding":"gzip"}) as js:
            self.assertIn(b".hero",gzip.decompress(js.data))
            self.assertIn("Accept-Encoding",js.vary)

    def test_next_private_request_isolation(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        app=self.client.application
        barrier=Barrier(2)

        def shop(marker):
            user=app.test_client()
            barrier.wait(timeout=5)
            response=user.get("/shop",query_string={"q":marker})
            self.assertEqual(response.status_code,200)
            self.assertIn(marker,response.text)
            return response.text

        markers=["SyntheticEast","SyntheticWest"]
        with ThreadPoolExecutor(2) as workers:
            east,west=workers.map(shop,markers)
        self.assertNotIn(markers[0],west)
        self.assertNotIn(markers[1],east)

    def test_workspace_reads_only_selected_data(self):
        self.assertEqual(self.login("one-use").status_code,303)
        queries=[]
        connect=commerce.connect

        def traced(path):
            db=connect(path)
            db.set_trace_callback(queries.append)
            return db

        with patch("commerce.connect",side_effect=traced):
            for section in self.client.application.extensions["rice_sections"]:
                with self.subTest(section=section):
                    queries.clear()
                    self.assertEqual(self.client.get("/admin/"+section).status_code,200)
                    sql=" ".join(queries).lower()
                    self.assertEqual("from history " in sql,section=="customers")
                    self.assertEqual("from reversible " in sql,section=="accounts")
                    self.assertEqual("from supply" in sql,section=="purchasing")
                    self.assertEqual("with legs as" in sql,section=="reports")
