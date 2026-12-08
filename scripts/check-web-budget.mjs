import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dir = new URL('../apps/web/dist/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dir), 'utf8'));
const files = new Set();
const seen = new Set();
function add(key) {
  if (seen.has(key)) return;
  const entry = manifest[key];
  if (!entry) throw new Error(`Missing manifest entry: ${key}`);
  seen.add(key);
  if (entry.file?.endsWith('.js')) files.add(entry.file);
  for (const child of entry.imports ?? []) add(child);
}
const critical = ['index.html', 'src/pages/AuthPage.tsx', 'src/pages/DashboardPage.tsx'];
const totals = [];
for (const name of critical) {
  add(name);
  const bytes = [...files].reduce((sum, file) => sum + gzipSync(readFileSync(new URL(file, dir))).length, 0);
  totals.push([name, bytes]);
}
const max = 220 * 1024;
for (const [name, bytes] of totals) console.log(`Startup through ${name}: ${Math.round(bytes / 1024)} KiB gzip`);
const last = totals.at(-1)?.[1];
if (last === undefined || last > max) throw new Error(`Startup JavaScript budget is ${max} gzip bytes`);
