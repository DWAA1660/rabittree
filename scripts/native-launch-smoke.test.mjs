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
    const response = responses[key];
    const value = Array.isArray(response) ? response.shift() : response;
    if (value instanceof Error) throw value;
    return value;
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
const inventory = 'xcrun listapps ' + uuid;
const launch = 'xcrun launch ' + uuid + ' com.rabbittree.app';
const terminate = 'xcrun terminate ' + uuid + ' com.rabbittree.app';
const uninstall = 'xcrun uninstall ' + uuid + ' com.rabbittree.app';
const install = 'xcrun install ' + uuid + ' App.app';
const present = '{ "com.rabbittree.app" = {}; }';
const noWait = async () => {};
const ios = {
  'xcrun list devices booted --json': JSON.stringify({ devices: {
    'com.apple.CoreSimulator.SimRuntime.iOS-18-5': [{ udid: uuid, state: 'Booted', isAvailable: true }],
  } }),
  [inventory]: '{}',
  'plutil -extract CFBundleIdentifier raw -o - App.app/Info.plist': 'com.rabbittree.app',
  [install]: '',
  [launch]: 'com.rabbittree.app: 42',
  [terminate]: '',
  [uninstall]: '',
};

test('iOS requires its launch PID and removes only the simulator fixture app', async () => {
  const { run, calls } = mock(ios);
  const result = await iosSmoke(uuid, 'App.app', run, noWait);
  assert.equal(result.os, '18.5');
  assert.deepEqual(result.checks, ['installed', 'launched']);
  assert.deepEqual(calls.slice(-3), [launch, terminate, uninstall]);
});

test('iOS does not attempt cleanup of an existing app or a different artifact', async () => {
  const existing = mock({ ...ios, [inventory]: present });
  await assert.rejects(iosSmoke(uuid, 'App.app', existing.run, noWait), /already installed/);
  assert.ok(!existing.calls.includes(install) && !existing.calls.includes(uninstall));
  const wrongArtifact = mock({ ...ios, 'plutil -extract CFBundleIdentifier raw -o - App.app/Info.plist': 'fixture.other.app' });
  await assert.rejects(iosSmoke(uuid, 'App.app', wrongArtifact.run, noWait), /not the RabbitTree simulator app/);
  assert.ok(!wrongArtifact.calls.includes(install) && !wrongArtifact.calls.includes(uninstall));
});

test('iOS preserves the launch error when both bounded cleanup attempts fail', async () => {
  const simulatorError = Object.assign(new Error('Command failed'), {
    code: 1, stderr: 'An error was encountered (domain=FBSOpenApplicationServiceErrorDomain, code=4)',
  });
  const { run, calls } = mock({ ...ios, [launch]: simulatorError, [inventory]: ['{}', present],
    [uninstall]: [new Error('first cleanup failure'), new Error('second cleanup failure')],
  });
  await assert.rejects(iosSmoke(uuid, 'App.app', run, noWait), error =>
    error instanceof AggregateError &&
    /launch failed: FBSOpenApplicationServiceErrorDomain \(4\)/.test(error.message) &&
    /fixture cleanup failed: second cleanup failure/.test(error.message));
  assert.equal(calls.filter(key => key === uninstall).length, 2);
});

test('iOS checks for and removes a partial installation without pretending it launched', async () => {
  const failedInstall = Object.assign(new Error('fixture install hung'), { killed: true });
  const { run, calls } = mock({ ...ios, [install]: failedInstall, [inventory]: ['{}', present],
    [terminate]: new Error('fixture app was not running') });
  await assert.rejects(iosSmoke(uuid, 'App.app', run, noWait), /install failed: command timed out/);
  assert.ok(!calls.includes(launch));
  assert.equal(calls.at(-1), uninstall);
});

test('iOS accepts definite absence after a cleanup command loses its reply', async () => {
  const { run, calls } = mock({ ...ios, [inventory]: ['{}', '{}'], [uninstall]: new Error('fixture reply lost') });
  const result = await iosSmoke(uuid, 'App.app', run, noWait);
  assert.deepEqual(result.checks, ['installed', 'launched']);
  assert.equal(calls.filter(key => key === uninstall).length, 1);
  assert.equal(calls.at(-1), inventory);
});

test('iOS does not report a pass when both cleanup attempts failed after a valid PID', async () => {
  const { run } = mock({ ...ios, [inventory]: ['{}', present],
    [uninstall]: [new Error('fixture cleanup hung'), new Error('fixture cleanup still hung')] });
  await assert.rejects(iosSmoke(uuid, 'App.app', run, noWait),
    /launch returned a process ID, but iOS Simulator fixture cleanup failed: fixture cleanup still hung/);
});
