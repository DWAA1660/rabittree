# RabbitTree app launch smoke and device evidence

Use the artifact and build note from **Native test builds** on the exact revision
under review. The commands below only install a test build into a clean, already
booted emulator or simulator and remove it afterward. They refuse to replace an
existing RabbitTree install. Use a dedicated test instance, not your everyday
emulator or simulator. They do not create an account or use real credentials.

For Android, have platform-tools (adb), a booted and unlocked Android emulator,
and the debug APK. For iOS, have Xcode, a booted iOS Simulator, and the extracted
simulator app. Both commands require Node 22.13+.

    adb devices
    node scripts/native-launch-smoke.mjs android emulator-5554 <downloaded-debug.apk>

    xcrun simctl list devices booted
    node scripts/native-launch-smoke.mjs ios <simulator-udid> <unpacked-App.app>

CI runs these checks against its packaged builds. The Linux Android job verifies
APK compatibility with x86_64 and opens the app on a fresh Android 15 emulator
with networking disabled. The macOS job installs the zipped iOS simulator app.

The Android test requires the signed-out landing page to appear in the
native accessibility hierarchy, not just the splash screen. On iOS, the check
is intentionally narrower: install and start the app through Simulator and
check the returned process ID. Neither test verifies signing, production TLS,
login, photos, system share/print, App Links, or a physical soft keyboard. Use
the build note to record the exact revision and public origins alongside the
smoke JSON. Do not label the artifact device-verified on this evidence alone.

## Capture the remaining evidence

Use the [physical-device checklist](native-runtime.md) on the exact signed or
authorized test build, on Android and iOS. Report each item separately so a
failure of one capability does not hide evidence for another:

| Issues | Evidence to record |
| --- | --- |
| #1, #26 | Build SHA/build ID and device OS; sign in to the authorized QA workspace, open a permitted photo and scan a test cage-card QR code, relaunch and confirm sign-out persists; note the exact API host. |
| #21 | Export CSV and backup, open the saved files with Files or an Android file provider, check the backup can be previewed, then repeat once with cancellation. |
| #23 | Verify margins, pagination, QR readability and cancellation for cage cards, certificates, barn reports and transport trip sheets, using system print or Save as PDF. |
| #63 | Tap public profile, pedigree, route and claim links in Safari/Chrome and a messaging app; confirm external link routing and that an authorized destination survives sign-in. Use only disposable links and do not include the tokens in the report. |
| #81 | In portrait and landscape on each device, focus the lowest fields on long route/handoff forms with the actual on-screen keyboard open; check the focused field stays visible, Save and Cancel can be reached, and rotation preserves form state and usable scroll. Repeat in browser and installed wrapper where supported. |

Record the result as PASS, FAIL (with actual/expected behavior), or NOT RUN.
Do not include passwords, account tokens, production records, or private
screenshots. Keep the associated issue open unless its own acceptance checks pass.
