import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

const app = 'com.rabbittree.app';
const exec = promisify(execFile);

function command(tool, ...args) {
  return boundedCommand(120_000, tool, ...args);
}

async function boundedCommand(timeout, tool, ...args) {
  const { stdout } = await exec(tool, args, {
    timeout,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout.trim();
}

// Exported for tests. Always use a dedicated, already-booted emulator.
export async function androidSmoke(serial, apk, run = command, wait = sleep) {
  assert.match(serial, /^emulator-\d+$/, 'Use an explicit Android emulator serial; physical devices are not supported.');
  const adb = (...args) => run('adb', '-s', serial, ...args);
  const limitedAdb = (timeout, ...args) => run === command
    ? boundedCommand(timeout, 'adb', '-s', serial, ...args)
    : adb(...args);
  assert.equal(await adb('get-state'), 'device', 'The selected Android emulator is not ready.');
  assert.equal(await adb('shell', 'getprop', 'sys.boot_completed'), '1', 'Wait for Android to finish booting.');
  const packages = await adb('shell', 'pm', 'list', 'packages', app);
  assert.ok(!packages.split(/\r?\n/).includes('package:' + app), 'Use a clean emulator; RabbitTree is already installed.');
  const os = await adb('shell', 'getprop', 'ro.build.version.release');

  assert.match(await adb('install', apk), /\bSuccess\b/, 'APK install did not report success.');
  try {
    const activity = (await adb('shell', 'cmd', 'package', 'resolve-activity', '--brief',
      '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', app)).split(/\r?\n/).at(-1);
    assert.match(activity, /^com\.rabbittree\.app\/[A-Za-z0-9_.$]+$/, 'RabbitTree launcher activity was not resolved.');
    const launch = await adb('shell', 'am', 'start', '-W', '-n', activity);
    assert.match(launch, /^Status: ok$/m, 'Android did not report a successful launch.');

    const uiFile = '/data/local/tmp/rabbittree-launch-smoke.xml';
    const observations = {
      dumpFailed: 0, readFailed: 0, noHierarchy: 0, systemUi: 0, otherSurface: 0,
      appWithoutWebView: 0, webViewWithoutHeading: 0,
    };
    let launcherReacquired = false;
    try {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        // Remove each snapshot before dumping so a failed dump cannot reuse stale UI.
        await adb('shell', 'rm', '-f', uiFile);
        let tree;
        let dumped = false;
        try {
          await adb('shell', 'uiautomator', 'dump', uiFile);
          dumped = true;
          tree = await adb('shell', 'cat', uiFile);
        } catch {
          // Never log shell errors or raw UI data: they may contain paths or text.
          observations[dumped ? 'readFailed' : 'dumpFailed'] += 1;
        }
        if (tree !== undefined) {
          const appVisible = tree.includes('package="' + app + '"');
          const heading = /\b(?:text|content-desc)="Everything your rabbitry needs\."/;
          if (appVisible && heading.test(tree)) {
            return {
              platform: 'android-emulator', os, checks: ['installed', 'launched', 'signed-out landing page rendered'],
              ...(launcherReacquired ? { launcherReacquired } : {}),
            };
          }
          if (appVisible) {
            observations[tree.includes('class="android.webkit.WebView"') ? 'webViewWithoutHeading' : 'appWithoutWebView'] += 1;
          } else if (tree.includes('package="com.android.systemui"')) {
            observations.systemUi += 1;
          } else {
            observations[/<node[\s/>]/.test(tree) ? 'otherSurface' : 'noHierarchy'] += 1;
          }
        }
        // Re-focus at most once, and only after three fresh foreign-surface
        // dumps, if RabbitTree is still alive and the emulator Home is foreground.
        // An app crash, a blank WebView, and ambiguous diagnostics are not retries.
        if (attempt === 2 && observations.otherSurface === 3) {
          let launcherConfirmed = false;
          try {
            const pid = await limitedAdb(5_000, 'shell', 'pidof', app);
            if (/^[1-9]\d*(?:\s+[1-9]\d*)*$/.test(pid)) {
              const activities = await limitedAdb(5_000, 'shell', 'dumpsys', 'activity', 'activities');
              const resumed = [...activities.matchAll(/^\s*topResumedActivity=ActivityRecord\{[^{}\r\n]*\bu0\s+([a-zA-Z0-9_.$]+)\/[^\s}]+[^\r\n]*$/gm)];
              launcherConfirmed = resumed.length === 1 &&
                ['com.android.launcher3', 'com.google.android.apps.nexuslauncher'].includes(resumed[0][1]);
            }
          } catch {
            // The usual eight observations still run; an unknown state never triggers launch.
          }
          if (launcherConfirmed) {
            let returned;
            try {
              returned = await limitedAdb(15_000, 'shell', 'am', 'start', '-W', '-n', activity);
            } catch {
              throw new Error('Could not bring RabbitTree back from the Android emulator launcher.');
            }
            if (!/^Status: ok$/m.test(returned)) {
              throw new Error('Android did not report success bringing RabbitTree back from the emulator launcher.');
            }
            launcherReacquired = true;
          }
        }
        if (attempt < 7) await wait(1500);
      }
      // Only report fixed category names and counts, not a screen dump or app logs.
      const summary = Object.entries(observations).map(([name, count]) => name + '=' + count).join(', ');
      throw new Error('RabbitTree launcher opened but the signed-out landing page was not accessible. UI observations: ' +
        summary + ', launcherReacquired=' + launcherReacquired);
    } finally {
      await adb('shell', 'rm', '-f', uiFile);
    }
  } finally {
    await adb('uninstall', app);
  }
}

function iosAppInstalled(apps) {
  return /\bcom\.rabbittree\.app["']?\s*[:=]/.test(apps);
}

function describeSimulatorFailure(error) {
  if (error?.killed) return 'command timed out';
  if (typeof error?.code === 'number') {
    // Report the simulator's error domain without dumping file paths, runner
    // state, or all subprocess output.
    const identity = String(error.stderr ?? '').match(/\bdomain=([A-Za-z0-9_.-]+), code=(-?\d+)/);
    return identity ? identity[1] + ' (' + identity[2] + ')' : 'exit code ' + error.code;
  }
  if (typeof error?.code === 'string') return error.code;
  return error instanceof Error ? error.message.split(/\r?\n/, 1)[0] : 'unknown error';
}

async function removeIosFixture(sim, udid, installed, wait) {
  let lastFailure;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // Check for a partial install after a failed install, or for an uninstall
      // that completed inside CoreSimulator after its client lost the reply.
      if ((!installed || attempt > 0) && !iosAppInstalled(await sim('listapps', udid))) return;
      try { await sim('terminate', udid, app); }
      catch { /* The process may have exited on its own. Uninstall must still succeed. */ }
      await sim('uninstall', udid, app);
      return;
    } catch (error) {
      lastFailure = error;
    }
    if (attempt === 0) await wait(250);
  }
  throw lastFailure;
}

