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

async function schedule(intervalMinutes, delayMinutes) {
  const dueAt = Date.now() + delayMinutes * 60000;
  const previous = await chrome.alarms.get(ALARM_ID);
  await chrome.alarms.create(ALARM_ID, { when: dueAt });
  try {
    await chrome.storage.local.set({ intervalMinutes, preferredMinutes: intervalMinutes, delayMinutes, dueAt, alertPending: false });
  } catch (error) {
    if (previous) await chrome.alarms.create(ALARM_ID, { when: previous.scheduledTime });
    else await chrome.alarms.clear(ALARM_ID);
    throw error;
  }
  await setBadge(false);
}

async function markDue() {
  await chrome.storage.local.set({ alertPending: true });
  await setBadge(true);
  await showAlert();
}

async function handleMessage(request) {
  if (request.action === "setAlarm") {
    const minutes = validateMinutes(request.minutes);
    if (minutes === null) return;
    await schedule(minutes, minutes);
    await closeAlert();
    return;
  }
  if (request.action === "clearAlarm") {
    const { intervalMinutes } = await chrome.storage.local.get("intervalMinutes");
    const minutes = validateMinutes(intervalMinutes);
    if (minutes) await chrome.storage.local.set({ preferredMinutes: minutes });
    await chrome.storage.local.remove(["intervalMinutes", "delayMinutes", "dueAt", "alertPending", "alertWindowId"]);
    await chrome.alarms.clear(ALARM_ID);
    await setBadge(false);
    await closeAlert();
    return;
  }
  const state = await chrome.storage.local.get(["intervalMinutes", "alertPending"]);
  const minutes = validateMinutes(state.intervalMinutes);
  if (!state.alertPending || minutes === null) return;
  if (request.action === "reopenAlert") {
    await showAlert();
  } else if (["acknowledgeReminder", "snoozeReminder"].includes(request.action)) {
    await schedule(minutes, request.action === "snoozeReminder" ? SNOOZE_MINUTES : minutes);
    await closeAlert();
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
    const state = await chrome.storage.local.get(["intervalMinutes", "dueAt", "alertPending"]);
    if (!validateMinutes(state.intervalMinutes) || state.alertPending || state.dueAt > Date.now()) return;
    await markDue();
  });
});

async function repairSchedule() {
  const state = await chrome.storage.local.get(["intervalMinutes", "alertPending", "dueAt", "delayMinutes"]);
  const minutes = validateMinutes(state.intervalMinutes);
  await setBadge(Boolean(minutes && state.alertPending));
  if (!minutes) return;
  if (state.alertPending) return showAlert();
  const alarm = await chrome.alarms.get(ALARM_ID);
  const dueAt = Number.isFinite(state.dueAt) && state.dueAt > 0 ? state.dueAt : (alarm?.scheduledTime || Date.now() + minutes * 60000);
  if (dueAt <= Date.now()) return markDue();
  await chrome.storage.local.set({ dueAt, delayMinutes: validateMinutes(state.delayMinutes) || minutes });
  if (alarm?.scheduledTime !== dueAt) await chrome.alarms.create(ALARM_ID, { when: dueAt });
}
chrome.runtime.onStartup.addListener(() => enqueue(repairSchedule));
chrome.runtime.onInstalled.addListener(() => enqueue(repairSchedule));
