# Native notification sign-off

The notification badge refreshes on app resume; it pauses while backgrounded, offline,
or hidden. A failed feed request retains the last badge count. While the app stays
active, successive failures increase the delay up to two minutes. A successful refresh
returns it to ten seconds. Coming back online or foregrounding the app requests a
new snapshot right away and applies the server’s absolute counts, never an increment.

## Resume checklist

On an Android and iOS release candidate from [the native runtime guide](native-runtime.md),
use two designated QA accounts, with the recipient signed in to the app. Do not use
a production workspace or report private message contents in the test evidence.

1. Open the recipient’s notification menu and note the unread count. Background the app
   without force-closing it. Send one message from the other QA account.
2. Return to the recipient’s app. Expect the count to increase by exactly one once
   and the notification to appear once. Open and read it, then repeat.
3. Repeat with the recipient offline while backgrounded. Return to the app, reconnect,
   and verify it updates once with no duplicate items. On a connection failure the badge
   should keep its last confirmed value.
4. Record the device/OS, artifact and commit, staging host and observed result.

## Remaining work: optional remote alerts

Resume refresh does not show a system alert while the app is suspended or terminated.
Remote alerts require a provisioned push provider and a signed device app. Do not turn
on messaging by default or expose message contents on the lock screen. A rollout
should include per-event opt-in, server-side account binding and token revocation
on sign-out, and a signed device check that opting out stops new alerts. Credentials
belong in the approved provider/deployment setup, not this repository or the web bundle.
