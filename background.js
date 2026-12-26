importScripts("constants.js");

async function setBadge(due) {
  if (due) await chrome.action.setBadgeBackgroundColor({ color: "#075e79" });
  await chrome.action.setBadgeText({ text: due ? "!" : "" });
}

async function alertWindow() {
  const contexts = await chrome.runtime.getContexts({
    documentUrls: [chrome.runtime.getURL("alert.html")],
  });
  for (const context of contexts) {
    const win = await chrome.windows.get(context.windowId).catch(() => null);
    if (win?.type === "popup") return win;
  }
}

async function showAlert() {
  const win = await alertWindow();
  if (win) {
    await chrome.windows.update(win.id, { focused: true });
  } else {
    await chrome.windows.create({
      url: "alert.html", type: "popup", focused: true, width: 360, height: 420,
    });
  }
}

async function closeAlert() {
  const win = await alertWindow();
  if (win) await chrome.windows.remove(win.id).catch(() => {});
}

const notificationId = "water";

function logEntry(state, undo = false) {
  const today = localDay();
  const days = { ...state.days };
  const entry = days[today] || { total: 0 };
  const total = undo ? entry.total - (entry.last || 0) : entry.total + state.serving;
  days[today] = { total: Math.max(0, total), last: undo ? 0 : state.serving, goal: state.goal };
  return days;
}

async function clearNotice() {
  if (chrome.notifications) await chrome.notifications.clear(notificationId).catch(() => {});
  await closeAlert();
}

async function schedule(intervalMinutes, delayMinutes, options = {}) {
  const settings = { ...defaults, ...await chrome.storage.local.get(null), ...options.patch };
  const requestedAt = options.requestedAt ?? Date.now() + delayMinutes * 60000;
  const dueAt = nextAllowed(Math.max(requestedAt, Date.now()), settings);
  const previous = await chrome.alarms.get(ALARM_ID);
  await chrome.alarms.create(ALARM_ID, { when: dueAt });
  try {
    await chrome.storage.local.set({
      intervalMinutes, preferredMinutes: intervalMinutes, delayMinutes, dueAt,
      requestedAt, alertPending: false, pausedMs: null, snoozed: false, ...options.patch,
    });
  } catch (error) {
    if (previous) await chrome.alarms.create(ALARM_ID, { when: previous.scheduledTime });
    else await chrome.alarms.clear(ALARM_ID);
    throw error;
  }
  await setBadge(false);
  await clearNotice();
}

async function deliver(state) {
  if (state.native && chrome.notifications) {
    try {
      const language = typeof state.language === "string" ? state.language : chrome.i18n.getUILanguage();
      const code = language.split("-")[0];
      const locale = ["en","de","fr","es","fi","tr"].includes(code) ? code : "en";
      const response = await fetch(chrome.runtime.getURL("_locales/" + locale + "/messages.json"));
      const dictionary = await response.json();
      await chrome.notifications.create(notificationId, {
        type: "basic", title: "AquiReminder", iconUrl: "icons/128.png",
        message: state.note || dictionary.timeToHydrate.message, silent: !state.soundEnabled,
      });
      return;
    } catch (error) {
      console.warn("Notification unavailable", error);
    }
  }
  await showAlert();
}

async function markDue() {
  const state = { ...defaults, ...await chrome.storage.local.get(null) };
  const now = Date.now();
  if (nextAllowed(now, state) > now) {
    return schedule(state.intervalMinutes, state.delayMinutes || state.intervalMinutes, {
      requestedAt: now, patch: { snoozed: !!state.snoozed },
    });
  }
  await chrome.storage.local.set({ alertPending: true });
  await setBadge(true);
  await deliver(state);
}

