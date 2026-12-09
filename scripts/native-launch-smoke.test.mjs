import assert from 'node:assert/strict';
import test from 'node:test';
import { androidSmoke, iosDedicatedSmoke, iosSmoke } from './native-launch-smoke.mjs';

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

test('Android failure reports only sanitized observations from fresh attempts', async () => {
  const dump = 'adb shell uiautomator dump /data/local/tmp/rabbittree-launch-smoke.xml';
  const read = 'adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml';
  const clean = 'adb shell rm -f /data/local/tmp/rabbittree-launch-smoke.xml';
  const privateValue = 'never-log-this-fixture-value';
  const { run, calls } = mock({ ...android,
    [dump]: [new Error(privateValue), ...Array(7).fill('dumped')],
    [read]: [
      new Error(privateValue), '', '<node package="com.android.systemui"/>',
      '<node package="fixture.other.app" text="' + privateValue + '"/>',
      '<node package="com.rabbittree.app"/>',
      '<node package="com.rabbittree.app" class="android.webkit.WebView"/>',
      '<node package="com.rabbittree.app" class="android.webkit.WebView"/>',
    ],
  });
  await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}), (error) => {
    assert.match(error.message, /dumpFailed=1, readFailed=1, noHierarchy=1, systemUi=1, otherSurface=1, appWithoutWebView=1, webViewWithoutHeading=2/);
    assert.ok(!error.message.includes(privateValue) && !error.message.includes('fixture.other.app'));
    return true;
  });
  assert.equal(calls.filter((key) => key === dump).length, 8);
  assert.equal(calls.filter((key) => key === read).length, 7);
  assert.ok(calls.flatMap((key, i) => key === dump ? [calls[i - 1]] : []).every((key) => key === clean));
  assert.deepEqual(calls.slice(-2), [clean, 'adb uninstall com.rabbittree.app']);
});


const androidLaunch = 'adb shell am start -W -n com.rabbittree.app/.MainActivity';
const androidDump = 'adb shell uiautomator dump /data/local/tmp/rabbittree-launch-smoke.xml';
const androidRead = 'adb shell cat /data/local/tmp/rabbittree-launch-smoke.xml';
const androidPid = 'adb shell pidof com.rabbittree.app';
const androidActivities = 'adb shell dumpsys activity activities';
const androidHome = '<node package="com.google.android.apps.nexuslauncher" />';
const androidHomeResumed =
  '    topResumedActivity=ActivityRecord{ffffffff u0 com.google.android.apps.nexuslauncher/.NexusLauncherActivity t42}';

test('Android can re-focus a still-running app once after the emulator Home took focus', async () => {
  const { run, calls } = mock({
    ...android, [androidPid]: '4242', [androidActivities]: androidHomeResumed,
    [androidRead]: [...Array(3).fill(androidHome), android[androidRead]],
  });
  const result = await androidSmoke('emulator-5554', 'build.apk', run, async () => {});
  assert.equal(result.launcherReacquired, true);
  assert.deepEqual(result.checks, ['installed', 'launched', 'signed-out landing page rendered']);
  assert.equal(calls.filter(x => x === androidLaunch).length, 2);
  assert.equal(calls.filter(x => x === androidDump).length, 4);
  const probe = calls.indexOf(androidPid);
  assert.equal(calls.slice(0, probe).filter(x => x === androidDump).length, 3);
  assert.deepEqual(calls.slice(probe, probe + 3), [androidPid, androidActivities, androidLaunch]);
});

test('Android cannot pass on a launch response when Home still obscures the landing page', async () => {
  const { run, calls } = mock({ ...android, [androidPid]: '4242',
    [androidActivities]: androidHomeResumed, [androidRead]: androidHome });
  await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}),
    /otherSurface=8.*launcherReacquired=true/);
  assert.equal(calls.filter(x => x === androidLaunch).length, 2);
  assert.equal(calls.filter(x => x === androidDump).length, 8);
  assert.equal(calls.at(-1), 'adb uninstall com.rabbittree.app');
});