// simctl launch verifies the simulator process, not the contents of the WebView.
export async function iosSmoke(udid, appPath, run = command, wait = sleep, progress = () => {}) {
  assert.match(udid, /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i, 'Pass the UDID of a dedicated booted iOS Simulator.');
  const simWithTimeout = (timeout) => (...args) => run === command
    ? boundedCommand(timeout, 'xcrun', 'simctl', ...args)
    : run('xcrun', 'simctl', ...args);
  // Match the previously successful 120-second install/launch budgets. A
  // fresh simulator can still be busy after boot and Settings report their PID.
  const sim = simWithTimeout(120_000);
  async function inspectSim(label, ...args) {
    progress('Inspecting ' + label + ' (30s limit)');
    try {
      return await simWithTimeout(30_000)(...args);
    } catch (error) {
      if (!error?.killed) {
        throw new Error('iOS Simulator ' + label + ' failed: ' + describeSimulatorFailure(error), { cause: error });
      }
      // These inventory queries are read-only. Retry a timeout once without
      // repeating installation, launch, or a failed validation.
      progress('iOS Simulator ' + label + ' timed out; retrying once (60s limit)');
      try {
        return await simWithTimeout(60_000)(...args);
      } catch (retryError) {
        throw new Error('iOS Simulator ' + label + ' retry failed: ' + describeSimulatorFailure(retryError), { cause: retryError });
      }
    }
  }
  const cleanupSim = simWithTimeout(35_000);
  const { devices } = JSON.parse(await inspectSim('booted device inventory', 'list', 'devices', 'booted', '--json'));
  const runtime = Object.entries(devices).find(([, members]) => members.some(
    (device) => device.udid.toLowerCase() === udid.toLowerCase() && device.state === 'Booted' && device.isAvailable,
  ))?.[0];
  assert.ok(runtime?.startsWith('com.apple.CoreSimulator.SimRuntime.iOS-'), 'Boot the selected iOS Simulator first.');
  const version = runtime.replace('com.apple.CoreSimulator.SimRuntime.iOS-', '').replaceAll('-', '.');
  assert.ok(!iosAppInstalled(await inspectSim('installed app inventory', 'listapps', udid)), 'Use a clean simulator; RabbitTree is already installed.');
  const plist = ['plutil', '-extract', 'CFBundleIdentifier', 'raw', '-o', '-', join(appPath, 'Info.plist')];
  assert.equal(await (run === command ? boundedCommand(10_000, ...plist) : run(...plist)), app,
    'This is not the RabbitTree simulator app.');

  let installed = false;
  let launchFailure;
  try {
    progress('Installing RabbitTree');
    await sim('install', udid, appPath);
    installed = true;
    progress('RabbitTree installed; launching');
    const launch = await sim('launch', udid, app);
    if (!/^com\.rabbittree\.app:\s+[1-9]\d*$/.test(launch)) {
      throw new Error('Simulator returned no RabbitTree process ID.');
    }
    progress('RabbitTree launch confirmed');
  } catch (error) {
    const step = installed ? 'launch' : 'install';
    launchFailure = new Error('iOS Simulator ' + step + ' failed: ' + describeSimulatorFailure(error), { cause: error });
  }

  try {
    await removeIosFixture(cleanupSim, udid, installed, wait);
    progress('RabbitTree fixture cleaned up');
  } catch (error) {
    const cleanupMessage = 'iOS Simulator fixture cleanup failed: ' + describeSimulatorFailure(error);
    if (launchFailure) throw new AggregateError([launchFailure, error], launchFailure.message + '; ' + cleanupMessage);
    throw new Error('iOS Simulator launch returned a process ID, but ' + cleanupMessage, { cause: error });
  }
  if (launchFailure) throw launchFailure;
  return { platform: 'ios-simulator', os: version, checks: ['installed', 'launched'] };
}

