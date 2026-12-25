// Analytics charts (figures come from the server) and transaction details.
const monthName = (p) => p.length === 4 ? p : new Date(p + "-01T12:00:00Z").toLocaleString("en-GB", { month: "short", year: "numeric" });
const describe = (b) => [monthName(b.period) + ": " + money(b.total),
  ...Object.entries(b.categories).filter(([, v]) => v).map(([c, v]) => c + " " + money(v))].join("\n");

function tip(el, text) {
  const show = () => {
    const box = el.getBoundingClientRect(), t = $("tip");
    t.textContent = text;
    t.hidden = false;
    t.style.left = Math.max(8, Math.min(box.left, innerWidth - t.offsetWidth - 8)) + "px";
    t.style.top = Math.max(8, box.top - t.offsetHeight - 8) + "px";
  };
  const hide = () => ($("tip").hidden = true);
  el.tabIndex = 0;
  el.setAttribute("aria-label", text);
  for (const name of ["pointerenter", "focus", "click"]) el.addEventListener(name, show);
  for (const name of ["pointerleave", "blur"]) el.addEventListener(name, hide);
}
addEventListener("scroll", () => ($("tip").hidden = true), true);

function bars(id, buckets) {
  const high = Math.max(...buckets.map((b) => b.total), 1);
  $(id).replaceChildren(...buckets.map((b) => {
    const button = make("button", "", "bar");
    const column = make("span");
    column.style.height = (b.total / high) * 80 + "%";
    button.append(column, make("small", monthName(b.period)));
    tip(button, describe(b));
    return button;
  }));
}

function trend(months) {
  const svg = (tag, attributes) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
    return el;
  };
  const high = Math.max(...months.map((m) => m.total), 1);
  const points = months.map((m, i) => [months.length === 1 ? 300 : 10 + (i * 580) / (months.length - 1), 150 - (m.total / high) * 135]);
  const line = points.map((p) => p.join(",")).join(" ");
  const chart = svg("svg", { viewBox: "0 0 600 160", width: "100%" });
  chart.append(svg("polygon", { points: `${points[0][0]},155 ${line} ${points.at(-1)[0]},155`, fill: "#5e1dd955" }),
    svg("polyline", { points: line, fill: "none", stroke: "#994dbf", "stroke-width": 3 }));
  points.forEach(([cx, cy], i) => {
    const dot = svg("circle", { cx, cy, r: 6, fill: "#994dbf" });
    tip(dot, describe(months[i]));
    chart.append(dot);
  });
  $("a-trend").replaceChildren(chart);
}

async function loadAnalytics() {
  try {
    const a = await api("/api/analytics?" + new URLSearchParams({ from: $("a-from").value, to: $("a-to").value }));
    $("a-body").hidden = !a.count;
    $("a-note").textContent = a.count
      ? `${day(a.from)} to ${day(a.to)}${a.sample ? ". Includes sample data." : ""}`
      : "No expenses in this period. Change the dates or add an expense.";
    if (!a.count) return;
    $("a-stats").replaceChildren(...[["Total spending", money(a.total)], ["Transactions", a.count],
      [`Average per day (${a.days} days)`, money(a.daily_average)], ["Highest category", a.top_category]]
      .flatMap(([k, v]) => [make("dt", k), make("dd", v)]));
    bars("a-months", a.months);
    bars("a-years", a.years);
    trend(a.months);
    $("a-compare").replaceChildren(...a.months.map((m, i) => {
      const change = i ? m.total - a.months[i - 1].total : 0;
      const text = !i ? "First month shown" : !change ? "No change" : money(Math.abs(change)) + (change > 0 ? " more" : " less") + " than the month before";
      return make("li", `${monthName(m.period)}: ${money(m.total)}. ${text}.`);
    }));
    $("a-cats").replaceChildren(...Object.entries(a.categories).map(([name, value]) => {
      const share = a.total ? (value / a.total) * 100 : 0;
      const item = make("li", `${name}: ${money(value)} (${share.toFixed(1)}%)`);
      const bar = make("progress");
      bar.max = 100;
      bar.value = share;
      item.style.setProperty("--c", colors[name]);
      item.append(bar);
      tip(item, `${name}, ${a.from} to ${a.to}: ${money(value)}`);
      return item;
    }));
  } catch (problem) {
    $("a-body").hidden = true;
    $("a-note").textContent = problem.message;
  }
}
for (const id of ["a-from", "a-to"]) $(id).addEventListener("change", loadAnalytics);
$("a-all").addEventListener("click", () => { $("a-from").value = $("a-to").value = ""; loadAnalytics(); });

function askDelete(e, button) {
  $("confirm-text").textContent = e.description + ", " + money(e.amount);
  $("confirm").returnValue = "";
  $("confirm").onclose = () => $("confirm").returnValue === "yes" && removeExpense(e.id, button);
  $("confirm").showModal();
}

function showDetails(e) {
  $("d-list").replaceChildren(...[["Description", e.description], ["Amount", money(e.amount)], ["Category", e.category],
    ["Date", day(e.created_at)],
    ["Transaction ID", e.id], ["Record type", e.sample ? "Sample data" : "Your entry"]]
    .flatMap(([k, v]) => [make("dt", k), make("dd", v)]));
  $("d-edit").onclick = () => { $("details").close(); openForm(e); };
  $("d-delete").onclick = () => { $("details").close(); askDelete(e, $("d-delete")); $("d-delete").disabled = false; };
  $("d-delete").disabled = false;
  $("details").showModal();
}
$("d-close").addEventListener("click", () => $("details").close());