test('Android leaves a missing or ambiguous foreground and PID to the normal failure gate', async () => {
  for (const evidence of [
    { [androidPid]: '' },
    { [androidPid]: '0' },
    { [androidPid]: '4242', [androidActivities]: 'fixture other foreground' },
    { [androidPid]: '4242', [androidActivities]: androidHomeResumed + '\n' + androidHomeResumed },
    { [androidPid]: '4242', [androidActivities]: new Error('never-log-probe-output') },
  ]) {
    const { run, calls } = mock({ ...android, ...evidence, [androidRead]: androidHome });
    await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}), (error) =>
      /otherSurface=8.*launcherReacquired=false/.test(error.message) && !error.message.includes('never-log'));
    assert.equal(calls.filter(x => x === androidLaunch).length, 1);
    assert.equal(calls.filter(x => x === androidDump).length, 8);
  }
});

test('Android does not re-focus an app whose own visible WebView has no landing heading', async () => {
  const blank = '<node package="com.rabbittree.app" class="android.webkit.WebView"/>';
  const { run, calls } = mock({ ...android, [androidRead]: [blank, ...Array(7).fill(androidHome)] });
  await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}),
    /webViewWithoutHeading=1.*launcherReacquired=false/);
  assert.ok(!calls.includes(androidPid));
  assert.equal(calls.filter(x => x === androidLaunch).length, 1);
});

