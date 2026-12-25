"""Expense Tracker API. Data lives in a Python list, so it resets on restart."""
import os
import re
from datetime import datetime, timedelta, timezone

from flask import Flask, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

app = Flask(__name__)

# Only these browser origins may call the API.
origins = os.getenv("FRONTEND_ORIGIN", "http://localhost:5500,http://127.0.0.1:5500")
CORS(app, resources={r"/api/*": {"origins": [o.strip() for o in origins.split(",")]}})

CATEGORIES = ["Food", "Transport", "Bills", "Other"]
expenses = []
DEFAULTS = tuple(CATEGORIES)
styles = {"Food": ("#a879ff", "🍲"), "Transport": ("#5ec8d8", "🚌"), "Bills": ("#e879b9", "🧾"), "Other": ("#f2c078", "✦")}
next_id = 1


def error(message, status, fields=None):
    return jsonify({"error": message, "fields": fields or {}}), status


def validate(data):
    """Return (clean_data, field_errors)."""
    errors = {}
    description = data.get("description")
    amount = data.get("amount")
    category = data.get("category")

    description = description.strip() if isinstance(description, str) else ""
    if not description:
        errors["description"] = "Description is required."
    elif len(description) > 60:
        errors["description"] = "Description must be 60 characters or fewer."

    # bool counts as int in Python, so reject it. The range also rejects NaN and Infinity.
    if isinstance(amount, bool) or not isinstance(amount, (int, float)):
        errors["amount"] = "Amount must be a number."
    elif not 0 < amount <= 1_000_000_000:
        errors["amount"] = "Amount must be greater than 0 and at most 1,000,000,000."

    if category not in CATEGORIES:
        errors["category"] = "Category must be Food, Transport, Bills or Other."

    clean = {"description": description, "amount": amount, "category": category}
    if "date" in data:  # optional YYYY-MM-DD
        try:
            day = datetime.strptime(data["date"], "%Y-%m-%d")
            clean["created_at"] = day.strftime("%Y-%m-%dT12:00:00+00:00")
        except (TypeError, ValueError):
            errors["date"] = "Choose a valid date."
    return clean, errors


@app.get("/api/expenses")
def list_expenses():
    category = request.args.get("category")
    if category is None:
        return jsonify(expenses)
    if category not in CATEGORIES:
        return error("Unknown category.", 400, {"category": "Unknown category."})
    return jsonify([e for e in expenses if e["category"] == category])


@app.post("/api/expenses")
def add_expense():
    global next_id
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Send the expense as a JSON object.", 400)
    clean, errors = validate(data)
    if errors:
        return error(" ".join(errors.values()), 400, errors)
    expense = {
        "id": next_id,
        "description": clean["description"],
        "amount": clean["amount"],
        "category": clean["category"],
        "created_at": clean.get("created_at") or datetime.now(timezone.utc).isoformat(),
    }
    next_id += 1
    expenses.append(expense)
    return jsonify(expense), 201


@app.delete("/api/expenses/<int:expense_id>")
def delete_expense(expense_id):
    for expense in expenses:
        if expense["id"] == expense_id:
            expenses.remove(expense)
            return jsonify({"message": "Expense deleted."})
    return error("Expense not found.", 404)


@app.put("/api/expenses/<int:expense_id>")
def edit_expense(expense_id):
    expense = next((e for e in expenses if e["id"] == expense_id), None)
    if expense is None:
        return error("Expense not found.", 404)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Send the expense as a JSON object.", 400)
    clean, errors = validate(data)
    if errors:
        return error(" ".join(errors.values()), 400, errors)
    expense.update(clean)
    expense.pop("sample", None)  # an edited record is now yours
    return jsonify(expense)


SAMPLES = {
    "Food": [("Market shopping", 18500), ("Lunch", 3500), ("Groceries", 24000)],
    "Transport": [("Bus fare", 1200), ("Fuel", 15000), ("Ride to town", 4200)],
    "Bills": [("Electricity token", 10000), ("Internet data", 8500), ("Water bill", 4000)],
    "Other": [("Toiletries", 6200), ("Phone repair", 12000), ("Birthday gift", 7500)],
}


