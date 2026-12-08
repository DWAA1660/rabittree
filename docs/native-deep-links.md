# Verified RabbitTree app links

The app handles shared links under `/r/<slug>`, `/rt/<number>`, `/routes/<id>`,
`/p/<token>`, and `/transfer/<token>`. Both platforms must verify the same
public HTTPS website origin built into the app. These are standard HTTPS links,
not a custom scheme. If the OS cannot verify the association, the site still
handles the link in the browser.

When the OS opens the installed app, the listener handles both cold and warm
launches. It accepts only the configured HTTPS origin and supported path shapes;
query strings and fragments are not routed. The link opens the public preview,
not a privileged operation. A signed-out buyer can use **Sign In** or **Sign Up**
from the claim preview and return to the same claim afterward. Existing server
checks still decide who can claim a transfer.

## Prepare a signed build and website association

1. Set `RABBITTREE_APP_LINK_HOST` to the exact public website DNS name. Set
   `VITE_PUBLIC_URL=https://<that-host>` when it differs from the API origin;
   `VITE_API_BASE_URL` still points at the API. Use these settings when building
   as documented in [Native test builds](native-runtime.md). A standard CI test
   build with no app-link host set does not enable OS verification.
2. Obtain the SHA-256 fingerprint of the Android certificate actually signing
   the intended package (use the Play app-signing certificate for Play builds,
   not the upload certificate). Set `RABBITTREE_ANDROID_SHA256` to the colon-separated
   fingerprint or a comma-separated list during approved key rotation. Never
   publish local debug fingerprints on the production website.
3. Set `RABBITTREE_IOS_APP_ID_PREFIX` to the signed app's 10-character Apple App
   ID prefix, usually its Team ID. Enable the Associated Domains capability for
   `com.rabbittree.app` and provision the release build with it. The build script
   adds the entitlement only when the host is set; it does not sign the app.
4. From the repository root, run
   `node scripts/native-deep-links.mjs write-associations /path/to/website-output`.
   Review the generated files and serve them as JSON at these **exact** paths,
   on the public link host, with no redirects or sign-in:
   - `/.well-known/assetlinks.json`
   - `/.well-known/apple-app-site-association` (no extension)

For RabbitTree's single-process deployment, set `NATIVE_ASSOCIATION_DIR` on the
API server to the exact website output directory passed to `write-associations`
(the server reads its `.well-known` subdirectory). If a separate host serves
the website, configure that host to serve the two exact paths instead.
Keep the generated association in deployment configuration so it survives
rebuilds; the generator does not deploy or contact the host. Apple
and Android may cache the association. Use staging with staging signing to
verify safely before changing the public association.

## Check the deployed association before testing a device

Using the same four settings as the generator (link host, public origin or
API origin fallback, Android SHA-256 fingerprints and iOS App ID prefix), run:

```sh
node scripts/check-native-associations.mjs
```

This read-only check fetches both exact URLs over HTTPS without following
redirects or signing in. It rejects HTML fallback pages, unexpected Android
signing certificates, and mismatches in the iOS app ID or route scope. It
does not change the server or verify the signed binary or platform caches.
Use it again after changing hosts or rotating signing keys.

## Device sign-off (required)

- On a physical Android device with the correctly signed app, first verify the
  host under `adb shell pm get-app-links com.rabbittree.app`. On iOS, install the
  signed app with the matching Associated Domains entitlement.
- Tap one link of each supported kind in a messaging app and then from a link on
  another site in Safari/Chrome. Also try a second supported link while the app
  is running, and confirm an unrelated URL remains on the website. Typing or
  pasting an address into a browser bar isn't a reliable activation test; Safari
  may also intentionally stay in the browser for same-domain navigation.
- Use a disposable claim from a staging account. Start signed out, open the
  link, follow the claim preview's sign-in and verify it returns to that exact
  destination. Confirm the existing account restriction still applies.
- Record app commit/build, platform and signing setup, host verification status,
  and outcomes. Do not include private claim tokens in reports or public issues.

A generated fixture, unsigned simulator bundle, or debug APK alone does not
verify the production association or physical device behavior.

Platform references: [Android App Links](https://developer.android.com/training/app-links/add-applinks)
and [Apple associated domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains).
