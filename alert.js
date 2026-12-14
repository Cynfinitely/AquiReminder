const sound = document.getElementById("alertSound");
const playBtn = document.getElementById("playSound");
const dismissBtn = document.getElementById("dismiss");
const snoozeBtn = document.getElementById("snooze");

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
  sendReminderAction({ action: "acknowledgeReminder" });
});

snoozeBtn.addEventListener("click", () => {
  sendReminderAction({ action: "snoozeReminder" });
});

(async () => {
  await initI18n();
  applyI18n();
  document.querySelector("h1").focus();
  const { soundEnabled } = await chrome.storage.local.get("soundEnabled");
  if (soundEnabled !== false) tryPlay();
})();
