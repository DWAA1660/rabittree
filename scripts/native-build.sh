#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

platform=${1:-}
case "$platform" in
  android|ios) ;;
  *) echo "Usage: VITE_API_BASE_URL=https://api.example.com $0 android|ios" >&2; exit 2 ;;
esac

# Native WebViews cannot use the website's relative /api URLs. Refuse to package
# a blank or unsafe origin; public frontend settings must never contain secrets.
node --input-type=module <<'JS'
for (const name of ['VITE_API_BASE_URL', 'VITE_PUBLIC_URL']) {
  const value = process.env[name];
  if (!value && name === 'VITE_PUBLIC_URL') continue;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && [url.origin, url.origin + '/'].includes(value)) continue;
  } catch { /* handled below */ }
  console.error(name + ' must be a public HTTPS origin (no credentials, path, query or fragment).');
  process.exit(2);
}
JS

if [ -e "apps/web/$platform" ] || [ -e apps/web/dist ]; then
  echo "Use a clean checkout; the native project and apps/web/dist must not already exist." >&2
  exit 2
fi

# The platform templates use the same exact version as the locked Capacitor core.
capacitor_version="$(node -p "require('./package-lock.json').packages['node_modules/@capacitor/core'].version")"
# The two platform packages have no standalone dependencies, only the
# Capacitor core peer. Extract just the pinned template package so npm does
# not re-resolve the rest of the tree installed by npm ci.
package_dir="$(mktemp -d)"
trap 'rm -rf "$package_dir"' EXIT
package_file="$(npm pack --silent --pack-destination "$package_dir" "@capacitor/$platform@$capacitor_version")"
mkdir -p "node_modules/@capacitor/$platform"
tar -xzf "$package_dir/$package_file" --strip-components=1 -C "node_modules/@capacitor/$platform"
# Generate before building dist: cap add otherwise auto-syncs, and
# Capacitor 7.6.11 incorrectly uses CocoaPods during that first SPM sync.
(
  cd apps/web
  if [ "$platform" = ios ]; then
    ../../node_modules/.bin/cap add ios --packagemanager SPM
  else
    ../../node_modules/.bin/cap add android
  fi
)
npm run build -w @rabbittree/shared
npm run build -w @rabbittree/web
(cd apps/web && ../../node_modules/.bin/cap sync "$platform")
if [ -n "${RABBITTREE_APP_LINK_HOST:-}" ]; then
  node scripts/native-deep-links.mjs apply "$platform"
fi

# Both wrappers must embed the configured endpoint, not load the hosted site.
assets=apps/web/android/app/src/main/assets/public
if [ "$platform" = ios ]; then assets=apps/web/ios/App/App/public; fi
grep -RFq -- "${VITE_API_BASE_URL%/}" "$assets/assets" || {
  echo "The configured API origin was not found in the copied web assets." >&2
  exit 1
}

mkdir -p native-artifacts
version="$(node -p "require('./package.json').version")"
revision="$(git rev-parse HEAD)"
artifact="rabbittree-${version}-${revision:0:12}-$platform"
if [ "$platform" = android ]; then
  manifest=apps/web/android/app/src/main/AndroidManifest.xml
  # Capacitor grants WebView camera requests only with the Android permission
  # declared. The optional feature keeps the app installable on camera-less devices.
  python3 - "$manifest" <<'PY'
from pathlib import Path
import sys

manifest = Path(sys.argv[1])
text = manifest.read_text()
if 'android.permission.CAMERA' not in text:
    if text.count('</manifest>') != 1:
        raise SystemExit('Unexpected Android manifest template')
    text = text.replace('</manifest>', '''    <uses-permission android:name="android.permission.CAMERA" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
</manifest>''')
    manifest.write_text(text)
PY
  (cd apps/web/android && bash ./gradlew --no-daemon assembleDebug)
  cp apps/web/android/app/build/outputs/apk/debug/app-debug.apk "native-artifacts/$artifact-debug.apk"
else
  /usr/libexec/PlistBuddy -c 'Add :NSCameraUsageDescription string RabbitTree uses the camera to scan cage cards and take animal photos.' apps/web/ios/App/App/Info.plist
  # Stage and add the Filesystem plugin's required-reason declaration to the
  # generated app target's resources (not just to the web assets folder).
  cp scripts/native/PrivacyInfo.xcprivacy apps/web/ios/App/App/PrivacyInfo.xcprivacy
  python3 - apps/web/ios/App/App.xcodeproj/project.pbxproj <<'PYPROJECT'
from pathlib import Path
import re
import sys

project = Path(sys.argv[1])
text = project.read_text()
ref = '9B0B90000100000000000001'
resource = '9B0B90000100000000000002'
for section, item in (
    ('PBXBuildFile', f'\t\t{resource} /* PrivacyInfo.xcprivacy in Resources */ = {{isa = PBXBuildFile; fileRef = {ref} /* PrivacyInfo.xcprivacy */; }};'),
    ('PBXFileReference', f'\t\t{ref} /* PrivacyInfo.xcprivacy */ = {{isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; }};'),
):
    marker = f'/* Begin {section} section */\n'
    if text.count(marker) != 1:
        raise SystemExit(f'Unexpected Xcode template: {section}')
    text = text.replace(marker, marker + item + '\n', 1)
for entry, item in (
    ('Info.plist', f'{ref} /* PrivacyInfo.xcprivacy */'),
    ('public in Resources', f'{resource} /* PrivacyInfo.xcprivacy in Resources */'),
):
    pattern = r'(?m)^(\s*\w+ /\* ' + re.escape(entry) + r' \*/,)$'
    text, count = re.subn(pattern, lambda match: match[0] + '\n\t\t\t\t' + item + ',', text)
    if count != 1:
        raise SystemExit(f'Unexpected Xcode template entry: {entry}')
project.write_text(text)
PYPROJECT

  xcodebuild -project apps/web/ios/App/App.xcodeproj -scheme App -configuration Debug \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath apps/web/ios/build CODE_SIGNING_ALLOWED=NO build
  test -f apps/web/ios/build/Build/Products/Debug-iphonesimulator/App.app/PrivacyInfo.xcprivacy
  ditto -c -k --keepParent apps/web/ios/build/Build/Products/Debug-iphonesimulator/App.app "native-artifacts/$artifact-simulator.zip"
fi

{
  printf '# RabbitTree %s %s test build\n\n' "$version" "$platform"
  printf -- '- Commit: `%s`\n- Capacitor: `%s`\n- API origin: `%s`\n- Public web origin: `%s`\n' \
    "$revision" "$capacitor_version" "$VITE_API_BASE_URL" "${VITE_PUBLIC_URL:-$VITE_API_BASE_URL}"
  printf -- '- Build note: %s\n- Device verification: not run by this job.\n' "$(git log -1 --format=%s)"
  if [ "$platform" = android ]; then printf -- '- Package: debug APK, not for production.\n'
  else printf -- '- Package: iOS Simulator only, unsigned and not a device IPA.\n'; fi
} > "native-artifacts/$artifact.md"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "native-artifacts/$artifact.md" >> "$GITHUB_STEP_SUMMARY"; fi
