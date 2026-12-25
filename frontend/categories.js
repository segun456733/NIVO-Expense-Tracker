// Category page, and keeps every category menu up to date.
const categoryForm = (c) => askPlan(c ? "Edit category" : "New category", [
  ["name", "Name", "text", c?.name],
  ["icon", "Icon (emoji)", "text", c?.icon ?? "★"],
  ["color", "Colour", "color", c?.color ?? "#a879ff"],
], (v) => send("/api/categories" + (c ? "/" + encodeURIComponent(c.name) : ""), c ? "PUT" : "POST", v));

async function loadCategories() {
  const list = await api("/api/categories");
  for (const key of Object.keys(colors)) delete colors[key];
  for (const c of list) { colors[c.name] = c.color; icons[c.name] = c.icon; }
  for (const [select, first] of [[$("filter"), "All"], [form.elements.category, "Choose one"]]) {
    const chosen = select.value;
    select.replaceChildren(new Option(first, ""), ...list.map((c) => new Option(c.name)));
    select.value = colors[chosen] ? chosen : "";
  }
  $("category-list").replaceChildren(...list.map((c) => {
    const item = make("li");
    const actions = make("div", "", "row");
    const edit = make("button", "Edit");
    edit.addEventListener("click", () => categoryForm(c));
    actions.append(edit);
    if (!c.default) {
      const remove = make("button", "Delete");
      remove.addEventListener("click", async () => {
        if (!confirm("Delete " + c.name + "?")) return;
        try {
          await api("/api/categories/" + encodeURIComponent(c.name), { method: "DELETE" });
          toast("Deleted.");
        } catch (problem) {
          toast(problem.message, true);
        }
        await load();
      });
      actions.append(remove);
    }
    const title = make("strong", c.icon + " " + c.name);
    title.style.color = c.color;
    item.append(title, make("span", c.count + " transactions", "muted"), actions);
    return item;
  }));
}
$("new-category").addEventListener("click", () => categoryForm());
