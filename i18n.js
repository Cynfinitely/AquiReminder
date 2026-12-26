const SUPPORTED_LANGS = [
  { code: "en", label: "English" },
  { code: "tr", label: "Türkçe" },
  { code: "es", label: "Español" },
  { code: "de", label: "Deutsch" },
  { code: "fr", label: "Français" },
  { code: "fi", label: "Suomi" },
];

const STORAGE_KEY = "language";
const DEFAULT_LANG = "en";

let currentLang = DEFAULT_LANG;
let messages = {};

function normalizeLangCode(code) {
  if (typeof code !== "string" || !code) return DEFAULT_LANG;
  const base = code.split("-")[0].toLowerCase();
  return SUPPORTED_LANGS.some((l) => l.code === base) ? base : DEFAULT_LANG;
}

function detectBrowserLang() {
  if (typeof chrome !== "undefined" && chrome.i18n?.getUILanguage) {
    return normalizeLangCode(chrome.i18n.getUILanguage());
  }
  return normalizeLangCode(navigator.language);
}

let languageRevision = 0;
async function loadMessages(lang, revision = ++languageRevision) {
  const normalized = normalizeLangCode(lang);
  const url = chrome.runtime.getURL(`_locales/${normalized}/messages.json`);
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error("locale not found");
    const dictionary = await response.json();
    if (revision !== languageRevision) return;
    messages = dictionary;
    currentLang = normalized;
  } catch {
    if (normalized !== DEFAULT_LANG) {
      await loadMessages(DEFAULT_LANG, revision);
    }
  }
}

function t(key, ...args) {
  const entry = messages[key];
  if (!entry?.message) return key;
  let text = entry.message;
  args.forEach((arg, i) => {
    // Function replacer so "$" in args isn't treated as a replacement pattern.
    text = text.replaceAll(`$${i + 1}`, () => String(arg));
  });
  return text;
}

function getLanguage() {
  return currentLang;
}

function getSupportedLangs() {
  return SUPPORTED_LANGS;
}

async function initI18n() {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const lang = stored[STORAGE_KEY]
    ? normalizeLangCode(stored[STORAGE_KEY])
    : detectBrowserLang();
  await loadMessages(lang);
  document.documentElement.lang = currentLang;
}

async function setLanguage(lang) {
  const normalized = normalizeLangCode(lang);
  await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.language) return;
  await loadMessages(changes.language.newValue || detectBrowserLang());
  applyI18n();
  populateLanguageSelect();
  document.dispatchEvent(new Event("languagechange"));
});

function applyI18n() {
  document.documentElement.lang = currentLang;

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.placeholder = t(key);
  });
}

function populateLanguageSelect() {
  const select = document.getElementById("languageSelect");
  if (!select) return;

  select.innerHTML = "";
  SUPPORTED_LANGS.forEach(({ code, label }) => {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = label;
    if (code === currentLang) option.selected = true;
    select.appendChild(option);
  });
}

async function sendReminderAction(request) {
  const feedback = document.getElementById("actionError");
  feedback.textContent = "";
  try {
    if (await chrome.runtime.sendMessage(request)) return true;
  } catch {
    // Chrome can disconnect an extension page during a reload.
  }
  feedback.textContent = t("actionError");
}

const systemDark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === "auto" ? (systemDark.matches ? "dark" : "light") : theme;
}
systemDark.addEventListener("change", async () => {
  const { theme } = await chrome.storage.local.get("theme");
  applyTheme(theme || "auto");
});
