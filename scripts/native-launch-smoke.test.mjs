import assert from 'node:assert/strict';
import test from 'node:test';
import { androidSmoke, iosSmoke } from './native-launch-smoke.mjs';

function mock(responses) {
  const calls = [];
  const run = async (tool, ...args) => {
    const relevant = tool === 'adb' ? args.slice(2) : tool === 'xcrun' ? args.slice(1) : args;
    const key = tool + ' ' + relevant.join(' ');
    calls.push(key);
    assert.ok(Object.hasOwn(responses, key), 'Unexpected command: ' + key);
    const value = responses[key];
    if (value instanceof Error) throw value;
    return Array.isArray(value) ? value.shift() : value;
  };
  return { run, calls };
}

const android = {
  'adb get-state': 'device',
  'adb shell getprop sys.boot_completed': '1',
  'adb shell pm list packages com.rabbittree.app': '',
  'adb shell getprop ro.build.version.release': '15',
  'adb install build.apk': 'Performing Streamed Install\nSuccess',
  'adb shell cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER com.rabbittree.app':
    'priority=0 preferredOrder=0 match=0x0 specificIndex=-1 isDefault=false\ncom.rabbittree.app/.MainActivity',
  'adb shell am start -W -n com.rabbittree.app/.MainActivity': 'Starting: Intent\nStatus: ok\nComplete',
  'adb shell rm -f /data/local/tmp/rabbittree-launch-smoke.xml': '',
  'adb shell uiautomator dump /data/local/tmp/rabbittree-launch-smoke.xml': 'dumped',
  'adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml': '<node package="com.rabbittree.app" text="Everything your rabbitry needs."/>',
  'adb uninstall com.rabbittree.app': 'Success',
};

test('Android launch retries the splash and requires the landing page', async () => {
  const { run, calls } = mock({ ...android,
    'adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml': ['<node package="com.rabbittree.app"/>',
      android['adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml']],
  });
  const result = await androidSmoke('emulator-5554', 'build.apk', run, async () => {});
  assert.deepEqual(result.checks, ['installed', 'launched', 'signed-out landing page rendered']);
  assert.equal(calls.filter((key) => key.startsWith('adb shell uiautomator')).length, 2);
  assert.equal(calls.at(-1), 'adb uninstall com.rabbittree.app');
});

test('Android refuses a physical serial or a pre-existing installation', async () => {
  const { run, calls } = mock({ ...android, 'adb shell pm list packages com.rabbittree.app': 'package:com.rabbittree.app' });
  await assert.rejects(androidSmoke('physical-serial', 'build.apk', run), /explicit Android emulator/);
  assert.equal(calls.length, 0);
  await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run), /already installed/);
  assert.ok(!calls.some((key) => key.startsWith('adb install') || key.startsWith('adb uninstall')));
});

test('Android crashes or blank WebViews fail, but clean up the fixture app', async () => {
  const { run, calls } = mock({ ...android, 'adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml': '<node/>' });
  await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}), /landing page was not accessible/);
  assert.equal(calls.at(-1), 'adb uninstall com.rabbittree.app');
});

const uuid = '00000000-0000-0000-0000-000000000001';
const ios = {
  'xcrun list devices booted --json': JSON.stringify({ devices: {
    'com.apple.CoreSimulator.SimRuntime.iOS-18-5': [{ udid: uuid, state: 'Booted', isAvailable: true }],
  } }),
  ['xcrun listapps ' + uuid]: '{}',
};
test('iOS requires its launch PID and removes only the simulator fixture app', async () => {
  const { run, calls } = mock({
    ...ios,
    'plutil -extract CFBundleIdentifier raw -o - App.app/Info.plist': 'com.rabbittree.app',
    ['xcrun install ' + uuid + ' App.app']: '',
    ['xcrun launch ' + uuid + ' com.rabbittree.app']: 'com.rabbittree.app: 42',
    ['xcrun uninstall ' + uuid + ' com.rabbittree.app']: '',
  });
  const result = await iosSmoke(uuid, 'App.app', run);
  assert.equal(result.os, '18.5');
  assert.deepEqual(result.checks, ['installed', 'launched']);
  assert.equal(calls.at(-1), 'xcrun uninstall ' + uuid + ' com.rabbittree.app');
});
