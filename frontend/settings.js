// Saved preferences (this browser only).
function applyDashboard() {
  for (const key of ["charts", "budgets", "goals", "recent"]) $("content").classList.toggle("no-" + key, !prefs[key]);
}
for (const key of Object.keys(prefs)) {
  const input = $("p-" + key);
  const box = input.type === "checkbox";
  input[box ? "checked" : "value"] = prefs[key];
  input.addEventListener("change", () => {
    prefs[key] = input[box ? "checked" : "value"];
    try { localStorage.setItem("nivo-prefs", JSON.stringify(prefs)); } catch {}
    applyDashboard();
    load();
  });
}
applyDashboard();
