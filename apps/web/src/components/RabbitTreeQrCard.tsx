import { publicUrl } from '../lib/publicUrl';
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Printer, QrCode } from 'lucide-react';
import { getSpeciesTerms, type SpeciesMode } from '@rabbittree/shared';

interface RabbitTreeQrCardProps {
  name: string;
  slug: string;
  rabbitreeNumber: string;
  speciesMode?: SpeciesMode;
  prefix?: string;
  arbaNumber?: string;
  location?: string;
  compact?: boolean;
}

export function RabbitTreeQrCard({
  name,
  slug,
  rabbitreeNumber,
  speciesMode = 'rabbits',
  prefix,
  arbaNumber,
  location,
  compact = false,
}: RabbitTreeQrCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const terms = getSpeciesTerms(speciesMode);
  const scanUrl = rabbitreeNumber
    ? publicUrl(`/rt/${rabbitreeNumber}`)
    : publicUrl(`/r/${slug}`);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(scanUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1B4332', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [scanUrl]);

  function copyLink() {
    navigator.clipboard.writeText(scanUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function downloadQrPng() {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${(rabbitreeNumber || slug || 'rabbittree').toLowerCase()}-qr.png`;
    a.click();
  }

  function printShowSign() {
    if (!qrDataUrl) return;
    const w = window.open('', '_blank', 'width=720,height=900');
    if (!w) return;
    const escapedName = name.replace(/</g, '&lt;');
    const escapedLoc = (location || '').replace(/</g, '&lt;');
    w.document.write(`<!doctype html>
<html>
<head>
  <title>${escapedName} — RabbitTree QR Sign</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px; background: #fff; color: #1C241E; display: flex; justify-content: center; }
    .card { border: 4px solid #1B4332; border-radius: 24px; padding: 36px; max-width: 520px; width: 100%; text-align: center; }
    .badge { display: inline-block; background: #EDF6F0; color: #1B4332; border: 2px solid #B7E4C7; padding: 6px 18px; border-radius: 999px; font-weight: 800; font-size: 18px; letter-spacing: 0.08em; font-family: ui-monospace, monospace; }
    h1 { margin: 16px 0 4px; font-size: 32px; color: #1B4332; }
    .sub { color: #57534e; font-size: 15px; margin-bottom: 20px; }
    .qr { width: 280px; height: 280px; margin: 0 auto 18px; border: 2px solid #E5E2D8; border-radius: 16px; padding: 10px; }
    .cta { font-size: 16px; font-weight: 700; color: #1C241E; margin-bottom: 6px; }
    .url { font-size: 13px; font-family: ui-monospace, monospace; color: #57534e; word-break: break-all; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <div class="card">
    <div style="font-size: 13px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #2D6A4F; margin-bottom: 10px;">
      ${terms.emoji} RabbitTree Verified ${terms.programLabel}
    </div>
    ${rabbitreeNumber ? `<div class="badge">${rabbitreeNumber}</div>` : ''}
    <h1>${escapedName}</h1>
    <div class="sub">
      ${[prefix ? `Prefix: ${prefix}` : '', arbaNumber ? `ARBA #${arbaNumber}` : '', escapedLoc].filter(Boolean).join(' • ')}
    </div>
    <img class="qr" src="${qrDataUrl}" alt="RabbitTree QR Code" />
    <div class="cta">Scan to view our available stock, pedigrees &amp; contact info</div>
    <div class="url">${scanUrl}</div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    w.document.close();
  }

  return (
    <div className={`rounded-2xl border border-[#B7E4C7] bg-[#EDF6F0]/55 ${compact ? 'p-4' : 'p-5'} flex flex-col sm:flex-row items-center gap-4`}>
      <div className="bg-white p-2.5 rounded-2xl border border-[#E5E2D8] shadow-xs shrink-0">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`QR code for ${name}`}
            className={compact ? 'w-32 h-32' : 'w-36 h-36'}
          />
        ) : (
          <div className={`${compact ? 'w-32 h-32' : 'w-36 h-36'} flex items-center justify-center text-stone-400`}>
            <QrCode className="w-10 h-10" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-[#2D6A4F]">
            Official RabbitTree Number
          </span>
          {rabbitreeNumber && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#1B4332] text-white font-mono text-xs font-extrabold tracking-wider">
              {rabbitreeNumber}
            </span>
          )}
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          Buyers &amp; show visitors can scan this QR code or search <strong>{rabbitreeNumber || slug}</strong> on RabbitTree to jump straight to your {terms.programLabel.toLowerCase()} showcase, available stock, and pedigrees.
        </p>
        <code className="block text-[11px] text-stone-600 bg-white/90 border border-stone-200 rounded-lg px-2.5 py-1.5 break-all">
          {scanUrl}
        </code>
        <div className="flex flex-wrap justify-center sm:justify-start gap-2 pt-1">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
          <button
            type="button"
            onClick={downloadQrPng}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Save QR PNG
          </button>
          <button
            type="button"
            onClick={printShowSign}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print Show Sign
          </button>
          <a
            href={scanUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-[#1B4332]"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open
          </a>
        </div>
      </div>
    </div>
  );
}
