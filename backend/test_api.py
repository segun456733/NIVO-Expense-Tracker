"""Run: python -m unittest -v   (calls the API directly, no frontend)."""
import unittest
import app as api


class ApiTests(unittest.TestCase):
    def setUp(self):
        api.CATEGORIES[:] = api.DEFAULTS
        api.read_keys.clear()
        api.deleted_keys.clear()
        for items in (api.expenses, api.budgets, api.goals):
            items.clear()
        self.c = api.app.test_client()

    def add(self, description="Lunch", amount=2500, category="Food"):
        return self.c.post("/api/expenses", json={
            "description": description, "amount": amount, "category": category})

    def summary(self):
        return self.c.get("/api/expenses/summary").get_json()

    def test_add_and_summary(self):
        self.assertEqual(self.add().status_code, 201)
        s = self.summary()
        self.assertEqual((s["total"], s["count"], s["categories"]["Food"]), (2500, 1, 2500))

    def test_invalid_fields(self):
        cases = {"description": ["", "   ", "x" * 61, 5],
                 "amount": [0, -50, "100", True, None, float("nan"), float("inf"), 10**400],
                 "category": ["Fun", None, []]}
        for field, values in cases.items():
            for value in values:
                r = self.add(**{field: value})
                self.assertEqual(r.status_code, 400, (field, value))
                self.assertIn(field, r.get_json()["fields"])
        self.assertEqual(self.summary()["count"], 0)

    def test_sixty_characters_allowed(self):
        self.assertEqual(self.add("x" * 60).status_code, 201)

    def test_tiny_positive_amount_allowed(self):
        r = self.add(amount=0.001)
        self.assertEqual((r.status_code, r.get_json()["amount"]), (201, 0.001))

    def test_edit(self):
        i = self.add().get_json()["id"]
        body = {"description": "Dinner", "amount": 900, "category": "Food"}
        self.assertEqual(self.c.put(f"/api/expenses/{i}", json=body).status_code, 200)
        self.assertEqual(self.summary()["total"], 900)
        self.assertEqual(self.c.put(f"/api/expenses/{i}", json={**body, "amount": 0}).status_code, 400)
        self.assertEqual(self.c.put("/api/expenses/999999", json=body).status_code, 404)

    def test_sample_data(self):
        self.add()
        self.c.post("/api/expenses/sample")
        self.c.post("/api/expenses/sample")
        self.assertEqual(self.summary()["count"], 26)
        self.c.delete("/api/expenses/sample")
        self.assertEqual(self.summary()["count"], 1)

    def test_budget_and_goal(self):
        body = {"category": "Food", "limit": 3000}
        self.assertEqual(self.c.post("/api/budgets", json=body).status_code, 201)
        self.assertEqual(self.c.post("/api/budgets", json=body).status_code, 400)
        self.add()
        b = self.c.get("/api/budgets").get_json()[0]
        self.assertEqual((b["remaining"], b["status"]), (500, "approaching"))
        self.add()
        self.assertEqual(self.c.get("/api/budgets").get_json()[0]["status"], "exceeded")
        goal = {"name": "Trip", "target": 1000, "saved": 0, "date": "2027-05-01"}
        i = self.c.post("/api/goals", json=goal).get_json()["id"]
        self.c.put(f"/api/goals/{i}", json={**goal, "saved": 250})
        self.assertEqual(self.c.get("/api/goals").get_json()[0]["remaining"], 750)
        self.assertEqual(self.c.post("/api/goals", json={**goal, "target": True}).status_code, 400)
        self.assertEqual(self.c.delete(f"/api/goals/{i}").status_code, 200)
        self.assertEqual(self.c.delete(f"/api/goals/{i}").status_code, 404)

    def test_date_and_report(self):
        body = {"description": "Old", "amount": 100, "category": "Food", "date": "2025-03-04"}
        self.assertEqual(self.c.post("/api/expenses", json=body).status_code, 201)
        r = self.c.get("/api/reports?period=2025-03").get_json()
        self.assertEqual((r["total"], r["count"], r["highest"]), (100, 1, 100))
        self.assertEqual(self.c.post("/api/expenses", json={**body, "date": "2025-02-30"}).status_code, 400)
        self.assertEqual(self.c.get("/api/reports?period=abc").status_code, 400)

    def test_categories(self):
        body = {"name": "Health", "color": "#112233", "icon": "+"}
        self.assertEqual(self.c.post("/api/categories", json=body).status_code, 201)
        self.assertEqual(self.c.post("/api/categories", json=body).status_code, 400)
        self.add(category="Health")
        self.assertEqual(self.c.delete("/api/categories/Health").status_code, 400)
        self.c.put("/api/categories/Health", json={**body, "name": "Care"})
        self.assertEqual(self.summary()["categories"]["Care"], 2500)
        self.assertEqual(self.c.delete("/api/categories/Food").status_code, 400)

    def test_notifications(self):
        self.add()
        get = lambda: self.c.get("/api/notifications").get_json()
        key = get()[0]["key"]
        self.assertEqual(len(get()), 1)
        self.c.post("/api/notifications/read", json={"keys": [key]})
        self.assertTrue(get()[0]["read"])
        self.assertEqual(self.c.post("/api/notifications/read", json={}).status_code, 400)
        self.assertEqual(self.c.delete(f"/api/notifications/{key}").status_code, 200)
        self.assertEqual(get(), [])
        self.assertEqual(self.c.delete(f"/api/notifications/{key}").status_code, 404)

    def test_analytics(self):
        for amount, category, date in [(100, "Food", "2025-01-10"), (300, "Bills", "2025-03-10")]:
            self.c.post("/api/expenses", json={"description": "x", "amount": amount, "category": category, "date": date})
        a = self.c.get("/api/analytics?from=2025-01-01&to=2025-03-31").get_json()
        self.assertEqual((a["total"], a["days"], a["daily_average"], a["top_category"]), (400, 90, 4.44, "Bills"))
        self.assertEqual([m["total"] for m in a["months"]], [100, 0, 300])
        self.assertEqual(a["years"][0]["total"], self.c.get("/api/reports?period=2025").get_json()["total"])
        self.assertEqual(self.c.get("/api/analytics?from=2025-02-01&to=2025-01-01").status_code, 400)

    def test_periods_and_history(self):
        self.add()
        for period in ("weekly", "monthly", "yearly"):
            r = self.c.post("/api/budgets", json={"category": "Food", "limit": 5000, "period": period})
            self.assertEqual(r.status_code, 201)
        self.assertEqual([b["spent"] for b in self.c.get("/api/budgets").get_json()], [2500] * 3)
        goal = {"name": "Trip", "target": 100, "saved": 10, "date": "2027-05-01"}
        url = f"/api/goals/{self.c.post('/api/goals', json=goal).get_json()['id']}/contributions"
        g = self.c.post(url, json={"amount": 90, "date": "2026-12-01"}).get_json()
        self.assertEqual((g["saved"], g["remaining"], len(g["history"])), (100, 0, 2))
        self.assertEqual(self.c.post(url, json={"amount": 0, "date": "x"}).status_code, 400)

    def test_bad_bodies(self):
        for body in ["nonsense", "[1]", ""]:
            r = self.c.post("/api/expenses", data=body, content_type="application/json")
            self.assertEqual(r.status_code, 400)

    def test_filter(self):
        self.add()
        self.add("Bus", 500, "Transport")
        r = self.c.get("/api/expenses?category=Food").get_json()
        self.assertEqual([e["description"] for e in r], ["Lunch"])
        self.assertEqual(len(self.c.get("/api/expenses").get_json()), 2)
        self.assertEqual(self.c.get("/api/expenses?category=Nope").status_code, 400)

    def test_delete(self):
        new_id = self.add().get_json()["id"]
        self.assertEqual(self.c.delete(f"/api/expenses/{new_id}").status_code, 200)
        self.assertEqual(self.c.delete(f"/api/expenses/{new_id}").status_code, 404)
        self.assertEqual(self.summary()["total"], 0)

    def test_cors(self):
        ok = self.c.get("/api/expenses", headers={"Origin": "http://localhost:5500"})
        bad = self.c.get("/api/expenses", headers={"Origin": "https://evil.example"})
        self.assertEqual(ok.headers.get("Access-Control-Allow-Origin"), "http://localhost:5500")
        self.assertIsNone(bad.headers.get("Access-Control-Allow-Origin"))
