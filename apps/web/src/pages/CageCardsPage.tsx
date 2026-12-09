import './CageCardsPage.css';
import {
  ALL_CAGE_SECTIONS, CARDS_PER_SHEET, UNASSIGNED_CAGE_SECTION, buildCageSections,
  cageCardSelectionForQuery, cageCardSheets, filterCageCards, sectionOf,
} from '../lib/cageCardSelection';
import { CAGE_CARD_PAPER, readCageCardPresets, writeCageCardPresets, type CageCardPaper, type CageCardPreset, type CageCardStyle } from '../lib/cageCardDesigner';
import { usePrintPage } from '../lib/printPage';
import { publicUrl } from '../lib/publicUrl';
import { CameraSession } from '../lib/cameraSession';
import { cameraMessage, cameraProblem, decodeCageQrPhoto } from '../lib/cageQr';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { Camera, ImagePlus, Printer, QrCode, Search, X } from 'lucide-react';
import { formatWeight, type BarnCage, type Rabbit } from '@rabbittree/shared';
import { ApiError, apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

type LookupChoice = Pick<Rabbit, 'id' | 'prefix' | 'name' | 'species' | 'cage' | 'status' | 'tattoo'>;

type QrDetector = { detect(video: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type QrDetectorConstructor = new (options: { formats: string[] }) => QrDetector;

function getQrDetector(): QrDetectorConstructor | undefined {
  return (window as Window & { BarcodeDetector?: QrDetectorConstructor }).BarcodeDetector;
}

type CageQr = { state: 'ready'; dataUrl: string } | { state: 'failed' | 'loading' };

async function prepareCageQr(id: string): Promise<CageQr> {
  try {
    const dataUrl = await QRCode.toDataURL(publicUrl(`/rabbits/${id}`), { width: 140, margin: 1 });
    return { state: 'ready', dataUrl };
  } catch {
    return { state: 'failed' };
  }
}

export function CageCardsPage() {
  const { openPrint, printing, printError, printStatus } = usePrintPage('RabbitTree cage cards');
  const { settings, user } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const [rabbits, setRabbits] = useState<Rabbit[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [qrMap, setQrMap] = useState<Record<string, CageQr>>({});
  const qrGeneration = useRef(0);
  const qrCache = useRef(new Map<string, CageQr>());
  const qrPending = useRef(new Map<string, Promise<void>>());
  type PrintBatch = { key: string; generation: number; ids: string[] };
  const printBatchRef = useRef<PrintBatch | null>(null);
  const [printBatch, setPrintBatch] = useState<PrintBatch | null>(null);
  const missingQrDialog = useRef<HTMLDialogElement>(null);
  const printButton = useRef<HTMLButtonElement>(null);
  const missingTitleId = React.useId();
  const [herdError, setHerdError] = useState('');
  const [cardsLoading, setCardsLoading] = useState(true);
  const [cardsRevision, setCardsRevision] = useState(0);
  const [cages, setCages] = useState<BarnCage[] | null>(null);
  const [cagesError, setCagesError] = useState(false);
  const [section, setSection] = useState(ALL_CAGE_SECTIONS);
  const [speciesFilter, setSpeciesFilter] = useState('');
  const [cardFilter, setCardFilter] = useState('');
  const [previewPage, setPreviewPage] = useState(0);
  const [showGenotype, setShowGenotype] = useState(true);
  const [showParents, setShowParents] = useState(true);
  const [cardStyle, setCardStyle] = useState<CageCardStyle>('color');
  const [paper, setPaper] = useState<CageCardPaper>('letter');
  const [presets, setPresets] = useState<CageCardPreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [selectedPreset, setSelectedPreset] = useState('');
  const [presetStatus, setPresetStatus] = useState('');
  const [presetError, setPresetError] = useState('');

  useEffect(() => {
    setPresets(user?.id ? readCageCardPresets(user.id) : []);
    setPresetName('');
    setSelectedPreset('');
    setPresetStatus('');
    setPresetError('');
    setShowParents(true);
    setShowGenotype(true);
    setCardStyle('color');
  }, [user?.id]);

  function savePreset() {
    if (!user?.id) return;
    const name = presetName.trim();
    setPresetStatus('');
    setPresetError('');
    if (!name) {
      setPresetError('Enter a preset name.');
      return;
    }
    const existing = presets.find(item => item.name.toLowerCase() === name.toLowerCase());
    if (!existing && presets.length >= 20) {
      setPresetError('This device already has 20 presets. Remove one before saving a new preset.');
      return;
    }
    const preset = { name, style: cardStyle, showParents, showGenotype };
    try {
      const next = [...presets.filter(item => item !== existing), preset];
      writeCageCardPresets(user.id, next);
      setPresets(next);
      setSelectedPreset(name);
      setPresetStatus(existing ? 'Cage-card preset updated.' : 'Cage-card preset saved.');
    } catch {
      setPresetError('Could not save the preset on this device. Keep this page open and try again.');
    }
  }

  function applyPreset() {
    const preset = presets.find(item => item.name === selectedPreset);
    if (!preset) return;
    setCardStyle(preset.style);
    setShowParents(preset.showParents);
    setShowGenotype(preset.showGenotype);
    setPresetName(preset.name);
    setPresetError('');
    setPresetStatus('Cage-card preset applied. Animal selection did not change.');
  }

  function removePreset() {
    if (!user?.id || !selectedPreset) return;
    setPresetStatus('');
    setPresetError('');
    try {
      const next = presets.filter(item => item.name !== selectedPreset);
      writeCageCardPresets(user.id, next);
      setPresets(next);
      if (presetName === selectedPreset) setPresetName('');
      setSelectedPreset('');
      setPresetStatus('Cage-card preset removed.');
    } catch {
      setPresetError('Could not remove the preset on this device.');
    }
  }
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupChoices, setLookupChoices] = useState<LookupChoice[]>([]);
  const lookupRevision = useRef(0);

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
    qrGeneration.current++;
    qrCache.current.clear();
    qrPending.current.clear();
    setQrMap({});
    setCardsLoading(true);
    setHerdError('');
    apiFetch<Rabbit[]>('/rabbits').then((list) => {
      if (!active) return;
      const printable = list.filter((r) => r.origin !== 'external' && ['active', 'junior', 'for_sale'].includes(r.status));
      setRabbits(printable);

    }).catch(() => {
      if (active) setHerdError('Could not load the herd for cage cards.');
    }).finally(() => {
      if (active) setCardsLoading(false);
    });

    return () => { active = false; qrGeneration.current++; };
  }, [cardsRevision]);

  const ensureCageQr = useCallback((id: string, retry = false): Promise<void> => {
    const active = qrPending.current.get(id);
    if (active) return active;
    const previous = qrCache.current.get(id);
    if (previous && (!retry || previous.state !== 'failed')) return Promise.resolve();
    const generation = qrGeneration.current;
    setQrMap((current) => ({ ...current, [id]: { state: 'loading' } }));
    const pending = Promise.resolve().then(() => prepareCageQr(id)).then((result) => {
      if (generation !== qrGeneration.current) return;
      qrPending.current.delete(id);
      qrCache.current.set(id, result);
      setQrMap((current) => ({ ...current, [id]: result }));
    });
    qrPending.current.set(id, pending);
    return pending;
  }, []);

  function retryCageQr(id: string) {
    if (qrMap[id]?.state === 'failed' && !cardsLoading && !herdError) return ensureCageQr(id, true);
  }

  useEffect(() => {
    setSelectedIds(cageCardSelectionForQuery(rabbits, search));
    setPreviewPage(0);
  }, [rabbits, search]);

  useEffect(() => {
    const request = new AbortController();
    void apiFetch<BarnCage[]>('/barn/cages', { signal: request.signal })
      .then((list) => {
        if (!request.signal.aborted) {
          setCages(list);
          setCagesError(false);
        }
      }).catch(() => {
        if (!request.signal.aborted) {
          setCages(null);
          setSection(ALL_CAGE_SECTIONS);
          setCagesError(true);
        }
      });
    return () => request.abort();
  }, [cardsRevision]);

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
    const revision = ++lookupRevision.current;
    const stillCurrent = () => isCurrent() && revision === lookupRevision.current;
    setLookupError('');
    setLookupChoices([]);
    try {
      const rabbit = await apiFetch<Rabbit>(`/rabbits/lookup?code=${encodeURIComponent(code.trim())}`, { offlineCache: false });
      if (!stillCurrent()) return false;
      stopCamera();
      navigate(`/rabbits/${rabbit.id}`);
      return true;
    } catch (error) {
      if (!stillCurrent()) return false;
      const body = error instanceof ApiError ? error.responseBody : null;
      if (error instanceof ApiError && error.status === 409 && error.code === 'AMBIGUOUS_TATTOO' &&
          body && typeof body === 'object' && 'matches' in body && Array.isArray(body.matches) && body.matches.length > 1) {
        setLookupChoices(body.matches as LookupChoice[]);
        stopCamera();
        return true;
      }
      setLookupError(error instanceof Error ? error.message : 'Not found');
      return false;
    }
  }, [navigate, stopCamera]);

  async function startCamera() {
    lookupRevision.current++;
    setLookupChoices([]);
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
    lookupRevision.current++;
    setLookupChoices([]);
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

  const cageSections = buildCageSections(cages ?? []);
  const visibleCards = filterCageCards(rabbits, { query: cardFilter, section, species: speciesFilter }, cageSections.byCage);
  const sectionCards = section ? rabbits.filter(r => sectionOf(r, cageSections.byCage) === section) : [];
  const cardsToPrint = useMemo(() => rabbits.filter((rabbit) => selectedIds.has(rabbit.id)), [rabbits, selectedIds]);
  const hiddenSelectionCount = cardsToPrint.length - visibleCards.filter(r => selectedIds.has(r.id)).length;
  const sheets = useMemo(() => cageCardSheets(cardsToPrint), [cardsToPrint]);
  const activeSheet = Math.min(previewPage, Math.max(0, sheets.length - 1));
  const missingQr = cardsToPrint.filter((rabbit) => qrMap[rabbit.id]?.state === 'failed');
  const selectedKey = cardsToPrint.map((rabbit) => rabbit.id).join('\n');
  const printBlocked = printing || cardsLoading || Boolean(herdError) || cardsToPrint.length === 0;

  useEffect(() => {
    if (cardsLoading || herdError) return;
    for (const rabbit of sheets[activeSheet] ?? []) void ensureCageQr(rabbit.id);
  }, [activeSheet, cardsLoading, ensureCageQr, herdError, sheets]);

  // Open the system print UI only after React committed every QR to the document.
  useEffect(() => {
    if (!printBatch) return;
    if (printBatch.generation !== qrGeneration.current || printBatch.key !== selectedKey || printBlocked) {
      printBatchRef.current = null;
      setPrintBatch(null);
      return;
    }
    if (printBatch.ids.some((id) => !qrMap[id] || qrMap[id].state === 'loading')) return;
    printBatchRef.current = null;
    setPrintBatch(null);
    if (missingQr.length) {
      if (!missingQrDialog.current?.open) missingQrDialog.current?.showModal();
    } else {
      void openPrint();
    }
  }, [missingQr.length, openPrint, printBatch, printBlocked, qrMap, selectedKey]);

  function reviewPrint() {
    if (printBlocked || printBatchRef.current) return;
    const batch = { key: selectedKey, generation: qrGeneration.current, ids: cardsToPrint.map((rabbit) => rabbit.id) };
    printBatchRef.current = batch;
    setPrintBatch(batch);
    void (async () => {
      // Yield before each group so large selections do not monopolize the main thread.
      for (let offset = 0; offset < batch.ids.length; offset += 8) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        if (printBatchRef.current !== batch || batch.generation !== qrGeneration.current) return;
        await Promise.all(batch.ids.slice(offset, offset + 8).map((id) => ensureCageQr(id)));
      }
    })();
  }

  function selectCards(cards: Rabbit[]) {
    setSelectedIds(new Set(cards.map(r => r.id)));
    setPreviewPage(0);
  }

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
          ref={printButton}
          onClick={reviewPrint}
          disabled={printBlocked || Boolean(printBatch)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
        >
          <Printer className="w-4 h-4" /> {printBatch ? 'Preparing print…' : `Print ${cardsToPrint.length} Cage Card${cardsToPrint.length === 1 ? '' : 's'}`}
        </button>
      </div>

      {printBatch && <p role="status" className="no-print text-sm text-stone-700">Preparing QR codes for the selected cage cards.</p>}
      <dialog ref={missingQrDialog} aria-labelledby={missingTitleId}
        onClose={() => printButton.current?.focus()}
        className="no-print m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 shadow-xl backdrop:bg-black/50">
        <h2 id={missingTitleId} className="font-bold text-lg text-[#1C241E]">Print without some QR codes?</h2>
        <p className="mt-2 text-sm text-stone-700">The following cards will print without a scannable QR code. Cancel to retry or change your selection.</p>
        <ul className="mt-2 max-h-48 list-disc overflow-auto pl-5 text-sm text-stone-700">
          {missingQr.map((rabbit) => <li className="break-words" key={rabbit.id}>{rabbit.name}{rabbit.tattoo ? ` (${rabbit.tattoo})` : ''}</li>)}
        </ul>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus className="workspace-button min-h-11" onClick={() => missingQrDialog.current?.close()}>Cancel</button>
          <button type="button" className="workspace-button min-h-11" disabled={printBlocked || !missingQr.length}
            onClick={() => { missingQrDialog.current?.close(); if (!printBlocked && missingQr.length) void openPrint(); }}>
            Print anyway without missing QR codes
          </button>
        </div>
      </dialog>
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
                onChange={(e) => {
                  lookupRevision.current++;
                  setLookupCode(e.target.value);
                  setLookupError('');
                  setLookupChoices([]);
                }}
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

        {lookupChoices.length > 1 && (
          <section aria-label="Matching animals" className="rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p role="status" className="text-sm font-semibold">More than one animal has that tattoo. Choose the one you want to open.</p>
            <ul className="mt-2 space-y-2">
              {lookupChoices.map((choice) => <li key={choice.id}>
                <button type="button" className="workspace-button text-left"
                  onClick={() => { setLookupChoices([]); navigate(`/rabbits/${choice.id}`); }}>
                  {[choice.prefix, choice.name].filter(Boolean).join(' ') || 'Unnamed animal'} · {choice.species === 'cavy' ? 'Cavy' : 'Rabbit'} · {choice.cage || 'No cage'} · {choice.status.replaceAll('_', ' ')}
                </button>
              </li>)}
            </ul>
          </section>
        )}

        {cameraState === 'scanning' && (
          <div className="relative rounded-xl overflow-hidden bg-black max-w-sm">
            <video ref={videoRef} playsInline muted className="w-full h-56 object-cover" />
            <div className="absolute inset-0 border-2 border-[#D8F3DC]/60 m-8 rounded-xl pointer-events-none" />
          </div>
        )}
      </div>

      {/* Card Designer Controls */}
      <section aria-labelledby="cage-card-selection" className="no-print bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-3">
        <div>
          <h2 id="cage-card-selection" className="font-bold text-[#1C241E]">Select cage cards</h2>
          <p className="text-xs text-stone-600">Each bulk action replaces the selection. Changing filters doesn’t change what you’ve selected.</p>
        </div>
        {herdError && (
          <div className="space-y-1">
            <p role="alert" className="text-sm text-red-800">{herdError}</p>
            <button type="button" className="workspace-button" onClick={() => setCardsRevision(current => current + 1)}>Retry cage cards</button>
          </div>
        )}
        {cardsLoading && <p role="status" className="text-sm text-stone-600">Preparing cage cards…</p>}
        {cagesError && <p role="alert" className="text-xs text-stone-700">Couldn’t load barn sections. You can still select animals by herd filters or one at a time.</p>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="w-full sm:w-auto text-xs font-semibold text-stone-700">
            Filter herd
            <input type="search" value={cardFilter} onChange={e => setCardFilter(e.currentTarget.value)}
              placeholder="Name, tattoo, cage, or breed" className="block w-full rounded-xl border border-stone-300 p-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-stone-700">
            Cage section
            <select value={section} onChange={e => setSection(e.currentTarget.value)} disabled={!cages}
              className="block max-w-full rounded-xl border border-stone-300 bg-white p-2 text-sm">
              <option value={ALL_CAGE_SECTIONS}>All cage sections</option>
              {[...cageSections.labels].map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              <option value={UNASSIGNED_CAGE_SECTION}>Not in a configured cage</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-stone-700">
            Species
            <select value={speciesFilter} onChange={e => setSpeciesFilter(e.currentTarget.value)}
              className="block rounded-xl border border-stone-300 bg-white p-2 text-sm">
              <option value="">All species</option><option value="rabbit">Rabbits</option><option value="cavy">Cavies</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {section && (
            <button type="button" className="workspace-button" disabled={cardsLoading || sectionCards.length === 0}
              onClick={() => selectCards(sectionCards)}>Select entire section ({sectionCards.length})</button>
          )}
          <button type="button" className="workspace-button" disabled={cardsLoading || visibleCards.length === 0}
            onClick={() => selectCards(visibleCards)}>Select all visible ({visibleCards.length})</button>
          <button type="button" className="workspace-button" disabled={cardsLoading || rabbits.length === 0}
            onClick={() => selectCards(rabbits)}>Select entire herd ({rabbits.length})</button>
          <button type="button" className="workspace-button" disabled={cardsLoading || cardsToPrint.length === 0}
            onClick={() => selectCards([])}>Deselect all</button>
        </div>
        <p role="status" className="text-sm font-semibold text-[#1C241E]">
          {cardsToPrint.length} selected · {visibleCards.length} visible
          {hiddenSelectionCount > 0 && ` · ${hiddenSelectionCount} selected outside these filters`}
        </p>
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-stone-700">
          <label>
            Label style
            <select className="ml-2 rounded-xl border border-stone-300 bg-white p-2"
              value={cardStyle} onChange={(event) => setCardStyle(event.currentTarget.value as CageCardStyle)}>
              <option value="color">Color banner</option>
              <option value="ink-saver">Ink saver</option>
            </select>
          </label>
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

        {user && <fieldset className="space-y-2 rounded-xl border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold">Layout presets</legend>
          <p className="text-xs text-stone-600">Presets on this device save your label style and visible fields, not animals.</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold">
              Preset name
              <input className="block max-w-full rounded-xl border border-stone-300 p-2 text-sm"
                value={presetName} maxLength={50} onChange={(event) => setPresetName(event.currentTarget.value)} />
            </label>
            <button type="button" className="workspace-button" onClick={savePreset}>
              {presetName.trim() && presets.some(item => item.name.toLowerCase() === presetName.trim().toLowerCase()) ? 'Update preset' : 'Save preset'}
            </button>
            <label className="text-xs font-semibold">
              Saved presets
              <select className="block max-w-full rounded-xl border border-stone-300 bg-white p-2 text-sm"
                value={selectedPreset} onChange={(event) => setSelectedPreset(event.currentTarget.value)}>
                <option value="">Choose a preset</option>
                {presets.map(preset => <option key={preset.name}>{preset.name}</option>)}
              </select>
            </label>
            <button type="button" className="workspace-button" disabled={!selectedPreset} onClick={applyPreset}>Apply preset</button>
            <button type="button" className="workspace-button" disabled={!selectedPreset} onClick={removePreset}>Remove preset</button>
          </div>
          {presetError && <p role="alert" className="text-sm text-red-800">{presetError}</p>}
          <p role="status" className="text-xs">{presetStatus}</p>
        </fieldset>}

        <div className="flex flex-wrap gap-1.5">
          {visibleCards.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={selectedIds.has(r.id)}
              onClick={() => toggleId(r.id)}
              className={`min-w-0 max-w-full [overflow-wrap:anywhere] text-left px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                selectedIds.has(r.id)
                  ? 'bg-[#1B4332] text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {r.name} {r.cage ? `(${r.cage})` : ''}
            </button>
          ))}
        </div>
        {!cardsLoading && !herdError && visibleCards.length === 0 && <p className="text-sm text-stone-600">No animals match these filters.</p>}
      </section>

      <section aria-labelledby="cage-card-preview" className="no-print space-y-2">
        <h2 id="cage-card-preview" className="font-bold text-[#1C241E]">Print preview</h2>
        <label className="text-sm font-semibold">
          Paper size
          <select className="ml-2 rounded-xl border border-stone-300 bg-white p-2"
            value={paper} onChange={(event) => { setPaper(event.currentTarget.value as CageCardPaper); setPreviewPage(0); }}>
            <option value="letter">Letter</option>
            <option value="a4">A4</option>
          </select>
        </label>
        <p className="text-xs text-stone-600">
          {CAGE_CARD_PAPER[paper].name} · {CAGE_CARD_PAPER[paper].dimensions} · up to {CARDS_PER_SHEET} cards per sheet.
          Match this paper size in your printer’s dialog.
        </p>
        {sheets.length === 0 ? <p className="text-sm text-stone-600">Select animals to preview their cards.</p> : (
          <>

            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="workspace-button" disabled={activeSheet === 0}
                onClick={() => setPreviewPage(activeSheet - 1)}>Previous sheet</button>
              <p role="status" className="text-sm font-semibold">Sheet {activeSheet + 1} of {sheets.length}</p>
              <button type="button" className="workspace-button" disabled={activeSheet >= sheets.length - 1}
                onClick={() => setPreviewPage(activeSheet + 1)}>Next sheet</button>
            </div>
          </>
        )}
      </section>

      <div className="cage-card-paper" data-paper={paper} data-card-style={cardStyle}>
        {sheets.map((sheet, index) => (
          <div key={index} className={`cage-card-sheet ${index !== activeSheet ? 'cage-card-preview-hidden' : ''}`} data-print-sheet={index + 1}>
            <div className="cage-card-grid grid grid-cols-2 gap-2 sm:gap-4">
              {sheet.map((r) => (
                <div
                  key={r.id}
                  className="print-break-inside-avoid bg-white rounded-2xl border-2 border-[#1B4332] overflow-hidden shadow-xs"
                >
                  <div
                    className={`cage-card-banner px-2 sm:px-4 py-2.5 flex flex-wrap items-center justify-between ${
                      cardStyle === 'ink-saver' ? 'bg-white text-stone-900 border-b border-stone-300' : r.sex === 'buck' ? 'text-white bg-blue-900' : r.sex === 'doe' ? 'text-white bg-rose-900' : 'text-white bg-[#1B4332]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-widest opacity-80">
                        {settings?.name || 'RabbitTree'}
                      </div>
                      <div className="font-bold text-base break-words">
                        {r.prefix ? `${r.prefix} ` : ''}{r.name}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] uppercase opacity-80">Cage</div>
                      <div className="font-mono font-bold text-base">{r.cage || '—'}</div>
                    </div>
                  </div>

                  <div className="cage-card-content break-words p-2 sm:p-4 flex flex-wrap gap-2 sm:gap-3 items-start justify-between">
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
                        <div className="text-stone-600 break-words">
                          <strong>Sire:</strong> {r.sireName || '—'} • <strong>Dam:</strong> {r.damName || '—'}
                        </div>
                      )}
                      {showGenotype && r.genotype && (
                        <div className="font-mono text-[11px] bg-emerald-50 text-emerald-900 px-2 py-0.5 rounded inline-block">
                          {r.genotype}
                        </div>
                      )}
                    </div>

                    {(() => {
                      const qr = qrMap[r.id];
                      return qr?.state === 'ready' ? (
                        <div className="shrink-0 text-center">
                          <img src={qr.dataUrl} alt={`QR ${r.name}`} className="w-24 h-24 border border-stone-200 rounded-lg" />
                          <div className="text-[9px] text-stone-500 mt-0.5">Scan for Profile</div>
                        </div>
                      ) : (
                        <div className="w-24 shrink-0 rounded-lg border border-stone-200 p-2 text-center text-xs">
                          <p role={qr?.state === 'failed' ? 'status' : undefined}>
                            {qr?.state === 'failed' ? `QR unavailable for ${r.name}` : qr?.state === 'loading' ? 'Preparing QR…' : 'QR not prepared'}
                          </p>
                          {qr?.state === 'failed' && <button type="button" className="no-print mt-2 min-h-10 font-semibold underline"
                            onClick={() => void retryCageQr(r.id)}>Retry QR for {r.name}</button>}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
