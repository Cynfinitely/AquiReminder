const byId = id => document.getElementById(id);
let preferences = { ...defaults };
const oz = 29.5735295625;
const fields = ["goal","serving","unit","theme","tone","soundEnabled","volume","snooze","hours","start","end","native","note"];

function display(view) {
  for (const id of ["home", "week", "settings"]) byId(id).classList.toggle("hidden", id !== view);
  byId("back").classList.toggle("hidden", view === "home");
  for (const id of ["weekBtn", "settingsBtn"]) byId(id).classList.toggle("hidden", view !== "home");
  window.scrollTo(0, 0);
  if (view === "home") byId("settingsBtn").focus();
  else byId(view).querySelector("h2").focus();
}

function drawWeek() {
  const { days, goal, unit } = preferences;
  const chart = byId("chart");
  chart.replaceChildren();
  const date = new Date();
  let streak = 0;
  let consecutive = true;
  for (let index = 0; index < 7 || consecutive; index++) {
    const day = days[localDay(date)];
    const total = day?.total || 0;
    const target = index ? day?.goal || goal : goal;
    if (total >= target && consecutive) streak++;
    else if (index) consecutive = false;
    if (index < 7) {
      const row = document.createElement("div");
      row.className = "day";
      const label = document.createElement("span");
      label.textContent = date.toLocaleDateString(getLanguage(), { weekday: "short" });
      const bar = document.createElement("progress");
      bar.max = target;
      bar.value = total;
      bar.setAttribute("aria-label", label.textContent);
      row.append(label, bar, volumeLabel(total, unit));
      chart.prepend(row);
    }
    date.setDate(date.getDate() - 1);
  }
  byId("streak").textContent = t("streak") + " · " + streak;
}

function draw() {
  const { days, goal, serving, unit, snooze, theme, native, soundEnabled, hours } = preferences;
  const day = days[localDay()];
  const total = day?.total || 0;
  const amount = volumeLabel(serving, unit);
  applyTheme(theme);
  byId("total").textContent = volumeLabel(total, unit);
  byId("target").textContent = Math.round(total / goal * 100) + "% · " + t("goal") + " " + volumeLabel(goal, unit);
  byId("home").style.setProperty("--fill", Math.min(100, total / goal * 100) + "%");
  byId("log").textContent = "+ " + t("log") + " " + amount;
  byId("log").classList.toggle("hidden", !!preferences.alertPending);
  byId("undo").classList.toggle("hidden", !!preferences.alertPending);
  byId("undo").disabled = !day?.last;
  byId("id_Ack").textContent = t("drankWater") + " · +" + amount;
  byId("id_Snooze").textContent = t("snooze") + " " + t("presetMinutes", snooze);
  byId("welcome").classList.toggle("hidden", !preferences.welcome);
  byId("window").classList.toggle("hidden", !hours);
  byId("audioOptions").classList.toggle("hidden", native || !soundEnabled);
  byId("systemHint").classList.toggle("hidden", !native);
  byId("snooze").replaceChildren(...[5,10,15,30].map(n => new Option(t("presetMinutes", n), n)));
  for (const id of fields) {
    const input = byId(id);
    if (input === document.activeElement && ["note","goal","serving","start","end"].includes(id)) continue;
    if (input.type === "checkbox") input.checked = preferences[id];
    else if (id === "goal" || id === "serving") {
      input.value = +(preferences[id] / (unit === "ml" ? 1 : oz)).toFixed(2);
    } else input.value = preferences[id];
  }
  drawWeek();
}

for (const id of fields) {
  const input = byId(id);
  input.addEventListener(id === "note" ? "input" : "change", async () => {
    let value = input.type === "checkbox" ? input.checked : input.value;
    if (["goal","serving","volume","snooze"].includes(id)) value = Number(value);
    if (id === "goal" || id === "serving") {
      if (!input.reportValidity() || !value) {
        input.value = +(preferences[id] / (preferences.unit === "ml" ? 1 : oz)).toFixed(2);
        return;
      }
      if (preferences.unit !== "ml") value *= oz;
    }
    if (["hours","start","end"].includes(id)) {
      const start = byId("start").value;
      const end = byId("end").value;
      if (!start || !end || (byId("hours").checked && start === end)) {
        byId("actionError").textContent = t("invalidHours");
        input.value = preferences[id];
        return;
      }
      await sendReminderAction({ action: "hours", hours: byId("hours").checked, start, end });
      return;
    }
    if (id === "native" && value) {
      value = await chrome.permissions.request({ permissions: ["notifications"] }).catch(() => false);
      input.checked = value;
      if (!value) byId("actionError").textContent = t("denied");
    }
    await chrome.storage.local.set({ [id]: value });
  });
}

byId("gotIt").onclick = () => chrome.storage.local.set({ welcome: false });
byId("settingsBtn").onclick = () => display("settings");
byId("weekBtn").onclick = () => display("week");
byId("back").onclick = () => display("home");
byId("preview").onclick = () => chrome.windows.create({ type: "popup", url: "alert.html?preview", width: 360, height: 440 });
for (const action of ["log", "undo"]) byId(action).onclick = () => sendReminderAction({ action });
byId("pause").onclick = async () => {
  const button = byId("pause");
  button.disabled = true;
  try {
    await sendReminderAction({ action: latestState.pausedMs ? "resume" : "pause" });
    await syncUIFromStorage();
  } finally {
    button.disabled = false;
  }
};
document.addEventListener("languagechange", draw);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  for (const [key, change] of Object.entries(changes)) preferences[key] = change.newValue ?? defaults[key];
  draw();
});
setInterval(draw, 60000);
async function initDashboard() {
  preferences = { ...defaults, ...await chrome.storage.local.get(null) };
  draw();
}
