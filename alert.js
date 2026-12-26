const sound = document.getElementById("alertSound");
const playBtn = document.getElementById("playSound");
const dismissBtn = document.getElementById("dismiss");
const snoozeBtn = document.getElementById("snooze");

const preview = location.search === "?preview";

async function refreshAlert() {
  const settings = { ...defaults, ...await chrome.storage.local.get(null) };
  applyTheme(settings.theme);
  document.querySelector(".alert-subtitle").textContent = settings.note || t("didYouDrink");
  dismissBtn.textContent = t("drankWater") + " · +" + volumeLabel(settings.serving, settings.unit);
  snoozeBtn.textContent = t("snooze") + " " + t("presetMinutes", settings.snooze);
  if (preview) document.querySelector("h1").textContent = t("preview");
  sound.volume = settings.volume / 100;
  if (!settings.soundEnabled) sound.pause();
  return settings;
}
document.addEventListener("languagechange", refreshAlert);
chrome.storage.onChanged.addListener(refreshAlert);

function tryPlay() {
  sound.play().catch(() => {
    playBtn.classList.remove("hidden");
  });
}

playBtn.addEventListener("click", async () => {
  const error = document.getElementById("soundError");
  try {
    await sound.play();
    error.classList.add("hidden");
    playBtn.classList.add("hidden");
    dismissBtn.focus();
  } catch {
    error.classList.remove("hidden");
  }
});

dismissBtn.addEventListener("click", () => {
  if (preview) return window.close();
  sendReminderAction({ action: "acknowledgeReminder" });
});

snoozeBtn.addEventListener("click", () => {
  if (preview) return window.close();
  sendReminderAction({ action: "snoozeReminder" });
});

(async () => {
  await initI18n();
  applyI18n();
  document.querySelector("h1").focus();
  const { soundEnabled, tone } = await refreshAlert();
  if (tone === "drop") sound.src = "drop.wav";
  if (soundEnabled !== false) tryPlay();
})();