// CI owns this simulator from creation to deletion. A system app must return
// a process ID before we attempt RabbitTree, so system launch failures are
// distinguishable from failures specific to the packaged fixture.
export async function iosDedicatedSmoke(appPath, run = command, check, progress = () => {}) {
  const sim = (timeout, ...args) => run === command
    ? boundedCommand(timeout, 'xcrun', 'simctl', ...args)
    : run('xcrun', 'simctl', ...args);
  async function step(label, timeout, ...args) {
    try { return await sim(timeout, ...args); }
    catch (error) {
      throw new Error('iOS Simulator ' + label + ' failed: ' + describeSimulatorFailure(error), { cause: error });
    }
  }
  const { runtimes } = JSON.parse(await step('runtime inventory', 20_000, 'list', 'runtimes', '--json'));
  // Keep the runtime aligned with the Xcode 16.4 SDK selected by native-builds.yml.
  const runtime = runtimes.find(item => item.isAvailable && item.identifier === 'com.apple.CoreSimulator.SimRuntime.iOS-18-5');
  assert.ok(runtime, 'The iOS 18.5 Simulator runtime is unavailable for the pinned Xcode 16.4 runner.');
  const deviceType = 'com.apple.CoreSimulator.SimDeviceType.iPhone-16';
  const udid = await step('fixture creation', 30_000, 'create', 'RabbitTree CI ' + process.pid, deviceType, runtime.identifier);
  assert.match(udid, /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i, 'CoreSimulator did not return a new fixture UUID.');

  let result;
  let primary;
  try {
    // The successful hosted iOS 18.5 fixture used an explicit boot request
    // followed by bootstatus. Bound and report the two stages separately.
    progress('Starting dedicated simulator (60s request limit)');
    await step('boot request', 60_000, 'boot', udid);
    progress('Waiting for simulator boot readiness (165s limit)');
    await step('boot readiness', 165_000, 'bootstatus', udid, '-b');
    // bootstatus completion can precede the first successful foreground launch.
    // Give Settings the same bounded launch budget as the packaged application.
    progress('Simulator boot completed; launching Settings (120s limit)');
    const settingsCommand = ['launch', udid, 'com.apple.Preferences'];
    let settings;
    try {
      settings = await step('system app readiness (Settings)', 120_000, ...settingsCommand);
    } catch (error) {
      if (!error.cause?.killed) throw error;
      // The first client may time out during simulator startup. Ask the same
      // dedicated simulator once more, without forcing an already running app
      // to terminate. A valid PID is still required from simctl.
      progress('iOS Simulator Settings launch timed out; retrying once (45s limit)');
      settings = await step('system app readiness (Settings) retry', 45_000, ...settingsCommand);
    }
    assert.match(settings, /^com\.apple\.Preferences:\s+[1-9]\d*$/, 'Settings did not report a Simulator process ID.');
    progress('Simulator boot and system app launch confirmed');
    result = check ? await check(udid, appPath) : await iosSmoke(udid, appPath, run, sleep, progress);
  } catch (error) {
    primary = error;
  }

  try {
    // A failed boot can leave the device already shut down. Deletion is the
    // definitive cleanup gate; make the attempt even if shutdown failed.
    try { await step('fixture shutdown', 20_000, 'shutdown', udid); } catch {}
    await step('fixture deletion', 35_000, 'delete', udid);
    progress('Dedicated simulator deleted');
  } catch (error) {
    if (primary) throw new AggregateError([primary, error], primary.message + '; ' + error.message);
    throw error;
  }
  if (primary) throw primary;
  return result;
}