def load_sample():
    """Add 25 clearly flagged demo records over six months, once only."""
    global next_id
    if any(e.get("sample") for e in expenses):
        return
    now = datetime.now(timezone.utc)
    for i in reversed(range(25)):
        category = CATEGORIES[i % 4]
        description, amount = SAMPLES[category][i % 3]
        expenses.append({"id": next_id, "description": description, "amount": amount,
                         "category": category, "sample": True,
                         "created_at": (now - timedelta(days=i * 7)).isoformat()})
        next_id += 1
    for category, limit in [("Food", 60000), ("Transport", 20000), ("Bills", 45000)]:
        if not any(b["category"] == category for b in budgets):
            budgets.append({"id": next_id, "category": category, "limit": limit, "sample": True})
            next_id += 1
    for name, target, saved in [("Emergency fund", 500000, 180000), ("New laptop", 450000, 315000)]:
        goals.append({"id": next_id, "name": name, "target": target, "saved": saved, "history": [entry(saved, "Opening balance")],
                      "date": (now + timedelta(days=180)).strftime("%Y-%m-%d"), "sample": True})
        next_id += 1


budgets, goals = [], []
plans = {"budgets": budgets, "goals": goals}


def positive(value, zero=False):
    return (type(value) in (int, float) and value <= 1_000_000_000
            and (value > 0 or zero and value == 0))


def budget_view(b):
    today = datetime.now(timezone.utc).date()
    period = b.get("period", "monthly")
    if period == "weekly":  # Monday to Sunday
        start = today - timedelta(days=today.weekday())
        end = start + timedelta(days=6)
    elif period == "yearly":
        start, end = today.replace(month=1, day=1), today.replace(month=12, day=31)
    else:
        start = today.replace(day=1)
        end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    start, end = start.isoformat(), end.isoformat()
    spent = round(sum(e["amount"] for e in expenses
                      if e["category"] == b["category"] and start <= e["created_at"][:10] <= end), 2)
    used = spent / b["limit"] * 100
    status = "exceeded" if used > 100 else "approaching" if used >= 80 else "normal"
    return {**b, "period": period, "start": start, "end": end, "spent": spent,
            "remaining": round(b["limit"] - spent, 2), "used": used, "status": status}


def goal_view(g):
    return {**g, "remaining": round(max(g["target"] - g["saved"], 0), 2), "used": g["saved"] / g["target"] * 100}


def entry(amount, note, date=None):
    return {"amount": amount, "note": note, "date": date or datetime.now(timezone.utc).strftime("%Y-%m-%d")}


@app.post("/api/goals/<int:goal_id>/contributions")
def contribute(goal_id):
    goal = next((g for g in goals if g["id"] == goal_id), None)
    if goal is None:
        return error("Goal not found.", 404)
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}
    amount, date = data.get("amount"), data.get("date")
    errors = {}
    if not positive(amount):
        errors["amount"] = "Amount must be a number greater than 0."
    try:
        datetime.strptime(date, "%Y-%m-%d")
    except (TypeError, ValueError):
        errors["date"] = "Choose a date."
    if errors:
        return error(" ".join(errors.values()), 400, errors)
    goal["saved"] = round(goal["saved"] + amount, 2)
    goal.setdefault("history", []).append(entry(amount, "Contribution", date))
    return jsonify(goal_view(goal)), 201


@app.get("/api/<any(budgets, goals):kind>")
def list_plans(kind):
    view = budget_view if kind == "budgets" else goal_view
    return jsonify([view(p) for p in plans[kind]])


@app.post("/api/<any(budgets, goals):kind>")
@app.put("/api/<any(budgets, goals):kind>/<int:plan_id>")
def save_plan(kind, plan_id=None):
    global next_id
    old = next((p for p in plans[kind] if p["id"] == plan_id), None)
    if plan_id is not None and old is None:
        return error("Not found.", 404)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Send a JSON object.", 400)
    errors = {}
    if kind == "budgets":
        clean = {"category": data.get("category"), "limit": data.get("limit"), "period": data.get("period", "monthly")}
        if clean["category"] not in CATEGORIES:
            errors["category"] = "Choose a valid category."
        elif any(b["category"] == clean["category"] and b.get("period", "monthly") == clean["period"]
                 and b is not old for b in budgets):
            errors["category"] = "That category already has a budget for this period."
        if clean["period"] not in ("weekly", "monthly", "yearly"):
            errors["period"] = "Choose weekly, monthly or yearly."
        if not positive(clean["limit"]):
            errors["limit"] = "Limit must be a number greater than 0."
    else:
        name = data.get("name")
        clean = {"name": name.strip() if isinstance(name, str) else "", "target": data.get("target"),
                 "saved": data.get("saved", 0), "date": data.get("date")}
        if not 0 < len(clean["name"]) <= 60:
            errors["name"] = "Name must be 1 to 60 characters."
        if not positive(clean["target"]):
            errors["target"] = "Target must be a number greater than 0."
        if not positive(clean["saved"], zero=True):
            errors["saved"] = "Saved amount must be 0 or more."
        try:
            datetime.strptime(clean["date"], "%Y-%m-%d")
        except (TypeError, ValueError):
            errors["date"] = "Choose a target date."
    if errors:
        return error(" ".join(errors.values()), 400, errors)
    if kind == "goals":  # history always adds up to the saved amount
        history = list(old.get("history", [])) if old else []
        change = round(clean["saved"] - (old["saved"] if old else 0), 2)
        if change:
            history.append(entry(change, "Adjustment" if old else "Opening balance"))
        clean["history"] = history
    if old:
        old.update(clean)
        old.pop("sample", None)
    else:
        old = {"id": next_id, **clean}
        next_id += 1
        plans[kind].append(old)
    return jsonify(old), 200 if plan_id else 201


