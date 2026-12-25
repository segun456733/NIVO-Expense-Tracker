// Reports (totals come from the server) and the saved theme.
async function loadReport() {
  const period = $("period").value.trim();
  try {
    const r = await api("/api/reports?period=" + encodeURIComponent(period));
    $("report-note").textContent = "Report for " + period + ". May include sample data.";
    const rows = [["Total expenses", money(r.total)], ["Transactions", r.count], ["Average expense", money(r.average)],
      ["Highest expense", money(r.highest)], ...Object.entries(r.categories).map(([c, v]) => [c, money(v)])];
    $("report").replaceChildren(...rows.flatMap(([name, value]) => [make("dt", name), make("dd", value)]));
  } catch (problem) {
    $("report-note").textContent = problem.message;
    $("report").replaceChildren();
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $("theme").value = theme;
  try { localStorage.setItem("nivo-theme", theme); } catch {}
}

let savedTheme = "dark";
try { savedTheme = localStorage.getItem("nivo-theme") || "dark"; } catch {}
setTheme(savedTheme);
$("theme").addEventListener("change", () => setTheme($("theme").value));
$("period").value = new Date().toISOString().slice(0, 7);
$("period").addEventListener("change", loadReport);
$("print").addEventListener("click", () => print());
