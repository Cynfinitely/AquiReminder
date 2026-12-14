import { readFileSync, readdirSync } from 'node:fs';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = readJson('manifest.json');
const base = readJson(`_locales/${manifest.default_locale}/messages.json`);
const tokens = (text) => [...new Set(text.match(/\$\d+/g) || [])].sort().join(' ');
const languages = readdirSync('_locales', { withFileTypes: true }).filter(d => d.isDirectory());
for (const { name } of languages) {
  const entries = readJson(`_locales/${name}/messages.json`);
  for (const key of new Set([...Object.keys(base), ...Object.keys(entries)])) {
    const message = entries[key]?.message;
    if (!base[key] || typeof message !== 'string' || !message.trim() ||
        tokens(message) !== tokens(base[key].message)) {
      throw new Error(`${name}/${key} has missing or invalid text or substitution tokens`);
    }
  }
}
console.log(`Validated ${languages.length} languages and ${Object.keys(base).length} messages`);
