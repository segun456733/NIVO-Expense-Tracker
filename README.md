# NIVO: Personal Finance Management (MTA Project 1000 Capstone 2026)

**Student ID:** KSF-1374
**Full name:** [YOUR FULL NAME]

A demo-mode expense tracker. Technologies: HTML5, CSS3, vanilla JavaScript, Python Flask, Flask-CORS, Gunicorn.

## Features
Overview, transactions (add, edit, details, delete, search, filter, sort, CSV), analytics, weekly/monthly/yearly budgets, savings goals with contribution history, categories, reports (print or save as PDF), demo profile, notifications, settings, help and demo logout. 25 sample expenses, plus sample budgets and goals.

## Structure
```
backend/   app.py, test_api.py, requirements.txt, .gitignore
frontend/  index.html, style.css, script.js, plans.js, reports.js, categories.js, account.js, analytics.js, settings.js
render.yaml, README.md, JOURNEY_LOG.md
```

## Run on Windows PowerShell
```
cd backend
py -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
venv\Scripts\python -m unittest -v
venv\Scripts\python app.py
```
Second terminal, from the project folder:
```
cd frontend
py -m http.server 5500
```
Open http://localhost:5500.

## API
| Path (under /api) | Methods |
|---|---|
| `/expenses` (`?category=`) | GET, POST |
| `/expenses/<id>` | PUT, DELETE |
| `/expenses/summary` | GET |
| `/expenses/sample` | POST load, DELETE clear |
| `/budgets`, `/goals` | GET, POST; `/<id>` PUT, DELETE |
| `/goals/<id>/contributions` | POST `{amount, date}` |
| `/categories` | GET, POST; `/<name>` PUT, DELETE |
| `/analytics?from=&to=` | GET |
| `/reports?period=2026` or `2026-12` | GET |
| `/notifications` | GET; POST `/read` `{keys}`; DELETE `/<key>` |

Expense body: `{"description", "amount", "category", "date" (optional YYYY-MM-DD)}`. Description 1 to 60 characters; amount above 0, up to 1,000,000,000. Invalid input: 400 with `{"error", "fields"}`. Missing record: 404.

## Environment variables
| Name | Purpose |
|---|---|
| `FRONTEND_ORIGIN` | Allowed frontend address(es), comma separated, no trailing slash |
| `SEED_SAMPLE` | `0` starts without sample data (default `1`) |
| `WEB_CONCURRENCY` | Keep at `1` so there is one copy of the lists |
| `PORT` | Set by Render |

## GitHub and Render
1. `git init`, `git add .`, `git commit -m "NIVO"`, `git branch -M main`, `git remote add origin YOUR_URL`, `git push -u origin main`.
2. In Render choose New, Blueprint, and select the repository (`render.yaml`). Manual alternative: Web Service with root `backend`, build `pip install -r requirements.txt`, start `gunicorn app:app`; Static Site with root `frontend`, publish `.`.
3. Put the API address in `API_URL` in `frontend/script.js`, commit and push.
4. Set `FRONTEND_ORIGIN` to the static site address and redeploy.

## Limitations
- No login, registration or private accounts. Everyone using the API shares the same data. Logout only clears the demo profile in the browser.
- Data is in Python lists and resets on restart.
- Profile, theme and settings are saved in one browser. Currency changes the symbol only.
- Dates follow UTC. CORS is not access control.

## Five-minute demonstration
Overview, add and edit an expense, filter Transactions, Analytics date range, a budget warning, a goal contribution, export a report, switch theme, then explain the storage limitation.
