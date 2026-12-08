# Native test builds and sign-off

The **Native test builds** Actions workflow runs for native-relevant PRs and main pushes,
and any `v*` tag push. For a GitHub release, open the successful run for its exact tag/commit
and download the Android and iOS artifacts. You can also run the workflow manually on the
release ref and supply the public HTTPS API and website origins. The default for both is
`https://rabbit.lunes.host`. These settings are embedded in distributable frontend code:
never use a token, test password, or URL with credentials.

Every artifact includes the app version and commit in its filename and a build note with
the commit, Capacitor version, configured origins, and latest commit subject. GitHub Actions
retains test artifacts for 30 days. They are not attached to a public release automatically.

- **Android:** debug APK. For an authorized device with USB debugging enabled, install
  with `adb install -r <file>-debug.apk`. A previously installed copy signed with a
  different debug key may require a separate device/profile; don't uninstall a copy that
  contains unsynced data.
- **iOS:** unsigned simulator `.app` zipped for transport. Unzip on a Mac, boot an iOS
  simulator, then run `xcrun simctl install booted App.app` and
  `xcrun simctl launch booted com.rabbittree.app`. A physical device requires a separately
  signed build of the same SHA and origins through the maintainer's normal Xcode device
  signing or TestFlight path. No signing material is needed for CI or stored in the repo.
  To build a device variant, open the generated Xcode project from the same clean checkout
  process, select the authorized development team/destination, and build under that profile.

For local test packages, run `npm ci` from a clean checkout, then:
`VITE_API_BASE_URL=https://rabbit.lunes.host bash scripts/native-build.sh android` (or
`ios` on macOS). Android requires Java 21 and Android SDK 35; iOS CI selects Xcode 16.4
and uses SPM. The script regenerates the platform project using the exact version of
Capacitor core in the lockfile and applies camera declarations and the iOS Filesystem privacy manifest. Use a new clean checkout
to regenerate rather than reusing an existing native directory.

## What CI checks

The separate network contract runs the production-mode API against a temporary loopback
SQLite database with synthetic accounts. For both Capacitor origins (`https://localhost`
on Android and `capacitor://localhost` on iOS), it checks health, CORS preflight, login,
authenticated session lookup, photo upload/download, and that requests without a token
return 401. It never signs in to or mutates the hosted service. The package script checks
that the requested API host made it into the copied web bundle. These checks do not launch
a WebView or verify the live host, sign-out UI, permissions, TLS trust, or offline behavior.

For the hosted API configure both exact native origins in `CORS_ORIGINS` along with any
separate public browser origins. Ensure the public API has a valid HTTPS certificate and
serves `/api/v1/healthcheck` and `/uploads` through the same host.

## Physical-device verification before sign-off

Use the release-candidate SHA and configured origins. With a designated QA account in an
authorized QA workspace, run the following on **both** physical platforms (an emulator or
simulator is not a substitute). Use only disposable records and images; do not include
credentials, share tokens, or private records in the report.

1. Launch from a clean install and sign in. Verify the account and rabbit list are fetched
   from the intended HTTPS API rather than a local WebView page.
2. Upload a small photo to a disposable rabbit and reopen its record. Confirm the thumbnail
   and full image load after restart. Try the camera permission prompt and scan a known
   valid cage-card QR code. Confirm denied camera access has a usable fallback.
3. Open a known public or QR link from outside the app and verify the correct authorized
   destination opens (browser fallback is acceptable only if that is the documented behavior
   for that link). Do not infer app-link registration from a link opening in the browser.
4. Sign out, restart, and verify the sign-in screen remains visible and private rabbit
   records do not load until signing in again.

5. In Settings, export a backup and a CSV. On iOS, choose **Save to Files** and reopen
   both in Files. On Android, choose an installed file/storage destination from the
   chooser, then reopen the saved files there. Android destinations depend on the
   device’s installed apps; if none offers a file-save action, use browser Downloads.
   Dismiss the chooser once and confirm the app reports cancellation; then retry.
   With a small synthetic workspace, preview the exported backup to verify it is valid.

6. Open the system print preview for cage cards, a pedigree certificate, a barn report,
   and a transport trip sheet. Confirm preview or Save as PDF shows complete content,
   readable sizes and margins, expected page breaks, and intact cage-card QR images.
   Cancel once and verify no print job starts; retry and inspect the saved PDF if the
   platform offers it. The app opens the OS dialog and cannot confirm printer completion.

Record platform, OS/device, exact SHA, artifact/build ID, API/public origins, and pass/fail
by step on the release candidate. Only then mark a build device-verified.