async function handleMessage(request) {
  const state = { ...defaults, ...await chrome.storage.local.get(null) };
  const minutes = validateMinutes(state.intervalMinutes);
  const delay = validateMinutes(state.delayMinutes) || minutes;
  const patch = { snoozed: !!state.snoozed };
  switch (request.action) {
    case "log":
    case "undo":
      return chrome.storage.local.set({ days: logEntry(state, request.action === "undo") });
    case "hours": {
      const { hours, start, end } = request;
      if (![start, end].every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
          (hours && start === end)) throw Error("Invalid hours");
      const changes = { hours, start, end };
      if (!minutes || state.pausedMs) return chrome.storage.local.set(changes);
      const now = Date.now();
      if (state.alertPending && nextAllowed(now, changes) === now) return chrome.storage.local.set(changes);
      return schedule(minutes, delay, {
        requestedAt: state.requestedAt || state.dueAt || now, patch: { ...patch, ...changes },
      });
    }
    case "setAlarm": {
      const value = validateMinutes(request.minutes);
      if (!value) throw Error("Invalid interval");
      return schedule(value, value);
    }
    case "clearAlarm":
      if (minutes) await chrome.storage.local.set({ preferredMinutes: minutes });
      await chrome.storage.local.remove(["intervalMinutes", "delayMinutes", "dueAt", "alertPending",
        "alertWindowId", "pausedMs", "requestedAt", "snoozed"]);
      await chrome.alarms.clear(ALARM_ID);
      await setBadge(false);
      return clearNotice();
    case "pause":
      if (!minutes || state.alertPending || state.pausedMs) return;
      await chrome.storage.local.set({ pausedMs: Math.max(1000, (state.requestedAt || state.dueAt) - Date.now()) });
      return chrome.alarms.clear(ALARM_ID);
    case "resume":
      if (!minutes || !state.pausedMs) return;
      return schedule(minutes, delay, { requestedAt: Date.now() + state.pausedMs, patch });
  }
  if (!state.alertPending || !minutes) return;
  if (request.action === "reopenAlert") return showAlert();
  if (request.action === "snoozeReminder") {
    return schedule(minutes, state.snooze, { patch: { snoozed: true } });
  }
  if (request.action === "acknowledgeReminder") {
    return schedule(minutes, minutes, { patch: { days: logEntry(state) } });
  }
}

// Handle toolbar and window actions in arrival order, including double clicks.
let pending = Promise.resolve();
function enqueue(work) {
  const result = pending.then(work);
  pending = result.catch(console.error);
  return result;
}
chrome.runtime.onMessage.addListener((request, sender, respond) => {
  enqueue(() => handleMessage(request)).then(() => respond(true), () => respond(false));
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_ID) return;
  enqueue(async () => {
    const state = await chrome.storage.local.get(null);
    if (!validateMinutes(state.intervalMinutes) || state.pausedMs || state.alertPending || state.dueAt > Date.now()) return;
    await markDue();
  });
});

async function repairSchedule() {
  const state = { ...defaults, ...await chrome.storage.local.get(null) };
  const minutes = validateMinutes(state.intervalMinutes);
  await setBadge(Boolean(minutes && state.alertPending));
  if (!minutes || state.pausedMs) return chrome.alarms.clear(ALARM_ID);
  if (state.alertPending) return markDue();
  const alarm = await chrome.alarms.get(ALARM_ID);
  const dueAt = Number.isFinite(state.dueAt) && state.dueAt > 0
    ? state.dueAt : (alarm?.scheduledTime || Date.now() + minutes * 60000);
  if (dueAt <= Date.now()) return markDue();
  const when = nextAllowed(dueAt, state);
  if (alarm?.scheduledTime !== when) await chrome.alarms.create(ALARM_ID, { when });
  await chrome.storage.local.set({ dueAt: when, delayMinutes: validateMinutes(state.delayMinutes) || minutes });
}

function bindNotifications() {
  chrome.notifications?.onClicked.addListener(id => {
    if (id === notificationId) enqueue(() => handleMessage({ action: "reopenAlert" }));
  });
}
bindNotifications();
chrome.permissions.onAdded.addListener(bindNotifications);
chrome.runtime.onStartup.addListener(() => enqueue(repairSchedule));
chrome.runtime.onInstalled.addListener(details => enqueue(async () => {
  if (details.reason === "install") await chrome.storage.local.set({ welcome: true });
  await repairSchedule();
}));