test('Android cannot pass on a rejected second launch and still uninstalls the fixture', async () => {
  for (const reply of ['Status: canceled', new Error('private shell text')]) {
    const { run, calls } = mock({ ...android, [androidPid]: '4242', [androidActivities]: androidHomeResumed,
      [androidRead]: androidHome, [androidLaunch]: [android[androidLaunch], reply] });
    await assert.rejects(androidSmoke('emulator-5554', 'build.apk', run, async () => {}), error =>
      /back from the (?:Android )?emulator launcher/.test(error.message) && !error.message.includes('private shell'));
    assert.equal(calls.filter(x => x === androidLaunch).length, 2);
    assert.equal(calls.at(-1), 'adb uninstall com.rabbittree.app');
  }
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

test('iOS publishes a launch confirmation only for a positive process ID', async () => {
  const steps = [];
  const { run, calls } = mock({ ...ios, [launch]: 'com.rabbittree.app: 0' });
  await assert.rejects(iosSmoke(uuid, 'App.app', run, noWait, (message) => steps.push(message)),
    /returned no RabbitTree process ID/);
  assert.deepEqual(steps, [
    'Inspecting booted device inventory (30s limit)',
    'Inspecting installed app inventory (30s limit)',
    'Installing RabbitTree', 'RabbitTree installed; launching', 'RabbitTree fixture cleaned up',
  ]);
  assert.equal(calls.at(-1), uninstall);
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

const dedicatedRuntime = 'com.apple.CoreSimulator.SimRuntime.iOS-18-5';
const freshUdid = '09876543-ABCD-9876-ABCD-1234567890AB';
function dedicatedSimulator(overrides = {}) {
  const inventory = { runtimes: [
    { identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-18-4', version: '18.4', isAvailable: true },
    { identifier: dedicatedRuntime, version: '18.5', isAvailable: true },
    { identifier: 'com.apple.CoreSimulator.SimRuntime.iOS-19-0', version: '19.0', isAvailable: false },
    { identifier: 'com.apple.CoreSimulator.SimRuntime.watchOS-26-0', version: '26.0', isAvailable: true },
  ] };
  return mock({
    'xcrun list runtimes --json': JSON.stringify(inventory),
    ['xcrun create RabbitTree CI ' + process.pid + ' com.apple.CoreSimulator.SimDeviceType.iPhone-16 ' + dedicatedRuntime]: freshUdid,
    ['xcrun boot ' + freshUdid]: '',
    ['xcrun bootstatus ' + freshUdid + ' -b']: 'Finished',
    ['xcrun launch ' + freshUdid + ' com.apple.Preferences']: 'com.apple.Preferences: 123',
    ['xcrun shutdown ' + freshUdid]: '',
    ['xcrun delete ' + freshUdid]: '',
    ...overrides,
  });
}

test('CI launches a system app before RabbitTree and deletes only its fresh simulator', async () => {
  const progress = [];
  const { run, calls } = dedicatedSimulator();
  const result = await iosDedicatedSmoke('/test/App.app', run, async (udid, path) => {
    assert.equal(udid, freshUdid);
    assert.equal(path, '/test/App.app');
    assert.equal(calls.at(-1), 'xcrun launch ' + freshUdid + ' com.apple.Preferences');
    return { platform: 'ios-simulator', checks: ['installed', 'launched'] };
  }, (message) => progress.push(message));
  assert.deepEqual(result.checks, ['installed', 'launched']);
  assert.deepEqual(progress, [
    'Starting dedicated simulator (60s request limit)',
    'Waiting for simulator boot readiness (165s limit)',
    'Simulator boot completed; launching Settings (120s limit)',
    'Simulator boot and system app launch confirmed',
    'Dedicated simulator deleted',
  ]);
  assert.deepEqual(calls.slice(-2), ['xcrun shutdown ' + freshUdid, 'xcrun delete ' + freshUdid]);
});

test('two system app timeouts skip the RabbitTree check and still dispose the fresh simulator', async () => {
  const { run, calls } = dedicatedSimulator({
    ['xcrun launch ' + freshUdid + ' com.apple.Preferences']: Array.from({ length: 2 }, () => Object.assign(new Error('timeout'), { killed: true })),
    ['xcrun shutdown ' + freshUdid]: new Error('already shut down'),
  });
  const progress = [];
  await assert.rejects(iosDedicatedSmoke('/test/App.app', run, () => assert.fail('RabbitTree launched before readiness'),
    (message) => progress.push(message)), /system app readiness \(Settings\) retry failed: command timed out/);
  assert.deepEqual(progress, [
    'Starting dedicated simulator (60s request limit)',
    'Waiting for simulator boot readiness (165s limit)',
    'Simulator boot completed; launching Settings (120s limit)',
    'iOS Simulator Settings launch timed out; retrying once (45s limit)',
    'Dedicated simulator deleted',
  ]);
  assert.equal(calls.filter(key => key === 'xcrun launch ' + freshUdid + ' com.apple.Preferences').length, 2);
  assert.equal(calls.at(-1), 'xcrun delete ' + freshUdid);
});

test('a missing system app PID is not counted as readiness', async () => {
  const { run, calls } = dedicatedSimulator({ ['xcrun launch ' + freshUdid + ' com.apple.Preferences']: '' });
  await assert.rejects(iosDedicatedSmoke('/test/App.app', run, () => assert.fail('RabbitTree launched before readiness')),
    /Settings did not report a Simulator process ID/);
  assert.equal(calls.at(-1), 'xcrun delete ' + freshUdid);
});

test('a failure to delete the CI simulator cannot hide the original RabbitTree error', async () => {
  const { run } = dedicatedSimulator({ ['xcrun delete ' + freshUdid]: new Error('simulator stuck') });
  await assert.rejects(iosDedicatedSmoke('/test/App.app', run, () => { throw new Error('RabbitTree launch failed'); }),
    /RabbitTree launch failed; iOS Simulator fixture deletion failed: simulator stuck/);
});

test('a failed boot request skips readiness and RabbitTree but still deletes the dedicated simulator', async () => {
  const { run, calls } = dedicatedSimulator({
    ['xcrun boot ' + freshUdid]: Object.assign(new Error('timeout'), { killed: true }),
  });
  await assert.rejects(iosDedicatedSmoke('/test/App.app', run, () => assert.fail('RabbitTree launched before boot')),
    /boot request failed: command timed out/);
  assert.ok(!calls.includes('xcrun bootstatus ' + freshUdid + ' -b'));
  assert.ok(!calls.includes('xcrun launch ' + freshUdid + ' com.apple.Preferences'));
  assert.deepEqual(calls.slice(-2), ['xcrun shutdown ' + freshUdid, 'xcrun delete ' + freshUdid]);
});

test('iOS retries timed-out inventory reads once and still requires a real app launch', async () => {
  const booted = 'xcrun list devices booted --json';
  const timeout = Object.assign(new Error('simulator query hung'), { killed: true });
  const { run, calls } = mock({ ...ios, [booted]: [timeout, ios[booted]], [inventory]: [timeout, '{}'] });
  const steps = [];
  const result = await iosSmoke(uuid, 'App.app', run, noWait, message => steps.push(message));
  assert.deepEqual(result.checks, ['installed', 'launched']);
  assert.equal(calls.filter(key => key === booted).length, 2);
  assert.equal(calls.filter(key => key === inventory).length, 2);
  assert.equal(calls.filter(key => key === install).length, 1);
  assert.equal(calls.filter(key => key === launch).length, 1);
  assert.deepEqual(steps.filter(message => message.includes('retrying')), [
    'iOS Simulator booted device inventory timed out; retrying once (60s limit)',
    'iOS Simulator installed app inventory timed out; retrying once (60s limit)',
  ]);
});

test('iOS rejects persistently timed-out inventory without installing or launching', async () => {
  const timeout = Object.assign(new Error('simulator query hung'), { killed: true });
  const { run, calls } = mock({ ...ios, [inventory]: [timeout, timeout] });
  await assert.rejects(iosSmoke(uuid, 'App.app', run, noWait), /installed app inventory retry failed: command timed out/);
  assert.equal(calls.filter(key => key === inventory).length, 2);
  assert.ok(!calls.includes(install) && !calls.includes(launch));
});

test('iOS does not retry non-timeout inspection errors or invalid inventories', async () => {
  const booted = 'xcrun list devices booted --json';
  const refused = mock({ ...ios, [booted]: Object.assign(new Error('raw stderr'), { code: 2 }) });
  await assert.rejects(iosSmoke(uuid, 'App.app', refused.run, noWait), /booted device inventory failed: exit code 2/);
  assert.deepEqual(refused.calls, [booted]);
  const wrong = mock({ ...ios, [booted]: JSON.stringify({ devices: {} }) });
  await assert.rejects(iosSmoke(uuid, 'App.app', wrong.run, noWait), /Boot the selected iOS Simulator first/);
  assert.deepEqual(wrong.calls, [booted]);
});

test('Settings timeout requires a positive PID on the one retry before checking RabbitTree', async () => {
  const key = 'xcrun launch ' + freshUdid + ' com.apple.Preferences';
  const timeout = Object.assign(new Error('timeout'), { killed: true });
  const steps = [];
  const { run, calls } = dedicatedSimulator({ [key]: [timeout, 'com.apple.Preferences: 125'] });
  const result = await iosDedicatedSmoke('/test/App.app', run, async (udid, path) => {
    assert.equal(udid, freshUdid);
    assert.equal(path, '/test/App.app');
    assert.equal(calls.at(-1), key);
    assert.equal(calls.filter(call => call === key).length, 2);
    return { fixture: true };
  }, message => steps.push(message));
  assert.deepEqual(result, { fixture: true });
  assert.ok(steps.indexOf('iOS Simulator Settings launch timed out; retrying once (45s limit)') <
    steps.indexOf('Simulator boot and system app launch confirmed'));
  assert.deepEqual(calls.slice(-2), ['xcrun shutdown ' + freshUdid, 'xcrun delete ' + freshUdid]);

  const invalid = dedicatedSimulator({ [key]: [timeout, 'com.apple.Preferences: 0'] });
  await assert.rejects(iosDedicatedSmoke('/test/App.app', invalid.run, () => assert.fail('Missing valid Settings PID')),
    /Settings did not report a Simulator process ID/);
  assert.equal(invalid.calls.filter(call => call === key).length, 2);
  assert.equal(invalid.calls.at(-1), 'xcrun delete ' + freshUdid);
});

test('a non-timeout Settings failure is not retried', async () => {
  const key = 'xcrun launch ' + freshUdid + ' com.apple.Preferences';
  const { run, calls } = dedicatedSimulator({ [key]: Object.assign(new Error('refused'), { code: 2 }) });
  await assert.rejects(iosDedicatedSmoke('/test/App.app', run, () => assert.fail('RabbitTree launched after failure')),
    /system app readiness \(Settings\) failed: exit code 2/);
  assert.equal(calls.filter(call => call === key).length, 1);
  assert.equal(calls.at(-1), 'xcrun delete ' + freshUdid);
});
