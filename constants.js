// Shared by background.js (importScripts) and popup.js (<script>).
const ALARM_ID = "alarm_001";
const MIN_MINUTES = 1;
const MAX_MINUTES = 480;


function validateMinutes(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const minutes = Number(value);
  if (
    value === "" ||
    value === null ||
    !Number.isInteger(minutes) ||
    minutes < MIN_MINUTES ||
    minutes > MAX_MINUTES
  ) {
    return null;
  }
  return minutes;
}

const defaults = {
  goal: 2000, serving: 250, unit: "ml", theme: "auto",
  soundEnabled: true, tone: "classic", volume: 65, snooze: 5,
  hours: false, start: "09:00", end: "17:00", native: false, note: "",
  days: {},
};

function localDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
}

function nextAllowed(timestamp, settings) {
  const { hours, start, end } = settings;
  if (!hours || start === end) return timestamp;
  const date = new Date(timestamp);
  const time = date.toTimeString().slice(0, 5);
  const inside = start < end ? time >= start && time < end : time >= start || time < end;
  if (inside) return timestamp;
  if (time >= end && start < end) date.setDate(date.getDate() + 1);
  const [hour, minute] = start.split(":").map(Number);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

function volumeLabel(ml, unit) {
  const amount = unit === "ml" ? ml : ml / 29.5735295625;
  return amount.toLocaleString(getLanguage(), { maximumFractionDigits: 1 }) + " " + unit;
}
