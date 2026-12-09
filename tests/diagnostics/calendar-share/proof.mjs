import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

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
let wire, port;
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
  const target = await poll('The embedded app webpage did not open', async () => {
    const response = await fetch('http://127.0.0.1:' + port + '/json/list');
    return (await response.json()).find(item => item.type === 'page' && item.url.startsWith('https://localhost/'));
  });
  const targetUrl = new URL(target.webSocketDebuggerUrl);
  assert.ok(targetUrl.pathname.startsWith('/devtools/page/'), 'Expected WebView page debugger');
  wire = new WebSocket('ws://127.0.0.1:' + port + targetUrl.pathname);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WebView page websocket did not open')), 15_000);
    wire.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    wire.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebView page websocket error')); }, { once: true });
  });
  const callbacks = new Map();
  let sequence = 0;
  let intercepted = 0;
  let fixtureError;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { callbacks.delete(id); reject(new Error('CDP timeout: ' + method)); }, 15_000);
    callbacks.set(id, event => {
      clearTimeout(timer);
      if (event.error) reject(new Error(method + ': ' + event.error.message));
      else resolve(event.result);
    });
    wire.send(JSON.stringify({ id, method, params }));
  });
  wire.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id) {
      callbacks.get(event.id)?.(event);
      callbacks.delete(event.id);
      return;
    }
    if (event.method !== 'Fetch.requestPaused') return;
    const { request, requestId } = event.params;
    const url = new URL(request.url);
    let response;
    if (url.origin === 'https://localhost') {
      response = send('Fetch.continueRequest', { requestId });
    } else if (url.origin === apiOrigin && url.pathname === '/api/v1/public/shows/calendar-fixture') {
      ++intercepted;
      response = send('Fetch.fulfillRequest', {
        requestId, responseCode: 200, body: Buffer.from(JSON.stringify(fixture)).toString('base64'),
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: 'https://localhost' }],
      });
    } else {
      response = send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    }
    void response.catch(error => { fixtureError ||= error; });
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  const navigate = await send('Page.navigate', { url: 'https://localhost/shows/calendar-fixture' });
  assert.equal(navigate.errorText, undefined);
  const xy = await poll('Did not find the actual calendar export button in the Android wrapper', async () => {
    if (fixtureError) throw fixtureError;
    const evaluated = await send('Runtime.evaluate', { returnByValue: true, expression:
      '(() => {' +
      'const heading = document.querySelector("h1");' +
      'if (!heading || heading.textContent.trim() !== "Native fixture show" || window.Capacitor?.getPlatform() !== "android") return null;' +
      'const button = [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Download calendar event");' +
      'if (!button || button.disabled) return null; button.scrollIntoView({block: "center"});' +
      'const box = button.getBoundingClientRect(); const x = box.x + box.width/2; const y = box.y + box.height/2;' +
      'return button.contains(document.elementFromPoint(x,y)) ? {x,y} : null; })()' });
    return evaluated.result.value;
  });
  assert.ok(intercepted > 0, 'Route did not load from the intercepted synthetic public API request');
  console.log('Embedded public route rendered from intercepted synthetic fixture.');
  const registered = await adb('shell', 'cmd', 'package', 'query-activities', '--brief',
    '-a', 'android.intent.action.SEND', '-c', 'android.intent.category.DEFAULT', '-t', 'text/calendar');
  assert.ok(registered.includes(receiver + '/'), 'Android does not resolve the independent receiver for calendar MIME');
  const activate = await send('Runtime.evaluate', { userGesture: true, returnByValue: true, expression:
    '(() => { const btn = [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Download calendar event");' +
    'if (!btn || btn.disabled) return false; btn.click(); return true; })()' });
  assert.equal(activate.result.value, true, 'Real app export button was not activated');
  let loggedUi = '';
  let triedExpansion = false;
  const display = /(\d+)x(\d+)\s*$/.exec(await adb('shell', 'wm', 'size'));
  assert.ok(display);
  const screen = display.slice(1).map(Number);
  const box = await poll('Android chooser did not expose the independent receiver', async () => {
    const xml = '/data/local/tmp/calendar-fixture-chooser.xml';
    await adb('shell', 'rm', '-f', xml);
    await adb('shell', 'uiautomator', 'dump', xml);
    const content = await adb('shell', 'cat', xml);
    for (const node of content.matchAll(/<node\b[^>]*>/g)) {
      if (!/(?:text|content-desc)="Calendar fixture/i.test(node[0])) continue;
      const coords = /\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node[0]);
      if (coords) return coords.slice(1).map(Number);
    }
    const labels = [...content.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(match => match[1]).slice(0, 24);
    const packageNames = [...new Set([...content.matchAll(/package="([^"]+)"/g)].map(match => match[1]))];
    const observation = JSON.stringify({ labels, packageNames });
    if (observation !== loggedUi) {
      console.log('Fixture chooser accessibility: ' + observation);
      loggedUi = observation;
    }
    if (!triedExpansion && packageNames.some(id => /resolver|intentresolver/.test(id)) && !packageNames.includes(app)) {
      triedExpansion = true;
      await adb('shell', 'input', 'swipe', String(screen[0] >> 1), String(Math.floor(screen[1] * .80)),
        String(screen[0] >> 1), String(Math.floor(screen[1] * .32)), '380');
    }
    if (packageNames.includes(app)) {
      const error = await send('Runtime.evaluate', { returnByValue: true, expression:
        'document.querySelector("section[aria-label=\\"Calendar download\\"] [role=alert]")?.textContent || null' });
      if (error.result.value) console.log('Fixture app reported: ' + error.result.value);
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
  if (wire) wire.close();
  if (port) await adb('forward', '--remove', 'tcp:' + port).catch(() => {});
  for (const id of installed.reverse()) await adb('uninstall', id).catch(() => {});
}
