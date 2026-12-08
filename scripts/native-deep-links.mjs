import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const prefixes = JSON.parse(await readFile(join(root, 'apps/web/src/lib/nativeLinkPaths.json'), 'utf8'));
const appId = 'com.rabbittree.app';
const androidMarker = '<!-- RabbitTree verified App Links -->';

export function linkHost(env = process.env) {
  const host = env.RABBITTREE_APP_LINK_HOST;
  const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
  if (!host || host.length > 253 || !new RegExp(`^(?:${label}\\.)+[a-z][a-z0-9-]*[a-z0-9]$`).test(host)) {
    throw new Error('RABBITTREE_APP_LINK_HOST must be one lowercase public DNS hostname, without a protocol, wildcard, port or path.');
  }
  const origin = env.VITE_PUBLIC_URL || env.VITE_API_BASE_URL;
  if (origin?.replace(/\/$/, '') !== `https://${host}`) {
    throw new Error('The app link host must exactly match the HTTPS VITE_PUBLIC_URL (or VITE_API_BASE_URL when unset).');
  }
  return host;
}

export function associations(env = process.env) {
  linkHost(env);
  const fingerprints = [...new Set((env.RABBITTREE_ANDROID_SHA256 ?? '').split(',').map((value) => value.trim().toUpperCase()))];
  if (fingerprints.some((value) => !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(value))) {
    throw new Error('RABBITTREE_ANDROID_SHA256 must contain one or more comma-separated SHA-256 signing certificate fingerprints.');
  }
  const team = env.RABBITTREE_IOS_APP_ID_PREFIX;
  if (!team || !/^[A-Z0-9]{10}$/.test(team)) {
    throw new Error('RABBITTREE_IOS_APP_ID_PREFIX must be the 10-character Apple App ID prefix (usually the Team ID).');
  }
  return {
    assetlinks: [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: appId, sha256_cert_fingerprints: fingerprints },
    }],
    apple: {
      applinks: {
        details: [{
          appIDs: [`${team}.${appId}`],
          components: prefixes.map((prefix) => ({ '/': `${prefix}/*` })),
        }],
      },
    },
  };
}

export function androidManifest(contents, host) {
  const filter = `            ${androidMarker}
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="https" android:host="${host}" />
${prefixes.map((prefix) => `                <data android:pathPrefix="${prefix}/" />`).join('\n')}
            </intent-filter>`;
  if (contents.includes(filter)) return contents;
  if (contents.includes(androidMarker) || contents.split('</activity>').length !== 2 ||
      !contents.includes('android:name=".MainActivity"') || !contents.includes('android:launchMode="singleTask"')) {
    throw new Error('Unexpected Android activity template. Regenerate the native project from a clean checkout.');
  }
  return contents.replace(/(\s*<\/activity>)/, `\n${filter}$1`);
}

export function iosProject(contents) {
  const setting = 'CODE_SIGN_ENTITLEMENTS = App/App.entitlements;';
  if (contents.includes(setting)) return contents;
  const anchor = /^([ \t]*)CODE_SIGN_STYLE = Automatic;/gm;
  if ([...contents.matchAll(anchor)].length !== 2) {
    throw new Error('Unexpected iOS signing configuration. Regenerate the native project from a clean checkout.');
  }
  return contents.replace(anchor, `$1${setting}\n$&`);
}

export function iosEntitlements(host) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.developer.associated-domains</key>
  <array>
    <string>applinks:${host}</string>
  </array>
</dict>
</plist>
`;
}

async function main([command, target]) {
  if (command === 'write-associations' && target) {
    const { assetlinks, apple } = associations();
    const directory = join(resolve(target), '.well-known');
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, 'assetlinks.json'), JSON.stringify(assetlinks, null, 2) + '\n');
    await writeFile(join(directory, 'apple-app-site-association'), JSON.stringify(apple, null, 2) + '\n');
  } else if (command === 'apply' && target === 'android') {
    const host = linkHost();
    const file = join(root, 'apps/web/android/app/src/main/AndroidManifest.xml');
    await writeFile(file, androidManifest(await readFile(file, 'utf8'), host));
  } else if (command === 'apply' && target === 'ios') {
    const host = linkHost();
    const file = join(root, 'apps/web/ios/App/App.xcodeproj/project.pbxproj');
    const updated = iosProject(await readFile(file, 'utf8'));
    await writeFile(join(root, 'apps/web/ios/App/App/App.entitlements'), iosEntitlements(host));
    await writeFile(file, updated);
  } else {
    throw new Error('Usage: node scripts/native-deep-links.mjs write-associations <website-output> | apply android|ios');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
