import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const exec = promisify(execFile);
const execText = async (bin, ...args) => (await exec(bin, args, { timeout: 30_000 })).stdout.trim();
const adb = (...args) => execText('adb', '-s', 'emulator-5554', ...args);
const app = 'com.rabbittree.app';
const receiver = 'fixture.calendar';
const apiOrigin = 'https://rabbit-fixture.invalid';
const fixture = {
  id: 'calendar-fixture', title: 'Native fixture show', clubName: '', city: 'Fixture Town',
  venueName: 'Fixture Hall', address: '', startDate: '2028-03-12', startTime: '09:30',
  endDate: '2028-03-13', endTime: '', entryDeadline: null, cancelled: false, notes: 'Private canary omitted.',
};
async function poll(description, job, max = 24) {
  let last;
  for (let i = 0; i < max; ++i) {
    try { const hit = await job(); if (hit) return hit; }
    catch (error) { last = error; }
    await sleep(1_200);
  }
  throw new Error(description, { cause: last });
}
assert.equal(await adb('get-state'), 'device');
const apks = (await readdir('native-artifacts')).filter(name => name.endsWith('-debug.apk'));
assert.equal(apks.length, 1);
const installed = [];
let browser, port;
try {
  await adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
  await adb('shell', 'svc', 'wifi', 'disable');
  await adb('shell', 'wm', 'dismiss-keyguard');
  for (const [id, path] of [[receiver, join(process.env.RUNNER_TEMP, 'calendar-receiver', 'signed.apk')],
    [app, join('native-artifacts', apks[0])]]) {
    assert.match(await adb('install', path), /Success/);
    installed.push(id);
  }
  const activity = (await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-a',
    'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', app)).split(/\r?\n/).at(-1);
  assert.match(activity, /^com\.rabbittree\.app\/[A-Za-z0-9_.$]+$/);
  assert.match(await adb('shell', 'am', 'start', '-W', '-n', activity), /^Status: ok$/m);
  const socket = await poll('Debug WebView did not expose its own socket', async () => {
    const pid = await adb('shell', 'pidof', app);
    if (!/^\d+$/.test(pid)) return;
    const sock = 'webview_devtools_remote_' + pid;
    const entries = await adb('shell', 'cat', '/proc/net/unix');
    if (entries.split(/\r?\n/).some(line => line.endsWith('@' + sock))) return sock;
  });
  port = await adb('forward', 'tcp:0', 'localabstract:' + socket);
  assert.match(port, /^\d+$/);
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 30_000 });
  const [context] = browser.contexts();
  const page = await poll('The embedded app webpage did not open', () =>
    context.pages().find(p => new URL(p.url()).hostname === 'localhost'));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === 'https://localhost') return route.continue();
    if (url.origin === apiOrigin && url.pathname === '/api/v1/public/shows/calendar-fixture') {
      return route.fulfill({ json: fixture, headers: { 'access-control-allow-origin': 'https://localhost' } });
    }
    return route.abort();
  });
  await page.goto('https://localhost/shows/calendar-fixture', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.getByRole('heading', { name: fixture.title, exact: true }).waitFor({ timeout: 30_000 });
  assert.equal(await page.evaluate(() => window.Capacitor?.getPlatform()), 'android');
  console.log('Embedded public route rendered from intercepted synthetic fixture.');
  await page.getByRole('button', { name: 'Download calendar event', exact: true }).click({ timeout: 15_000 });
  const box = await poll('Android chooser did not expose the independent receiver', async () => {
    const xml = '/data/local/tmp/calendar-fixture-chooser.xml';
    await adb('shell', 'rm', '-f', xml);
    await adb('shell', 'uiautomator', 'dump', xml);
    const content = await adb('shell', 'cat', xml);
    for (const node of content.matchAll(/<node\b[^>]*>/g)) {
      if (!/(?:text|content-desc)="Calendar fixture receiver"/.test(node[0])) continue;
      const coords = /\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node[0]);
      if (coords) return coords.slice(1).map(Number);
    }
  }, 12);
  await adb('shell', 'input', 'tap', String(Math.floor((box[0] + box[2]) / 2)), String(Math.floor((box[1] + box[3]) / 2)));
  const got = await poll('Share receiver did not record bytes', async () => JSON.parse(
    await adb('shell', 'run-as', receiver, 'cat', 'files/result.json')));
  assert.equal(got.error, undefined);
  assert.equal(got.action, 'android.intent.action.SEND');
  assert.equal(got.scheme, 'content');
  assert.equal(got.authority, app + '.fileprovider');
  assert.equal(got.filename, 'rabbittree-show.ics');
  assert.match(got.mime, /^(text\/calendar|application\/octet-stream|\*\/\*)$/);
  const bytes = Buffer.from(got.bytes, 'base64');
  const ics = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  assert.ok(!/(^|[^\r])\n/.test(ics), 'Expected RFC calendar CRLF line endings');
  const calendar = ics.replace(/\r\n /g, '');
  for (const line of [
    'BEGIN:VCALENDAR', 'DTSTART;VALUE=DATE:20280312', 'DTEND;VALUE=DATE:20280314',
    'SUMMARY:Native fixture show', 'LOCATION:Fixture Hall\\, Fixture Town',
    'URL:https://rabbit-fixture.invalid/shows/calendar-fixture', 'END:VCALENDAR',
  ]) assert.ok(calendar.split('\r\n').includes(line), 'Missing calendar fixture record: ' + line);
  assert.match(calendar, /Published start time: 09:30/);
  assert.ok(!calendar.includes('Private canary'));
  console.log(JSON.stringify({ filename: got.filename, mime: got.mime, byteLength: bytes.length,
    checked: ['actual Capacitor public route button', 'system chooser', 'separate receiving package', 'ContentResolver readable URI',
      'calendar content and public link'], physicalDeviceVerified: false }));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (port) await adb('forward', '--remove', 'tcp:' + port).catch(() => {});
  for (const id of installed.reverse()) await adb('uninstall', id).catch(() => {});
}
