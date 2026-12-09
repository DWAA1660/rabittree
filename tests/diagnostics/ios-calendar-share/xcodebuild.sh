#!/usr/bin/env bash
set -euo pipefail
: "$RABBITTREE_DIAGNOSTIC_ROOT"
# Intercept the repository script's single App project build, not queries or SwiftPM.
if [[ "$*" == *'apps/web/ios/App/App.xcodeproj'* ]]; then
  python3 - "$RABBITTREE_DIAGNOSTIC_ROOT" <<'PY'
import pathlib, sys
root = pathlib.Path(sys.argv[1])
delegate = root / 'apps/web/ios/App/App/AppDelegate.swift'
source = delegate.read_text()
point = '        // Override point for customization after application launch.\n        return true'
assert source.count(point) == 1, 'Unexpected generated AppDelegate template'
call = '''        if ProcessInfo.processInfo.environment["RABBITTREE_IOS_CALENDAR_FIXTURE"] == "1" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { CalendarFixture(self).start() }
        }
'''
source = source.replace(point, call + point)
source += '\n' + (root / 'tests/diagnostics/ios-calendar-share/CalendarFixture.swift').read_text()
delegate.write_text(source)
PY
fi
exec /usr/bin/xcodebuild "$@"
