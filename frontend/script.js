// Change this one line to your Render address after deploying.
const API_URL = "https://nivo-expense-tracker.onrender.com";

const $ = (id) => document.getElementById(id);
let prefs = { currency: "NGN", locale: "en-NG", date: "dmy", expense: true, budget: true, goal: true,
  charts: true, budgets: true, goals: true, recent: true };
try { Object.assign(prefs, JSON.parse(localStorage.getItem("nivo-prefs"))); } catch {}
const money = (n) => new Intl.NumberFormat(prefs.locale, { style: "currency", currency: prefs.currency, currencyDisplay: "narrowSymbol" }).format(n);
function day(iso) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return { dmy: `${d}/${m}/${y}`, mdy: `${m}/${d}/${y}`, ymd: `${y}-${m}-${d}` }[prefs.date];
}
const form = $("form");
let latestLoad = 0; // ignores slow, outdated responses

// Create an element safely: text always goes through textContent.
function make(tag, text = "", className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

// One place for every request.
async function api(path, options) {
  let response, data;
  try {
    response = await fetch(API_URL + path, options);
    data = await response.json();
  } catch {
    throw new Error("Cannot reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    const problem = new Error(data.error);
    problem.fields = data.fields;
    throw problem;
  }
  return data;
}

async function load() {
  const thisLoad = ++latestLoad;
  $("list").classList.add("fading");
  $("loading").hidden = false;
  $("error").hidden = true;
  try {
    await loadCategories();
    const category = $("filter").value;
    const query = category ? "?category=" + encodeURIComponent(category) : "";
    const [list, summary] = await Promise.all([
      api("/api/expenses" + query),
      api("/api/expenses/summary"),
    ]);
    if (thisLoad !== latestLoad) return;
    await loadPlans();
    await loadReport();
    await loadNotifications();
    await loadAnalytics();
    showSummary(summary);
    showList(list, category);
    $("list").classList.remove("fading");
    $("content").hidden = false;
  } catch (problem) {
    if (thisLoad !== latestLoad) return;
    $("content").hidden = true;
    $("error-text").textContent = problem.message;
    $("error").hidden = false;
  }
  $("loading").hidden = true;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const colors = { Food: "#a879ff", Transport: "#5ec8d8", Bills: "#e879b9", Other: "#f2c078" };
const icons = { Food: "🍲", Transport: "🚌", Bills: "🧾", Other: "✦" };

// Animates from the old value to the new one; always ends on the server's figure.
function countTo(el, to, format) {
  const from = el.value || 0;
  el.value = to;
  cancelAnimationFrame(el.frame);
  if (calm.matches || from === to) return void (el.textContent = format(to));
  const start = performance.now();
  const step = (now) => {
    const p = Math.min(Math.max((now - start) / 600, 0), 1);
    el.textContent = format(p === 1 ? to : from + (to - from) * p);
    if (p < 1) el.frame = requestAnimationFrame(step);
  };
  el.frame = requestAnimationFrame(step);
}

function showSummary(s) {
  countTo($("total"), s.total, money);
  countTo($("count"), s.count, (n) => Math.round(n));
  countTo($("average"), s.average, money);

  let end = 0;
  const slices = Object.entries(s.categories).map(([name, value]) => {
    const start = end;
    end += s.total ? (value / s.total) * 100 : 0;
    return `${colors[name]} ${start}% ${end}%`;
  });
  $("donut").style.background = s.total ? `conic-gradient(${slices})` : "#332162";

  $("breakdown").replaceChildren(...Object.entries(s.categories).map(([name, value]) => {
    const item = make("li");
    const row = make("div", "", "row");
    row.append(make("span", name), make("span", money(value)));
    const bar = make("progress");
    bar.max = s.total || 1;
    bar.value = value;
    item.style.setProperty("--c", colors[name]);
    item.append(row, bar);
    return item;
  }));

  // Last six months (UTC, matching the server's dates).
  const now = new Date();
  const months = [5, 4, 3, 2, 1, 0].map((back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)));
  const values = months.map((d) => s.months[d.toISOString().slice(0, 7)] || 0);
  const highest = Math.max(...values, 1);
  $("chart-detail").textContent = "Select a bar to see its total.";

  $("chart").replaceChildren(...months.map((date, i) => {
    const label = date.toLocaleString("en", { month: "short", timeZone: "UTC" });
    const button = make("button", "", "bar");
    button.setAttribute("aria-label", label + ": " + money(values[i]));
    button.setAttribute("aria-pressed", "false");
    const column = make("span");
    column.style.height = (values[i] / highest) * 85 + "%";
    button.append(column, make("small", label));
    button.addEventListener("click", () => {
      document.querySelectorAll(".bar").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
      $("chart-detail").textContent = label + " " + date.getUTCFullYear() + ": " + money(values[i]);
    });
    return button;
  }));
}

let listed = [], listedCategory = "", editing = null;

function showList(list, category) {
  listed = list;
  listedCategory = category;
  renderList();
}

function visible() {
  const term = $("search").value.trim().toLowerCase();
  const order = {
    new: (a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id,
    old: (a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id,
    high: (a, b) => b.amount - a.amount,
    low: (a, b) => a.amount - b.amount,
  };
  const from = $("from").value, to = $("to").value;
  return listed.filter((e) => e.description.toLowerCase().includes(term)
    && (!from || e.created_at.slice(0, 10) >= from) && (!to || e.created_at.slice(0, 10) <= to)).sort(order[$("sort").value]);
}

function openForm(expense) {
  editing = expense ? expense.id : null;
  form.reset();
  showErrors();
  if (expense) for (const name of ["description", "amount", "category"]) form.elements[name].value = expense[name];
  form.elements.date.value = (expense ? expense.created_at : new Date().toISOString()).slice(0, 10);
  $("form-title").textContent = expense ? "Edit expense" : "Add expense";
  $("modal").showModal();
}

function renderList() {
  const list = visible(), category = listedCategory;
  $("empty").hidden = list.length > 0;
  $("empty").textContent = category ? "No expenses in " + category + " yet." : "No expenses yet";
  if (listed.length) $("empty").textContent = "No expenses match your search.";
  $("list").replaceChildren(...list.map((e) => {
    const item = make("li");
    const info = make("div", e.description);
    info.append(make("small", (e.sample ? "Sample, " : "") + e.category + ", " + day(e.created_at)));
    const remove = make("button", "Delete", "ghost");
    remove.setAttribute("aria-label", "Delete " + e.description);
    remove.addEventListener("click", () => askDelete(e, remove));
    const edit = make("button", "Edit");
    edit.addEventListener("click", () => openForm(e));
    const actions = make("div", "", "row");
    const view = make("button", "Details");
    view.addEventListener("click", () => showDetails(e));
    actions.append(view, edit, remove);
    item.style.setProperty("--c", colors[e.category]);
    const badge = make("span", icons[e.category], "badge");
    badge.setAttribute("aria-hidden", "true");
    item.append(badge, info, make("strong", money(e.amount)), actions);
    return item;
  }));
}

let toastTimer;
function toast(message, bad = false) {
  $("toast").textContent = message;
  $("toast").className = bad ? "bad" : "";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3500);
}

async function removeExpense(id, button) {
  button.disabled = true;
  try {
    await api("/api/expenses/" + id, { method: "DELETE" });
    toast("Expense deleted.");
  } catch (problem) {
    toast(problem.message, true);
  }
  await load();
}

function showErrors(fields = {}, general = "") {
  for (const name of ["description", "amount", "category", "date"]) {
    $(name + "-error").textContent = fields[name] || "";
  }
  $("form-error").textContent = general;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const description = form.elements.description.value.trim();
  const amount = Number(form.elements.amount.value);
  const category = form.elements.category.value;

  const errors = {};
  if (!description) errors.description = "Description is required.";
  if (!(amount > 0)) errors.amount = "Amount must be greater than 0.";
  if (!category) errors.category = "Choose a category.";
  showErrors(errors);
  if (Object.keys(errors).length) return;

  $("save").disabled = true;
  $("save").textContent = "Saving…";
  try {
    await api("/api/expenses" + (editing ? "/" + editing : ""), {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description, amount, category, date: form.elements.date.value || undefined }),
    });
    form.reset();
    $("modal").close();
    toast("Expense saved.");
    await load();
  } catch (problem) {
    showErrors(problem.fields, Object.keys(problem.fields || {}).length ? "" : problem.message);
  } finally {
    $("save").disabled = false;
    $("save").textContent = "Save expense";
  }
});