@app.delete("/api/<any(budgets, goals):kind>/<int:plan_id>")
def delete_plan(kind, plan_id):
    for p in plans[kind]:
        if p["id"] == plan_id:
            plans[kind].remove(p)
            return jsonify({"message": "Deleted."})
    return error("Not found.", 404)


@app.post("/api/expenses/sample")
def add_sample():
    load_sample()
    return jsonify({"message": "Sample data loaded."})


@app.delete("/api/expenses/sample")
def clear_sample():
    for items in (expenses, budgets, goals):
        items[:] = [x for x in items if not x.get("sample")]
    return jsonify({"message": "Sample data cleared."})


if os.getenv("SEED_SAMPLE", "1") == "1":
    load_sample()


@app.get("/api/expenses/summary")
def summary():
    by_category = {c: 0 for c in CATEGORIES}
    by_month = {}
    for e in expenses:
        by_category[e["category"]] += e["amount"]
        month = e["created_at"][:7]  # "YYYY-MM"
        by_month[month] = by_month.get(month, 0) + e["amount"]
    total = sum(e["amount"] for e in expenses)
    count = len(expenses)
    return jsonify({
        "total": round(total, 2),
        "count": count,
        "average": round(total / count, 2) if count else 0,
        "categories": {c: round(v, 2) for c, v in by_category.items()},
        "months": {m: round(v, 2) for m, v in by_month.items()},
    })


@app.get("/api/reports")
def report():
    """Totals for one year (YYYY) or month (YYYY-MM)."""
    period = request.args.get("period", "")
    try:
        datetime.strptime(period, "%Y" if len(period) == 4 else "%Y-%m")
    except ValueError:
        return error("Use a period like 2026 or 2026-12.", 400, {"period": "Invalid period."})
    rows = [e for e in expenses if e["created_at"].startswith(period)]
    total = sum(e["amount"] for e in rows)
    return jsonify({
        "total": round(total, 2),
        "count": len(rows),
        "average": round(total / len(rows), 2) if rows else 0,
        "highest": max((e["amount"] for e in rows), default=0),
        "categories": {c: round(sum(e["amount"] for e in rows if e["category"] == c), 2) for c in CATEGORIES},
    })


@app.get("/api/categories")
def list_categories():
    return jsonify([{"name": c, "color": styles[c][0], "icon": styles[c][1], "default": c in DEFAULTS,
                     "count": sum(e["category"] == c for e in expenses)} for c in CATEGORIES])


@app.post("/api/categories")
@app.put("/api/categories/<old>")
def save_category(old=None):
    if old is not None and old not in CATEGORIES:
        return error("Category not found.", 404)
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}
    name, color, icon = (str(data.get(k, "")).strip() for k in ("name", "color", "icon"))
    errors = {}
    if not re.fullmatch(r"[\w &-]{1,20}", name):
        errors["name"] = "Name: 1 to 20 letters, numbers, spaces, & or -."
    elif old in DEFAULTS and name != old:
        errors["name"] = "Default categories cannot be renamed."
    elif any(c.lower() == name.lower() and c != old for c in CATEGORIES):
        errors["name"] = "That category already exists."
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        errors["color"] = "Choose a colour."
    if not 0 < len(icon) <= 4:
        errors["icon"] = "Enter one emoji or symbol."
    if errors:
        return error(" ".join(errors.values()), 400, errors)
    if old is None:
        CATEGORIES.append(name)
    elif name != old:
        CATEGORIES[CATEGORIES.index(old)] = name
        styles.pop(old)
        for item in expenses + budgets:
            if item["category"] == old:
                item["category"] = name
    styles[name] = (color, icon)
    return jsonify({"name": name}), 200 if old else 201


