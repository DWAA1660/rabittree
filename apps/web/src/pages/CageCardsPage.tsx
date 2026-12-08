import { usePrintPage } from '../lib/printPage';
import { publicUrl } from '../lib/publicUrl';
import { CameraSession } from '../lib/cameraSession';
import { cameraMessage, cameraProblem, decodeCageQrPhoto } from '../lib/cageQr';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Camera, ImagePlus, Printer, QrCode, Search, X } from 'lucide-react';
import { formatWeight, type Rabbit } from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type QrDetector = { detect(video: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type QrDetectorConstructor = new (options: { formats: string[] }) => QrDetector;

function getQrDetector(): QrDetectorConstructor | undefined {
  return (window as Window & { BarcodeDetector?: QrDetectorConstructor }).BarcodeDetector;
}

export function CageCardsPage() {
  const { openPrint, printing, printError, printStatus } = usePrintPage('RabbitTree cage cards');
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
  const [cameraState, setCameraState] = useState<'closed' | 'opening' | 'scanning'>('closed');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const photoInput = useRef<HTMLInputElement | null>(null);
  const photoRevision = useRef(0);
  const detectorRef = useRef<QrDetector | null>(null);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const camera = useRef(new CameraSession()).current;
  const cancelScan = useRef<(() => void) | null>(null);

  const stopCamera = useCallback(() => {
    cancelScan.current?.();
    camera.stop();
    setCameraState('closed');
  }, [camera]);

  useEffect(() => {
    let active = true;
    apiFetch<Rabbit[]>('/rabbits').then(async (list) => {
      if (!active) return;
      const printable = list.filter((r) => ['active', 'junior', 'for_sale'].includes(r.status));
      setRabbits(printable);
      setSelectedIds(new Set(printable.map((r) => r.id)));

      const entries = await Promise.all(
        printable.map(async (r) => {
          const url = publicUrl(`/rabbits/${r.id}`);
          const dataUrl = await QRCode.toDataURL(url, { width: 140, margin: 1 });
          return [r.id, dataUrl] as const;
        })
      );
      if (active) setQrMap(Object.fromEntries(entries));
    });

    return () => { active = false; };
  }, []);

  useEffect(() => {
    function pauseIfHidden() {
      if (document.hidden) stopCamera();
    }
    document.addEventListener('visibilitychange', pauseIfHidden);
    window.addEventListener('pagehide', stopCamera);
    return () => {
      document.removeEventListener('visibilitychange', pauseIfHidden);
      window.removeEventListener('pagehide', stopCamera);
      cancelScan.current?.();
      camera.stop();
      photoRevision.current++;
    };
  }, [camera, stopCamera]);

  function toggleId(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const lookupAndOpen = useCallback(async (code: string, isCurrent: () => boolean = () => true): Promise<boolean> => {
    setLookupError('');
    try {
      const rabbit = await apiFetch<Rabbit>(`/rabbits/lookup?code=${encodeURIComponent(code.trim())}`);
      if (!isCurrent()) return false;
      stopCamera();
      navigate(`/rabbits/${rabbit.id}`);
      return true;
    } catch (err: any) {
      if (isCurrent()) setLookupError(err.message || 'Not found');
      return false;
    }
  }, [navigate, stopCamera]);

  async function startCamera() {
    setLookupError('');
    const DeviceDetector = getQrDetector();
    if (!DeviceDetector) {
      setLookupError(cameraMessage['unsupported-scanner']);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setLookupError(cameraMessage.unavailable);
      return;
    }
    try {
      detectorRef.current = new DeviceDetector({ formats: ['qr_code'] });
    } catch {
      setLookupError(cameraMessage['unsupported-scanner']);
      return;
    }

    setCameraState('opening');
    try {
      const stream = await camera.start(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }));
      if (!stream || camera.activeStream !== stream) return;
      if (document.hidden) {
        stopCamera();
        return;
      }
      setCameraState('scanning');
    } catch (error) {
      stopCamera();
      setLookupError(cameraMessage[cameraProblem(error)]);
    }
  }

  async function scanPhoto(file: File) {
    stopCamera();
    setLookupError('');
    setReadingPhoto(true);
    const revision = ++photoRevision.current;
    const isCurrent = () => revision === photoRevision.current;
    try {
      const code = await decodeCageQrPhoto(file);
      if (!isCurrent()) return;
      if (!code?.trim()) {
        setLookupError('No QR code found in this photo. Try a clearer, closer photo or type the ear tattoo.');
        return;
      }
      setLookupCode(code);
      await lookupAndOpen(code, isCurrent);
    } catch (error) {
      if (isCurrent()) setLookupError(error instanceof Error ? error.message : 'Could not scan this photo. Try a JPG or PNG.');
    } finally {
      if (isCurrent()) setReadingPhoto(false);
    }
  }

  useEffect(() => {
    if (cameraState !== 'scanning') return;
    const stream = camera.activeStream;
    const videoElement = videoRef.current;
    if (!stream || !videoElement) return;
    const video = videoElement;
    const detector = detectorRef.current;
    if (!detector) {
      stopCamera();
      return;
    }
    const activeDetector = detector;
    let stopped = false;
    let timer: number | undefined;
    function cancel() {
      stopped = true;
      window.clearTimeout(timer);
      video.srcObject = null;
    }
    cancelScan.current = cancel;
    video.srcObject = stream;
    async function scan(detector: QrDetector) {
      if (stopped) return;
      try {
        const [code] = await detector.detect(video);
        if (!stopped && code?.rawValue) {
          const opened = await lookupAndOpen(code.rawValue, () => !stopped);
          if (!stopped && !opened) stopCamera();
          return;
        }
      } catch {
        // A frame may not be ready yet. Try again while this session is current.
      }
      if (!stopped) timer = window.setTimeout(() => void scan(detector), 500);
    }
    async function playAndScan() {
      try {
        await video.play();
        if (!stopped) timer = window.setTimeout(() => void scan(activeDetector), 500);
      } catch {
        if (stopped) return;
        stopCamera();
        setLookupError('Could not show the live camera. Try again or choose a QR photo.');
      }
    }
    void playAndScan();
    return () => {
      cancel();
      if (cancelScan.current === cancel) cancelScan.current = null;
    };
  }, [camera, cameraState, lookupAndOpen, stopCamera]);

  const cardsToPrint = rabbits.filter((r) => selectedIds.has(r.id));

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1C241E]">Cage Cards & QR</h1>
          <p className="text-sm text-stone-600">
            Design printable barn cage cards with scannable QR codes, or scan any cage card right at the hutch.
          </p>
        </div>
        <button
          onClick={() => void openPrint()}
          disabled={printing || cardsToPrint.length === 0}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
        >
          <Printer className="w-4 h-4" /> Print {cardsToPrint.length} Cage Card{cardsToPrint.length === 1 ? '' : 's'}
        </button>
      </div>

      {printError && <p role="alert" className="no-print text-sm text-red-700">{printError}</p>}
      {printStatus && <p role="status" className="no-print text-sm text-stone-600">{printStatus}</p>}

      {/* Barn QR / Tattoo Quick Lookup Bar */}
      <div className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-bold text-sm text-[#1C241E]">
            <QrCode className="w-4 h-4 text-[#1B4332]" /> Instant Barn Lookup
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!lookupCode.trim()) return;
              photoRevision.current++;
              setReadingPhoto(false);
              stopCamera();
              void lookupAndOpen(lookupCode);
            }}
            className="w-full sm:flex-1 flex gap-2 sm:min-w-[200px]"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                aria-label="Ear tattoo or QR link"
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
            type="button"
            onClick={cameraState === 'closed' ? startCamera : stopCamera}
            disabled={readingPhoto}
            aria-describedby="cage-camera-explanation"
            className="inline-flex min-h-11 items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EDF6F0] text-[#1B4332] border border-[#B7E4C7] text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {cameraState !== 'closed' ? <X className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {cameraState === 'opening' ? 'Cancel Camera' : cameraState === 'scanning' ? 'Stop Camera' : 'Scan QR with Camera'}
          </button>
          <input
            ref={photoInput}
            hidden
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void scanPhoto(file);
            }}
          />
          <button
            type="button"
            onClick={() => photoInput.current?.click()}
            disabled={readingPhoto}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold text-stone-700 disabled:opacity-50"
          >
            <ImagePlus className="w-4 h-4" /> {readingPhoto ? 'Reading QR photo…' : 'Choose QR photo'}
          </button>
        </div>
        <p id="cage-camera-explanation" className="text-xs text-stone-600">
          Live scanning asks for camera access to read the cage card. You can also choose a QR photo without granting camera access, or type the ear tattoo. Photos are decoded on your device.
        </p>
        {readingPhoto && <p role="status" className="sr-only">Reading QR photo.</p>}
        {lookupError && <div role="alert" className="text-xs text-red-600 font-medium">{lookupError}</div>}

        {cameraState === 'scanning' && (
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
