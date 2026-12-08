import Capacitor
import UIKit
import WebKit

@objc(RabbitTreePrinterPlugin)
public class RabbitTreePrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RabbitTreePrinterPlugin"
    public let jsName = "RabbitTreePrinter"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "printWebView", returnType: CAPPluginReturnPromise)]

    @objc func printWebView(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.bridge?.webView,
                  let view = self?.bridge?.viewController?.view,
                  UIPrintInteractionController.isPrintingAvailable else {
                call.reject("System print preview is unavailable.")
                return
            }
            let controller = UIPrintInteractionController.shared
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = call.getString("name") ?? "RabbitTree document"
            info.outputType = .general
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            let completion: UIPrintInteractionController.CompletionHandler = { _, completed, error in
                if error != nil {
                    call.reject("System printing failed.")
                } else {
                    call.resolve(["canceled": !completed])
                }
            }
            let shown: Bool
            if view.traitCollection.userInterfaceIdiom == .pad {
                let anchor = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                shown = controller.present(from: anchor, in: view, animated: true, completionHandler: completion)
            } else {
                shown = controller.present(animated: true, completionHandler: completion)
            }
            if !shown { call.reject("Could not open system print preview.") }
        }
    }
}
