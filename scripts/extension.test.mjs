import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

test('packaged reminder lifecycle, recovery, preferences and toolbar layout', { timeout: 150000 }, async t => {
  const temp = await mkdtemp(join(tmpdir(), 'aqui-browser-'));
  const extension = join(temp, 'extension');
  const profile = join(temp, 'profile');
  await mkdir(extension);
  const { version } = JSON.parse(await readFile('manifest.json', 'utf8'));
  execFileSync('unzip', ['-q', `dist/AquiReminder-${version}.zip`, '-d', extension]);
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(temp, { recursive: true, force: true });
  });
  async function launch() {
    browser = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', headless: false,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
    const page = await browser.newPage();
    await page.goto(new URL('popup.html', worker.url()).href);
    await page.waitForFunction(() => document.querySelector('#languageSelect').options.length === 6);
    return { worker, page };
  }
  let { worker, page } = await launch();
  assert.deepEqual(await page.evaluate(() => {
    const hours = { hours: true, start: '22:00', end: '06:00' };
    return [1, 6, 12, 22].map(hour => new Date(nextAllowed(new Date(2026, 0, 1, hour).getTime(), hours)).getHours());
  }), [1, 22, 22, 22]);
  const storage = () => page.evaluate(() => chrome.storage.local.get(null));
  const alarm = () => page.evaluate(() => chrome.alarms.get('alarm_001'));
  await page.click('#settingsBtn');
  await page.selectOption('#languageSelect', 'de');
  await page.waitForFunction(() => document.documentElement.lang === 'de');
  await worker.evaluate(() => chrome.action.openPopup());
  await page.waitForFunction(() => chrome.extension.getViews({ type: 'popup' }).some(view => view.document.querySelector('#frequency')));
  const layout = await page.evaluate(() => {
    const view = chrome.extension.getViews({ type: 'popup' })[0];
    const doc = view.document;
    return { width: view.innerWidth, overflow: doc.documentElement.scrollWidth > view.innerWidth,
      headingWidth: doc.querySelector('#frequency').getBoundingClientRect().width };
  });
  assert.ok(layout.width >= 320 && layout.headingWidth > 120 && !layout.overflow, JSON.stringify(layout));
  await page.bringToFront();
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (...args) => {
      if (String(args[0]).includes('/fr/')) await new Promise(resolve => { window.releaseFrench = resolve; });
      return original(...args);
    };
  });
  await page.selectOption('#languageSelect', 'fr');
  await page.waitForFunction(() => !!window.releaseFrench);
  await page.selectOption('#languageSelect', 'fi');
  await page.waitForFunction(() => document.documentElement.lang === 'fi');
  await page.evaluate(() => window.releaseFrench());
  await page.selectOption('#theme', 'dark');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.selectOption('#unit', 'fl oz');
  await page.waitForFunction(() => document.querySelector('#serving').value === '8.45');
  await page.selectOption('#unit', 'ml');
  await page.selectOption('#tone', 'drop');
  await page.fill('#note', 'Keep going!');
  const example = browser.waitForEvent('page');
  await page.click('#preview');
  const preview = await example;
  await preview.waitForFunction(() => document.querySelector('.alert-subtitle').textContent === 'Keep going!');
  await preview.click('#dismiss');
  assert.equal((await storage()).intervalMinutes, undefined);
  assert.equal((await storage()).days, undefined);
  await page.locator('#soundEnabled').uncheck();
  await page.click('#back');
  await page.click('#log');
  await page.waitForFunction(() => document.querySelector('#total').textContent.includes('250'));
  await page.click('#undo');
  await page.click('#weekBtn');
  assert.equal(await page.locator('.day').count(), 7);
  await page.click('#back');
  await worker.evaluate(() => {
    globalThis.originalCreate = chrome.alarms.create;
    chrome.alarms.create = async () => { throw Error('Simulated rejection'); };
  });
  await page.click('#id_Set');
  await page.locator('#actionError:visible').waitFor();
  assert.equal((await storage()).intervalMinutes, undefined);
  assert.equal(await alarm(), undefined);
  await worker.evaluate(() => { chrome.alarms.create = globalThis.originalCreate; });
  await page.click('#id_Set');
  await page.locator('#time:visible').waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'fi');
  await page.click('#pause');
  await page.waitForFunction(async () => !(await chrome.alarms.get('alarm_001')));
  await page.click('#pause');
  await page.waitForFunction(async () => !!(await chrome.alarms.get('alarm_001')));
  await page.waitForFunction(async () => !(await chrome.storage.local.get('pausedMs')).pausedMs);
  const initial = await storage();
  await page.click('#editInterval');
  await page.fill('#id_Sec', '8');
  await page.click('#cancelEdit');
  assert.equal((await storage()).dueAt, initial.dueAt);
  await page.click('#editInterval');
  await page.fill('#id_Sec', '1');
  await page.click('#id_Set');
  await page.locator('#time:visible').waitFor();
  const updated = await storage();
  assert.equal(updated.intervalMinutes, 1);
  assert.equal((await alarm()).scheduledTime, updated.dueAt);

  // Simulate older/corrupt settings, retaining Chrome's valid scheduled alarm.
  await page.evaluate(() => chrome.storage.local.set({ dueAt: 'invalid', language: 42 }));
  await browser.close();
  ({ worker, page } = await launch());
  await page.waitForFunction(async () => Number.isFinite((await chrome.storage.local.get('dueAt')).dueAt));
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal((await storage()).soundEnabled, false);
  assert.equal((await alarm()).scheduledTime, (await storage()).dueAt);
  const alert = await browser.waitForEvent('page', { timeout: 80000 });
  await alert.waitForFunction(() => document.activeElement.tagName === 'H1');
  assert.ok(await alert.locator('audio').evaluate(audio => audio.paused));
  await alert.keyboard.press('Enter');
  await alert.keyboard.press('Space');
  assert.equal((await storage()).alertPending, true);
  await page.click('#settingsBtn');
  await page.selectOption('#languageSelect', 'de');
  await alert.waitForFunction(() => document.documentElement.lang === 'de');
  await worker.evaluate(() => {
    globalThis.originalCreate = chrome.alarms.create;
    chrome.alarms.create = async () => { throw Error('Simulated rejection'); };
  });
  for (const selector of ['#snooze', '#dismiss']) {
    await alert.click(selector);
    await alert.locator('#actionError:visible').waitFor();
    assert.equal((await storage()).alertPending, true);
    assert.equal(await alarm(), undefined);
  }
  await worker.evaluate(() => { chrome.alarms.create = globalThis.originalCreate; });
  await alert.click('#snooze');
  await page.waitForFunction(async () => (await chrome.storage.local.get('snoozed')).snoozed);
  assert.equal((await storage()).delayMinutes, 5);
  await page.locator('#soundEnabled').check();
  await page.click('#back');
  // Bring the next reminder forward after exercising one actual alarm.
  await browser.addInitScript(() => { HTMLMediaElement.prototype.play = () => Promise.reject(Error('Playback blocked')); });
  const next = browser.waitForEvent('page');
  await worker.evaluate(() => enqueue(markDue));
  const retry = await next;
  await retry.click('#playSound');
  await retry.locator('#soundError:visible').waitFor();
  await retry.evaluate(() => { HTMLMediaElement.prototype.play = () => Promise.resolve(); });
  await retry.click('#playSound');
  await retry.locator('#soundError').waitFor({ state: 'hidden' });
  await retry.click('#dismiss');
  await page.locator('#time:visible').waitFor();
  assert.equal((await storage()).delayMinutes, 1);
  await page.click('#id_Clear');
  await page.locator('#id_Set:visible').waitFor();
  assert.equal(await alarm(), undefined);
  assert.equal((await storage()).preferredMinutes, 1);
});