async function main() {
  if (process.argv[2] === 'ios-ci') {
    const filename = process.argv[3];
    assert.ok(filename && process.argv.length === 4, 'Usage: node scripts/native-launch-smoke.mjs ios-ci App.app');
    const path = resolve(filename);
    assert.ok(path.endsWith('.app') && (await stat(path)).isDirectory(), 'Unzip and pass the simulator App.app.');
    const started = performance.now();
    const result = await iosDedicatedSmoke(path, undefined, undefined, (message) => {
      console.error('[iOS smoke +' + ((performance.now() - started) / 1000).toFixed(1) + 's] ' + message);
    });
    console.log(JSON.stringify({ ...result, artifact: basename(path), physicalDeviceVerified: false }, null, 2));
    return;
  }
  const [platform, device, filename, ...rest] = process.argv.slice(2);
  if (!['android', 'ios'].includes(platform) || !device || !filename || rest.length) {
    throw new Error('Usage: node scripts/native-launch-smoke.mjs android emulator-5554 build.apk | ios SIMULATOR_UDID App.app');
  }
  const path = resolve(filename);
  if (platform === 'android') assert.ok(path.endsWith('.apk') && (await stat(path)).isFile(), 'Pass the RabbitTree debug APK.');
  else assert.ok(path.endsWith('.app') && (await stat(path)).isDirectory(), 'Unzip and pass the simulator App.app.');
  const result = platform === 'android' ? await androidSmoke(device, path) : await iosSmoke(device, path);
  const sha256 = platform === 'android' ? createHash('sha256').update(await readFile(path)).digest('hex') : undefined;
  console.log(JSON.stringify({ ...result, artifact: basename(path), sha256, physicalDeviceVerified: false }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    // Avoid subprocess environment, UI dumps, and signing metadata in build logs.
    console.error(error.message.split(/\r?\n/, 1)[0]);
    process.exitCode = 1;
  });
}
