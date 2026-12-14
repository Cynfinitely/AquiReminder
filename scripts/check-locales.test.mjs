import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

test('translations allow reordered arguments and require nonblank text and every argument', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'aqui-locales-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const write = (file, value) => writeFileSync(join(cwd, file), JSON.stringify(value));
  write('manifest.json', { default_locale: 'en' });
  for (const lang of ['en', 'fi']) mkdirSync(join(cwd, '_locales', lang), { recursive: true });
  write('_locales/en/messages.json', { range: { message: '$1 to $2' } });
  for (const [message, status] of [['$2 / $1', 0], ['   ', 1], ['$1', 1]]) {
    write('_locales/fi/messages.json', { range: { message } });
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./check-locales.mjs', import.meta.url))], { cwd, encoding: 'utf8' });
    assert.equal(result.status, status);
    if (status) assert.match(result.stderr, /fi\/range/);
  }
});
