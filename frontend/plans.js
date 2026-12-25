// Budgets, savings goals and page switching. Uses the helpers in script.js.
let planSubmit;

function askPlan(title, fields, save) {
  $("plan-title").textContent = title;
  $("plan-error").textContent = "";
  $("plan-fields").replaceChildren(...fields.map(([name, text, type, value]) => {
    const label = make("label", text);
    const input = make(type === "select" ? "select" : "input");
    input.name = name;
    if (type === "select") input.append(...(name === "period" ? ["monthly", "weekly", "yearly"] : Object.keys(colors)).map((c) => make("option", c)));
    else input.type = type;
    if (type === "number") input.step = "any";
    input.value = value ?? (type === "select" ? input.options[0].value : "");
    label.append(input);
    return label;
  }));
  planSubmit = save;
  $("plan").showModal();
}

async function send(path, method, body) {
  await api(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

$("plan-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const values = {};
  for (const input of $("plan-fields").querySelectorAll("input, select")) {
    values[input.name] = input.type === "number" ? (input.value === "" ? null : Number(input.value)) : input.value;
  }
  $("plan-save").disabled = true;
  try {
    await planSubmit(values);
    $("plan").close();
    toast("Saved.");
    await load();
  } catch (problem) {
    $("plan-error").textContent = problem.message;
  }
  $("plan-save").disabled = false;
});
$("plan-cancel").addEventListener("click", () => $("plan").close());

const budgetForm = (b) => askPlan(b ? "Edit budget" : "New budget", [
  ["category", "Category", "select", b?.category],
  ["period", "Period", "select", b?.period],
  ["limit", "Spending limit", "number", b?.limit],
], (v) => send("/api/budgets" + (b ? "/" + b.id : ""), b ? "PUT" : "POST", v));

const goalForm = (g) => askPlan(g ? "Edit goal" : "New goal", [
  ["name", "Goal name", "text", g?.name],
  ["target", "Target", "number", g?.target],
  ["saved", "Saved so far", "number", g?.saved ?? 0],
  ["date", "Target date", "date", g?.date],
], (v) => send("/api/goals" + (g ? "/" + g.id : ""), g ? "PUT" : "POST", v));

function addMoney(g) {
  askPlan("Add money to " + g.name, [["amount", "Amount", "number"], ["date", "Date", "date", new Date().toISOString().slice(0, 10)]],
    (v) => send(`/api/goals/${g.id}/contributions`, "POST", v));
}

function planItem(kind, p) {
  const budget = kind === "budgets";
  const name = (p.sample ? "Sample: " : "") + (budget ? `${p.category} (${p.period})` : p.name);
  const detail = budget
    ? `${money(p.spent)} of ${money(p.limit)}. ${money(Math.abs(p.remaining))} ${p.remaining < 0 ? "over: budget exceeded" : p.status === "approaching" ? "left: approaching limit" : "left"}`
    : `${money(p.saved)} of ${money(p.target)}. ${money(p.remaining)} to go by ${day(p.date)}. ${p.used >= 100 ? "Completed" : Math.floor(p.used) + "% saved"}`;
  const bar = make("progress");
  bar.max = 100;
  bar.value = Math.min(p.used, 100);
  const item = make("li");
  item.style.setProperty("--c", p.status === "exceeded" ? "#ff6f91" : p.status === "approaching" ? "#f2c078" : "#a879ff");
  const actions = make("div", "", "row");
  const button = (text, action) => {
    const b = make("button", text);
    b.addEventListener("click", action);
    actions.append(b);
  };
  if (!budget) button("Add money", () => addMoney(p));
  button("Edit", () => (budget ? budgetForm(p) : goalForm(p)));
  button("Delete", async () => {
    if (!confirm("Delete " + name + "?")) return;
    try {
      await api(`/api/${kind}/${p.id}`, { method: "DELETE" });
      toast("Deleted.");
    } catch (problem) {
      toast(problem.message, true);
    }
    await load();
  });
  item.append(make("strong", name), make("p", detail, "muted"), bar, actions);
  if (!budget) {
    const log = make("details");
    log.append(make("summary", "Contribution history"), ...(p.history || []).map((h) => make("p", `${day(h.date)}: ${money(h.amount)} (${h.note})`)));
    item.append(log);
  }
  return item;
}

async function loadPlans() {
  const [budgetList, goalList] = await Promise.all([api("/api/budgets"), api("/api/goals")]);
  for (const [kind, id, list] of [["budgets", "budget-list", budgetList], ["goals", "goal-list", goalList]]) {
    $(id).replaceChildren(...(list.length ? list.map((p) => planItem(kind, p)) : [make("li", "Nothing here yet.", "muted")]));
  }
}

$("new-budget").addEventListener("click", () => budgetForm());
$("new-goal").addEventListener("click", () => goalForm());

const pages = { overview: "Financial Overview", spending: "Analytics", transactions: "Transactions", budgets: "Budgets", goals: "Savings Goals", help: "Help & Support", categories: "Categories", profile: "My Profile", notifications: "Notifications", reports: "Reports", settings: "Settings" };
function route() {
  const page = pages[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  $("content").dataset.page = page;
  document.querySelector("h1").textContent = pages[page];
  setActive("#" + page);
  scrollTo(0, 0);
}
addEventListener("hashchange", route);
route();
