let countdownInterval = null;
let currentPeriodMinutes = null;
let isDue = false;
let selectedPresetMinutes = null;

const inputEl = document.getElementById("id_Sec");
const setBtn = document.getElementById("id_Set");
const errorEl = document.getElementById("error");
const rangeHintEl = document.getElementById("rangeHint");
const clearBtn = document.getElementById("id_Clear");
const ackBtn = document.getElementById("id_Ack");
const reopenBtn = document.getElementById("id_Reopen");
const snoozeBtn = document.getElementById("id_Snooze");
const intervalInfoEl = document.getElementById("intervalInfo");
const nextAtEl = document.getElementById("nextAt");
const setReminderEl = document.getElementById("setReminder");
const remainingTimeEl = document.getElementById("remainingTime");
const countdownSectionEl = document.getElementById("countdownSection");
const dueSectionEl = document.getElementById("dueSection");
const timeEl = document.getElementById("time");
const presetChips = document.querySelectorAll(".chip");
const languageSelect = document.getElementById("languageSelect");

function setInputInvalid(isInvalid) {
  inputEl.setAttribute("aria-invalid", isInvalid ? "true" : "false");
}

function hideError() {
  errorEl.textContent = "";
  errorEl.style.display = "none";
  setInputInvalid(false);
}

function showError() {
  errorEl.textContent = t("validationError", MIN_MINUTES, MAX_MINUTES);
  errorEl.style.display = "block";
  setInputInvalid(true);
}

function refreshChipLabels() {
  presetChips.forEach((chip) => {
    chip.textContent = t("presetMinutes", chip.dataset.minutes);
  });
}

function selectChip(minutes) {
  selectedPresetMinutes = minutes;
  presetChips.forEach((chip) => {
    const selected = parseInt(chip.dataset.minutes, 10) === minutes;
    chip.classList.toggle("chip--active", selected);
    chip.setAttribute("aria-pressed", selected ? "true" : "false");
  });
}

function clearChipSelection() {
  selectedPresetMinutes = null;
  presetChips.forEach((chip) => {
    chip.classList.remove("chip--active");
    chip.setAttribute("aria-pressed", "false");
  });
}

function formatRemaining(scheduledTime) {
  const ms = scheduledTime - Date.now();
  if (ms <= 0) return "0:00";
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => n.toString().padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

function formatClockTime(scheduledTime) {
  return new Date(scheduledTime).toLocaleTimeString(getLanguage(), {
    hour: "numeric",
    minute: "2-digit",
  });
}

function updateProgressRing(scheduledTime, periodMinutes) {
  const period = periodMinutes || currentPeriodMinutes;
  if (!period) return;
  const totalMs = period * 60 * 1000;
  const remainingMs = Math.max(0, scheduledTime - Date.now());
  const progress = Math.min(1, Math.max(0, 1 - remainingMs / totalMs));
  document.documentElement.style.setProperty("--progress", progress);
}

function updateCountdown(scheduledTime, periodMinutes) {
  timeEl.textContent = formatRemaining(scheduledTime);
  nextAtEl.textContent = t("nextAt", formatClockTime(scheduledTime));
  updateProgressRing(scheduledTime, periodMinutes);
}

function stopCountdown() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
}

function showIdleUI() {
  setReminderEl.classList.remove("hidden");
  remainingTimeEl.classList.add("hidden");
  currentPeriodMinutes = null;
  isDue = false;
  stopCountdown();
  document.documentElement.style.setProperty("--progress", 0);
  nextAtEl.textContent = "";
}

function showActiveShell(periodMinutes) {
  setReminderEl.classList.add("hidden");
  remainingTimeEl.classList.remove("hidden");
  currentPeriodMinutes = periodMinutes;
}

function showCountdownMode() {
  countdownSectionEl.classList.remove("hidden");
  dueSectionEl.classList.add("hidden");
  isDue = false;
  if (currentPeriodMinutes) {
    intervalInfoEl.textContent = t("repeatsEvery", currentPeriodMinutes);
  }
}

