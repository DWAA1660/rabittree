package com.rabbittree.printer;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RabbitTreePrinter")
public class RabbitTreePrinterPlugin extends Plugin {
    @PluginMethod
    public void printWebView(PluginCall call) {
        final String name = call.getString("name", "RabbitTree document");
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                WebView webView = getBridge().getWebView();
                if (manager == null || webView == null) {
                    call.reject("System print preview is unavailable.");
                    return;
                }
                manager.print(name, webView.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                // Android exposes the print job, but no chooser-dismissal callback to this WebView.
                call.resolve();
            } catch (RuntimeException error) {
                call.reject("Could not open system print preview.", error);
            }
        });
    }
}