@app.delete("/api/categories/<name>")
def delete_category(name):
    if name not in CATEGORIES:
        return error("Category not found.", 404)
    if name in DEFAULTS:
        return error("Default categories cannot be deleted.", 400)
    if any(item["category"] == name for item in expenses + budgets):
        return error("This category is in use by expenses or a budget.", 400)
    CATEGORIES.remove(name)
    styles.pop(name)
    return jsonify({"message": "Deleted."})


read_keys, deleted_keys = set(), set()


def notifications():
    """Built from current records. Stable keys mean a refresh never duplicates one."""
    found = [(f"expense-{e['id']}", f"New expense: {e['description']}") for e in expenses if not e.get("sample")]
    for b in map(budget_view, budgets):
        if b["status"] != "normal":
            words = "exceeded" if b["status"] == "exceeded" else "is approaching its limit"
            found.append((f"budget-{b['id']}-{b['status']}-{b['start']}", f"{b['category']} {b['period']} budget {words}."))
    for g in map(goal_view, goals):
        step = min(int(g["used"] // 25) * 25, 100)
        if step:
            found.append((f"goal-{g['id']}-{step}", f"{g['name']} has passed {step}% of its target."))
    return [{"key": k, "message": ("Sample data: " if any(p.get("sample") and f"-{p['id']}-" in k for p in budgets + goals) else "") + m,
             "read": k in read_keys} for k, m in reversed(found) if k not in deleted_keys]


@app.get("/api/notifications")
def list_notifications():
    return jsonify(notifications())


@app.post("/api/notifications/read")
def mark_read():
    data = request.get_json(silent=True)
    keys = data.get("keys") if isinstance(data, dict) else None
    if not isinstance(keys, list) or not all(isinstance(k, str) for k in keys):
        return error("Send a list of keys.", 400, {"keys": "Required."})
    read_keys.update(set(keys) & {n["key"] for n in notifications()})
    return jsonify({"message": "Marked as read."})


@app.delete("/api/notifications/<key>")
def delete_notification(key):
    if key not in {n["key"] for n in notifications()}:
        return error("Notification not found.", 404)
    deleted_keys.add(key)
    return jsonify({"message": "Notification deleted."})


def breakdown(rows):
    totals = {c: round(sum(e["amount"] for e in rows if e["category"] == c), 2) for c in CATEGORIES}
    return {"total": round(sum(e["amount"] for e in rows), 2), "count": len(rows), "categories": totals}


@app.get("/api/analytics")
def analytics():
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    days = [e["created_at"][:10] for e in expenses]
    start = request.args.get("from") or min(days + [today])
    end = request.args.get("to") or max(days + [today])
    try:
        first, last = (datetime.strptime(d, "%Y-%m-%d") for d in (start, end))
    except ValueError:
        return error("Use dates like 2026-12-31.", 400, {"from": "Invalid date."})
    if first > last or first.year < 2000 or last.year > 2100:
        return error("Choose a start date on or before the end date (2000 to 2100).", 400, {"from": "Invalid range."})
    rows = [e for e in expenses if start <= e["created_at"][:10] <= end]
    result = breakdown(rows)
    length = (last - first).days + 1
    months = [f"{n // 12}-{n % 12 + 1:02}" for n in range(first.year * 12 + first.month - 1, last.year * 12 + last.month)]
    result.update({
        "from": start, "to": end, "days": length,
        "daily_average": round(result["total"] / length, 2),
        "top_category": max(result["categories"], key=result["categories"].get) if rows else None,
        "sample": any(e.get("sample") for e in rows),
        "months": [{"period": m, **breakdown([e for e in rows if e["created_at"].startswith(m)])} for m in months],
        "years": [{"period": str(y), **breakdown([e for e in rows if e["created_at"].startswith(str(y))])}
                  for y in range(first.year, last.year + 1)],
    })
    return jsonify(result)


@app.errorhandler(HTTPException)
def http_error(e):
    return error("Not found." if e.code == 404 else "That request is not allowed.", e.code)


@app.errorhandler(Exception)
def server_error(e):
    app.logger.exception(e)
    return error("Something went wrong. Please try again.", 500)


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", 5000)))
