import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Camera, Printer, QrCode, Search, X } from 'lucide-react';
import { formatWeight, type Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function CageCardsPage() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [showGenotype, setShowGenotype] = useState(true);
  const [showParents, setShowParents] = useState(true);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState('');

  // Camera QR Scanner state
  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then(async (list) => {
      const active = list.filter((r) => ['active', 'junior', 'for_sale'].includes(r.status));
      setRabbits(active);
      setSelectedIds(new Set(active.map((r) => r.id)));

      const entries = await Promise.all(
        active.map(async (r) => {
          const url = `${window.location.origin}/rabbits/${r.id}`;
          const dataUrl = await QRCode.toDataURL(url, { width: 140, margin: 1 });
          return [r.id, dataUrl] as const;
        })
      );
      setQrMap(Object.fromEntries(entries));
    });

    return () => stopCamera();
  }, []);

  function toggleId(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function lookupAndOpen(code: string) {
    setLookupError('');
    try {
      const rabbit = await apiFetch<Rabbit>(`/rabbits/lookup?code=${encodeURIComponent(code.trim())}`);
      stopCamera();
      navigate(`/rabbits/${rabbit.id}`);
    } catch (err: any) {
      setLookupError(err.message || 'Not found');
    }
  }

  async function startCamera() {
    setLookupError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play();
        }
        // Use native BarcodeDetector if available (Chrome, Android, Edge)
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const detector = new BD({ formats: ['qr_code'] });
          const interval = window.setInterval(async () => {
            if (!videoRef.current || !streamRef.current) {
              clearInterval(interval);
              return;
            }
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                clearInterval(interval);
                lookupAndOpen(codes[0].rawValue);
              }
            } catch {
              // ignore frame errors
            }
          }, 500);
        }
      }, 100);
    } catch {
      setLookupError('Camera permission unavailable — enter ear tattoo or code manually below.');
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }

  const cardsToPrint = rabbits.filter((r) => selectedIds.has(r.id));

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Cage Cards & QR Scanner</h1>
          <p className="text-sm text-stone-600">
            Design printable barn cage cards with scannable QR codes, or scan any cage card right at the hutch.
          </p>
        </div>
        <button
          onClick={() => window.print()}
          disabled={cardsToPrint.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
        >
          <Printer className="w-4 h-4" /> Print {cardsToPrint.length} Cage Card{cardsToPrint.length === 1 ? '' : 's'}
        </button>
      </div>

      {/* Barn QR / Tattoo Quick Lookup Bar */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-bold text-sm text-[#1C241E]">
            <QrCode className="w-4 h-4 text-[#1B4332]" /> Instant Barn Lookup
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (lookupCode.trim()) lookupAndOpen(lookupCode);
            }}
            className="w-full sm:flex-1 flex gap-2 sm:min-w-[200px]"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="Type ear tattoo (e.g. MB01) or paste QR link..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-stone-800 text-white text-xs font-semibold cursor-pointer">
              Open
            </button>
          </form>
          <button
            onClick={scanning ? stopCamera : startCamera}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] border border-[#B7E4C7] text-xs font-bold cursor-pointer"
          >
            {scanning ? <X className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {scanning ? 'Stop Camera' : 'Scan QR with Camera'}
          </button>
        </div>

        {lookupError && <div className="text-xs text-red-600 font-medium">{lookupError}</div>}

        {scanning && (
          <div className="relative rounded-xl overflow-hidden bg-black max-w-sm">
            <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
            <div className="absolute inset-0 border-2 border-[#D8F3DC]/60 m-8 rounded-xl pointer-events-none" />
          </div>
        )}
      </div>

      {/* Card Designer Controls */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-stone-700">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showParents}
              onChange={(e) => setShowParents(e.target.checked)}
              className="accent-[#1B4332]"
            />
            Include Sire & Dam
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showGenotype}
              onChange={(e) => setShowGenotype(e.target.checked)}
              className="accent-[#1B4332]"
            />
            Include Genotype
          </label>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {rabbits.map((r) => (
            <button
              key={r.id}
              onClick={() => toggleId(r.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                selectedIds.has(r.id)
                  ? 'bg-[#1B4332] text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {r.name} {r.cage ? `(${r.cage})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Printable 2-Up Cage Card Sheet */}
      <div className="grid sm:grid-cols-2 gap-4">
        {cardsToPrint.map((r) => (
          <div
            key={r.id}
            className="print-break-inside-avoid bg-white rounded-2xl border-2 border-[#1B4332] overflow-hidden shadow-xs"
          >
            <div
              className={`px-4 py-2.5 flex items-center justify-between text-white ${
                r.sex === 'buck' ? 'bg-blue-900' : r.sex === 'doe' ? 'bg-rose-900' : 'bg-[#1B4332]'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-widest opacity-80">
                  {settings?.name || 'RabbitTree'}
                </div>
                <div className="font-bold text-base truncate">
                  {r.prefix ? `${r.prefix} ` : ''}{r.name}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] uppercase opacity-80">Cage</div>
                <div className="font-mono font-bold text-base">{r.cage || '—'}</div>
              </div>
            </div>

            <div className="p-4 flex gap-3 items-start justify-between">
              <div className="space-y-1.5 text-xs flex-1 min-w-0">
                <div className="flex flex-wrap gap-2">
                  <span className="font-bold uppercase px-2 py-0.5 rounded bg-stone-100 text-stone-800">
                    {r.sex}
                  </span>
                  {r.tattoo && (
                    <span className="font-mono font-bold px-2 py-0.5 rounded bg-stone-100 text-stone-800">
                      Tattoo: {r.tattoo}
                    </span>
                  )}
                </div>
                <div className="text-stone-700">
                  <strong>Breed:</strong> {r.breed || '—'} • <strong>Variety:</strong> {r.variety || '—'}
                </div>
                <div className="text-stone-700">
                  <strong>DOB:</strong> {r.dob || '—'} • <strong>Wt:</strong>{' '}
                  {formatWeight(r.weightGrams, settings?.weightUnit)}
                </div>
                {showParents && (
                  <div className="text-stone-600 truncate">
                    <strong>Sire:</strong> {r.sireName || '—'} • <strong>Dam:</strong> {r.damName || '—'}
                  </div>
                )}
                {showGenotype && r.genotype && (
                  <div className="font-mono text-[11px] bg-emerald-50 text-emerald-900 px-2 py-0.5 rounded inline-block">
                    {r.genotype}
                  </div>
                )}
              </div>

              {qrMap[r.id] && (
                <div className="shrink-0 text-center">
                  <img src={qrMap[r.id]} alt={`QR ${r.name}`} className="w-24 h-24 border border-stone-200 rounded-lg" />
                  <div className="text-[9px] text-stone-500 mt-0.5">Scan for Profile</div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
