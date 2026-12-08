# Mobile form checks

Use a test workspace and a device/test build that does not contain real orders or customer information.

1. On Safari on iPhone, both in a browser tab and from the Home Screen, open Transport, then Schedule handoff. Repeat in Chrome on Android, in a tab and installed.
2. Open the keyboard in the final notes field. Verify the complete focused field and caret stay above the keyboard and the fixed bottom navigation cannot cover the dialog.
3. With the keyboard still open, scroll the dialog to reach both Save and Cancel. Cancel using the button and the top Close control in separate attempts. Repeat with the last notes field and Create route in Plan route.
4. Rotate while typing. The same form and text should remain, with the focused field visible. Dismiss and reopen the keyboard and check that the scroll position does not return to the start.
5. Repeat at narrow widths (320 and 390 CSS pixels), in landscape, and on a screen with a home indicator. Confirm that regular pinch/zoom is still available.

The Playwright fixture uses actual page layout at 320 and 390 CSS pixels and simulates the visual viewport moving and shrinking. It does not exercise real iOS or Android keyboards, system cancel gestures, or safe-area hardware; record those separately for release sign-off.
