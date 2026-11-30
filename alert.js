const sound = document.getElementById("alertSound");
const playBtn = document.getElementById("playSound");
const dismissBtn = document.getElementById("dismiss");
const snoozeBtn = document.getElementById("snooze");

function tryPlay() {
  sound.play().catch(() => {
    playBtn.classList.remove("hidden");
  });
}

playBtn.addEventListener("click", () => {
  sound.play().then(() => playBtn.classList.add("hidden")).catch(() => playBtn.focus());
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
  dismissBtn.focus();
  tryPlay();
})();
