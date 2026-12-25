// Demo profile (this browser only), notifications and demo logout.
const profileForm = $("profile-form");
let noteKeys = [];

function showProfile() {
  let profile = {};
  try { profile = JSON.parse(localStorage.getItem("nivo-profile")) || {}; } catch {}
  profileForm.elements.fullname.value = profile.fullname || "";
  profileForm.elements.email.value = profile.email || "";
  $("avatar").textContent = (profile.fullname || "Demo").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

profileForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const { fullname, email } = profileForm.elements;
  if (!fullname.value.trim()) return toast("Enter your name.", true);
  try {
    localStorage.setItem("nivo-profile", JSON.stringify({ fullname: fullname.value.trim(), email: email.value }));
    showProfile();
    toast("Profile saved.");
  } catch {
    toast("This browser blocked saving.", true);
  }
});

async function noteAction(path, options) {
  try {
    await api(path, options);
  } catch (problem) {
    toast(problem.message, true);
  }
  await loadNotifications();
}
const markRead = (keys) => noteAction("/api/notifications/read", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }),
});

async function loadNotifications() {
  const list = (await api("/api/notifications")).filter((n) => prefs[n.key.split("-")[0]]);
  noteKeys = list.map((n) => n.key);
  const unread = list.filter((n) => !n.read).length;
  $("badge").textContent = unread || "";
  $("note-list").replaceChildren(...list.map((n) => {
    const item = make("li", "", n.read ? "muted" : "");
    const actions = make("div", "", "row");
    if (!n.read) {
      const read = make("button", "Mark as read");
      read.addEventListener("click", () => markRead([n.key]));
      actions.append(read);
    }
    const remove = make("button", "Delete");
    remove.addEventListener("click", () => noteAction("/api/notifications/" + encodeURIComponent(n.key), { method: "DELETE" }));
    actions.append(remove);
    item.append(make(n.read ? "span" : "strong", n.message), actions);
    return item;
  }));
  if (!list.length) $("note-list").append(make("li", "No notifications.", "muted"));
}

$("read-all").addEventListener("click", () => markRead(noteKeys));
$("logout").addEventListener("click", () => {
  try { localStorage.removeItem("nivo-profile"); } catch {}
  showProfile();
  toggleMenu(false);
  location.hash = "overview";
  $("welcome").showModal();
});
showProfile();