function toggleMenu(open) {
  $("sidebar").classList.toggle("open", open);
  $("menu").setAttribute("aria-expanded", String(open));
}
$("menu").addEventListener("click", () => toggleMenu(!$("sidebar").classList.contains("open")));
document.querySelectorAll("nav a").forEach((a) => a.addEventListener("click", () => toggleMenu(false)));
$("open-add").addEventListener("click", () => openForm());
for (const id of ["search", "from", "to"]) $(id).addEventListener("input", renderList);
$("sort").addEventListener("change", renderList);
for (const [id, method] of [["load-sample", "POST"], ["clear-sample", "DELETE"]]) {
  $(id).addEventListener("click", async () => {
    try {
      toast((await api("/api/expenses/sample", { method })).message);
    } catch (problem) {
      toast(problem.message, true);
    }
    await load();
  });
}
$("export").addEventListener("click", () => {
  // Quote every cell and neutralise spreadsheet formulas.
  const cell = (v) => '"' + String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""') + '"';
  const rows = [["Date", "Description", "Category", "Amount (" + prefs.currency + ")", "Sample"],
    ...visible().map((e) => [e.created_at.slice(0, 10), e.description, e.category, e.amount, e.sample ? "yes" : "no"])];
  const link = make("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
  link.download = "nivo-expenses.csv";
  link.click();
  URL.revokeObjectURL(link.href);
});
$("cancel").addEventListener("click", () => $("modal").close());
$("today").textContent = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

// Highlight the sidebar link for the section in view.
const links = [...document.querySelectorAll("nav a")];
function setActive(hash) {
  links.forEach((a) => a.toggleAttribute("aria-current", a.hash === hash));
}
links.forEach((a) => a.addEventListener("click", () => setActive(a.hash)));
addEventListener("keydown", (e) => e.key === "Escape" && toggleMenu(false));
setActive("#overview");
$("retry").addEventListener("click", load);
$("filter").addEventListener("change", load);
addEventListener("DOMContentLoaded", load);
