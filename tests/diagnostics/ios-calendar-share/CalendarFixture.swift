import Foundation
import WebKit

// Compiled into a disposable offline fixture only, not into #282.
private final class CalendarFixture {
    private let app: AppDelegate
    private let fixtureResult = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Documents/calendar-fixture-result.json")
    private var tick = 0
    private var started = false
    private var presented = false

    init(_ app: AppDelegate) { self.app = app }

    func start() { probe() }

    private func repeatSoon() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.probe() }
    }
    private func finish(_ values: [String: Any]) {
        do {
            try FileManager.default.createDirectory(at: fixtureResult.deletingLastPathComponent(), withIntermediateDirectories: true)
            let data = try JSONSerialization.data(withJSONObject: values)
            try data.write(to: fixtureResult, options: .atomic)
        } catch {
            NSLog("RabbitTree iOS calendar diagnostic could not write result")
        }
    }

    private func probe() {
        tick += 1
        if tick > 92 {
            finish(["error": "Timed out waiting for live WKWebView route, Share bridge or presented UIKit controller",
                    "fixtureInjected": started, "nativeSheetPresented": presented])
            return
        }
        guard let controller = app.window?.rootViewController as? CAPBridgeViewController,
              let web = controller.webView, controller.viewIfLoaded?.window != nil else {
            repeatSoon()
            return
        }
        if !started {
            web.evaluateJavaScript(Self.setup) { value, error in
                if let error = error { self.finish(["error": error.localizedDescription]); return }
                self.started = (value as? String) == "injected"
                self.repeatSoon()
            }
            return
        }
        if controller.presentedViewController is UIActivityViewController { presented = true }
        web.evaluateJavaScript(Self.activateAndRead) { value, error in
            if let error = error { self.finish(["error": error.localizedDescription]); return }
            if let state = value as? [String: Any] {
                if let alert = state["error"] as? String, !alert.isEmpty {
                    self.finish(["error": alert]); return
                }
                if self.presented, let raw = state["url"] as? String, let url = URL(string: raw) {
                    self.verifyFile(url); return
                }
            }
            self.repeatSoon()
        }
    }

    private func verifyFile(_ url: URL) {
        let filename = "rabbittree-show.ics"
        let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("rabbittree-exports").resolvingSymlinksInPath()
        guard url.isFileURL, url.lastPathComponent == filename,
              url.resolvingSymlinksInPath().path.hasPrefix(cache.path + "/"),
              let data = try? Data(contentsOf: url), data.count < 65536,
              let content = String(data: data, encoding: .utf8) else {
            finish(["error": "The live Share bridge did not hand off a readable calendar under the app cache"])
            return
        }
        let lines = content.replacingOccurrences(of: "\r\n ", with: "").components(separatedBy: "\r\n")
        let expected = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "SUMMARY:Native fixture show", "DTSTART;VALUE=DATE:20280312",
                        "DTEND;VALUE=DATE:20280314", "LOCATION:Fixture Hall\\, Fixture Town",
                        "URL:https://rabbit-fixture.invalid/shows/calendar-fixture", "END:VEVENT", "END:VCALENDAR"]
        guard expected.allSatisfy(lines.contains), content.contains("Published start time: 09:30"),
              !content.contains("Private canary") else {
            finish(["error": "Unexpected dates, venue, canonical link, public timing, or private data in staged calendar"])
            return
        }
        finish(["filename": filename, "bytes": data.count, "nativeSheetPresented": true,
                "appPublicRouteActivated": true, "independentRecipientVerified": false, "physicalDeviceVerified": false])
    }

    private static let setup = #"""
    (() => {
      if (window.Capacitor?.getPlatform() !== "ios" ||
          typeof window.Capacitor?.nativePromise !== "function" ||
          !document.querySelector("h1")?.textContent.includes("Everything your rabbitry needs")) return "wait";
      const native = window.Capacitor.nativePromise;
      window.Capacitor.nativePromise = function (plugin, method, options, ...rest) {
        if (plugin === "Share" && method === "share" && options?.files?.length === 1) {
          window.iosCalendarFixtureShare = options.files[0];
        }
        return native.call(this, plugin, method, options, ...rest);
      };
      window.fetch = (input, init) => {
        const request = new URL(typeof input === "string" || input instanceof URL ? input : input.url, location.href);
        if (request.href !== "https://rabbit-fixture.invalid/api/v1/public/shows/calendar-fixture" ||
            (init?.method || "GET").toUpperCase() !== "GET") return Promise.reject(new Error("Offline fixture"));
        return Promise.resolve(new Response(JSON.stringify({
          id: "calendar-fixture", title: "Native fixture show", clubName: "", city: "Fixture Town",
          venueName: "Fixture Hall", address: "", startDate: "2028-03-12", startTime: "09:30",
          endDate: "2028-03-13", endTime: "", entryDeadline: null, cancelled: false, notes: "Private canary omitted."
        }), { headers: { "Content-Type": "application/json" } }));
      };
      window.history.pushState({}, "", "/shows/calendar-fixture");
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
      return "injected";
    })()
    """#
    private static let activateAndRead = #"""
    (() => {
      if (!window.iosCalendarFixtureClicked &&
          document.querySelector("h1")?.textContent.trim() === "Native fixture show") {
        const button = [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Download calendar event");
        if (button && !button.disabled) {
          window.iosCalendarFixtureClicked = true;
          button.click();
        }
      }
      return {url: window.iosCalendarFixtureShare ?? null,
              error: document.querySelector('[aria-label="Calendar download"] [role=alert]')?.textContent ?? null};
    })()
    """#
}
