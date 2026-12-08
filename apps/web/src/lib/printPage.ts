import { Capacitor, registerPlugin } from '@capacitor/core';
import { useRef, useState } from 'react';

const Printer = registerPlugin<{ printWebView(options: { name: string }): Promise<{ canceled?: boolean }> }>('RabbitTreePrinter');

export async function printCurrentPage(name: string): Promise<'browser' | 'native' | 'canceled'> {
  if (!Capacitor.isNativePlatform()) {
    window.print();
    return 'browser';
  }
  if (!Capacitor.isPluginAvailable('RabbitTreePrinter')) {
    throw new Error('Printing is not available in this app version. Update RabbitTree or print from the website.');
  }
  try {
    const { canceled } = await Printer.printWebView({ name });
    return canceled ? 'canceled' : 'native';
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || /^(print canceled|print cancelled)$/i.test(error.message))) {
      return 'canceled';
    }
    throw new Error('Could not open the print dialog. Try again or print from the RabbitTree website.');
  }
}

export function usePrintPage(name: string) {
  const waiting = useRef(false);
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');
  const [printStatus, setPrintStatus] = useState('');

  async function openPrint(beforePrint?: () => void) {
    if (waiting.current) return;
    waiting.current = true;
    setPrinting(true);
    setPrintError('');
    setPrintStatus('');
    try {
      if (beforePrint) {
        beforePrint();
        // Give React and the WebView time to commit the print-ready layout.
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      }
      const result = await printCurrentPage(name);
      if (result === 'native') setPrintStatus('Use your device’s print preview to print or save a PDF. You can dismiss it without printing.');
      else if (result === 'canceled') setPrintStatus('Print canceled.');
    } catch (err) {
      setPrintError(err instanceof Error ? err.message : 'Could not open the print dialog.');
    } finally {
      setPrinting(false);
      waiting.current = false;
    }
  }

  return { openPrint, printing, printError, printStatus };
}