function showDueMode() {
  countdownSectionEl.classList.add("hidden");
  dueSectionEl.classList.remove("hidden");
  isDue = true;
  stopCountdown();
  document.documentElement.style.setProperty("--progress", 1);
}

let latestState = {};
let renderVersion = 0;

async function syncUIFromStorage() {
  const version = ++renderVersion;
  const state = await chrome.storage.local.get(["intervalMinutes", "alertPending", "dueAt", "delayMinutes"]);
  const minutes = validateMinutes(state.intervalMinutes);
  if (minutes && !state.alertPending && !state.dueAt) {
    state.dueAt = (await chrome.alarms.get(ALARM_ID))?.scheduledTime;
  }
  if (version !== renderVersion) return;
  const previousFocus = document.activeElement;
  latestState = state;
  stopCountdown();
  if (!minutes) {
    showIdleUI();
  } else {
    showActiveShell(minutes);
    if (state.alertPending) {
      showDueMode();
    } else {
      showCountdownMode();
      if (state.dueAt) {
        const tick = () => updateCountdown(state.dueAt, state.delayMinutes || minutes);
        tick();
        countdownInterval = setInterval(tick, 1000);
      }
    }
  }
  if (previousFocus.closest(".hidden")) {
    (minutes ? (state.alertPending ? ackBtn : countdownSectionEl.querySelector("h2")) : inputEl).focus();
  }
}

function refreshDynamicText() {
  rangeHintEl.textContent = t("rangeHint", MIN_MINUTES, MAX_MINUTES);
  refreshChipLabels();
  if (errorEl.style.display === "block") {
    errorEl.textContent = t("validationError", MIN_MINUTES, MAX_MINUTES);
  }
  if (isDue) return;
  if (currentPeriodMinutes) {
    intervalInfoEl.textContent = t("repeatsEvery", currentPeriodMinutes);
    if (latestState.dueAt) updateCountdown(latestState.dueAt, latestState.delayMinutes);
  }
}

inputEl.addEventListener("input", () => {
  const minutes = validateMinutes(inputEl.value);
  setBtn.disabled = minutes === null;
  if ((inputEl.value !== "" || inputEl.validity.badInput) && minutes === null) {
    showError();
  } else {
    hideError();
  }
  if (minutes === selectedPresetMinutes) return;
  if (minutes === null) {
    clearChipSelection();
    return;
  }
  const matchingChip = [...presetChips].find(
    (chip) => parseInt(chip.dataset.minutes, 10) === minutes
  );
  if (matchingChip) {
    selectChip(minutes);
  } else {
    clearChipSelection();
  }
});

inputEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !setBtn.disabled) {
    setBtn.click();
  }
});

setBtn.addEventListener("click", () => {
  const minutes = validateMinutes(inputEl.value);
  if (minutes === null) {
    showError();
    return;
  }
  sendReminderAction({ action: "setAlarm", minutes });
});

presetChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const minutes = parseInt(chip.dataset.minutes, 10);
    inputEl.value = minutes;
    setBtn.disabled = false;
    hideError();
    selectChip(minutes);
  });
});

clearBtn.addEventListener("click", () => {
  sendReminderAction({ action: "clearAlarm" });
  hideError();
});

ackBtn.addEventListener("click", () => {
  sendReminderAction({ action: "acknowledgeReminder" });
});

reopenBtn.addEventListener("click", () => {
  sendReminderAction({ action: "reopenAlert" });
});

snoozeBtn.addEventListener("click", () => {
  sendReminderAction({ action: "snoozeReminder" });
});

languageSelect.addEventListener("change", async () => {
  await setLanguage(languageSelect.value);
  refreshDynamicText();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.intervalMinutes || changes.alertPending || changes.dueAt) {
    syncUIFromStorage();
  }
});

(async () => {
  await initI18n();
  applyI18n();
  populateLanguageSelect();
  refreshDynamicText();
  selectChip(30);
  inputEl.value = "30";
  setBtn.disabled = false;
  await syncUIFromStorage();
})();
