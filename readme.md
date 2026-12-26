# AquiReminder

[Install AquiReminder from the Chrome Web Store](https://chromewebstore.google.com/detail/aquireminder/hldalhacphicadobkjkjlnaojdeipmbe).

Choose a reminder interval and log water directly from the toolbar. **I drank water!** records one serving and restarts the timer. **Snooze** delays the reminder without logging a drink. Pause preserves the remaining time. **Week** shows the last seven days and your goal streak.

In **Settings**, choose a daily goal and serving size in millilitres or US fluid ounces. Set reminder hours, pick a sound, preview a message, or enable optional Chrome notifications. The system controls native notification sounds. Your progress stays on this device.

## Development installation (unpacked)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Pin AquiReminder and pick an interval (1–480 minutes).

When a reminder is due the toolbar icon shows `!`. Choose **I drank water!** to start the next interval, or snooze for your selected duration.

## Development

The extension has no build step. `package.json` only holds dev tooling (git hooks, checks and browser tests); `npm install` once to enable the hooks.

- `npm run check:locales` — validates `manifest.json` and that every locale has the same keys as `en`.
- Agent and contributor rules: [`AGENTS.md`](AGENTS.md).

Chrome 116 or later is required. [Privacy policy](PRIVACY.md).

Run `npm run package:store` to build the versioned Web Store ZIP in `dist/`. Install the test browser with `npx playwright install chromium`, then run `npm run test:extension` to test the extracted ZIP in Chrome for Testing. On headless Linux use `xvfb-run -a npm run test:extension`.
