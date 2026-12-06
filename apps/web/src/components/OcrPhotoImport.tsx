import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createWorker } from 'tesseract.js';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  GitFork,
  Loader2,
  Plus,
  RefreshCw,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  createEmptyDraft,
  gramsToLbsOz,
  lbsOzToGrams,
  type OcrLineInput,
  type OcrRabbitDraft,
  type Rabbit,
  type Sex,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';

interface ParseResponse {
  pedigree: OcrRabbitDraft;
  detectedMode: string;
  ancestorsFound: number;
  warnings: string[];
  engine: 'vision-ai' | 'local-ocr';
}

async function preprocessImage(
  file: Blob,
  enhanceContrast: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });

    // Cap max dimension to 2200px for crisp OCR without slowing mobile browsers
    const maxDim = 2200;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.round(img.width * scale);
    const height = Math.round(img.height * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, width, height);

    if (enhanceContrast) {
      const imgData = ctx.getImageData(0, 0, width, height);
      const d = imgData.data;
      const contrast = 1.45;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const boosted = Math.max(0, Math.min(255, (lum - 128) * contrast + 128));
        d[i] = d[i + 1] = d[i + 2] = boosted;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function OcrPhotoImport() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [existingRabbits, setExistingRabbits] = useState<Rabbit[]>([]);
  const [targetRabbitId, setTargetRabbitId] = useState(searchParams.get('rabbitId') || '');
  const [showGen4, setShowGen4] = useState(false);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [batchMode, setBatchMode] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');

  const [rawText, setRawText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [draft, setDraft] = useState<OcrRabbitDraft | null>(null);
  const [meta, setMeta] = useState<{ mode: string; engine: string; warnings: string[] } | null>(null);

  const [weightLbs, setWeightLbs] = useState('');
  const [weightOz, setWeightOz] = useState('');

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [importedBanner, setImportedBanner] = useState<{ id: string; name: string; ancestors: number } | null>(null);

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then(setExistingRabbits).catch(() => {});
  }, []);

  // Support Ctrl+V / Cmd+V screenshot paste anywhere on the OCR screen
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleImageFile(blob);
          }
          break;
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [enhanceContrast]);

  function applyDraft(pedigree: OcrRabbitDraft) {
    setDraft(pedigree);
    if (pedigree.weightGrams && pedigree.weightGrams > 0) {
      const { lbs, oz } = gramsToLbsOz(pedigree.weightGrams);
      setWeightLbs(String(lbs));
      setWeightOz(String(oz));
    } else {
      setWeightLbs('');
      setWeightOz('');
    }
  }

  async function handleImageFile(file: Blob) {
    setError('');
    setImportedBanner(null);
    setScanning(true);
    setProgress(5);
    setStatusText('Preparing image for OCR...');

    try {
      const origUrl = URL.createObjectURL(file);
      setPreviewUrl(origUrl);

      const processed = await preprocessImage(file, enhanceContrast);
      setStatusText('Running OCR engine...');
      setProgress(15);

      const worker = await createWorker('eng', 1, {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setProgress(Math.round(20 + m.progress * 65));
            setStatusText(`Reading pedigree text (${Math.round(m.progress * 100)}%)...`);
          }
        },
      });

      const recognized = await worker.recognize(processed.dataUrl);
      await worker.terminate();

      const text = recognized.data.text || '';
      setRawText(text);
      setProgress(90);
      setStatusText('Extracting rabbit fields & ancestor tree...');

      // Extract bounding boxes per line from Tesseract output blocks/paragraphs/lines
      const lines: OcrLineInput[] = [];
      const blocks = recognized.data.blocks || [];
      for (const block of blocks) {
        for (const para of block.paragraphs || []) {
          for (const line of para.lines || []) {
            if (line.text?.trim()) {
              lines.push({
                text: line.text.trim(),
                bbox: line.bbox,
              });
            }
          }
        }
      }

      const parsed = await apiFetch<ParseResponse>('/pedigrees/ocr-parse', {
        method: 'POST',
        body: JSON.stringify({
          rawText: text,
          lines,
          imageSize: { width: processed.width, height: processed.height },
          imageDataUrl: processed.dataUrl,
        }),
      });

      applyDraft(parsed.pedigree);
      setMeta({
        mode: parsed.detectedMode,
        engine: parsed.engine,
        warnings: parsed.warnings || [],
      });
      setProgress(100);
      setStatusText('Ready to review & import');
    } catch (err: any) {
      setError(err.message || 'OCR scan failed. Try a clearer photo or paste text manually.');
    } finally {
      setScanning(false);
    }
  }

  async function reparseRawText() {
    if (!rawText.trim()) return;
    setError('');
    try {
      const parsed = await apiFetch<ParseResponse>('/pedigrees/ocr-parse', {
        method: 'POST',
        body: JSON.stringify({ rawText }),
      });
      applyDraft(parsed.pedigree);
      setMeta({ mode: parsed.detectedMode, engine: parsed.engine, warnings: parsed.warnings || [] });
    } catch (err: any) {
      setError(err.message);
    }
  }

  function updateAncestor(
    path: Array<'sire' | 'dam'>,
    patch: Partial<OcrRabbitDraft> | null
  ) {
    if (!draft) return;
    const clone: OcrRabbitDraft = JSON.parse(JSON.stringify(draft));
    let cursor: any = clone;
    for (let i = 0; i < path.length - 1; i++) {
      const key = path[i];
      if (!cursor[key]) {
        cursor[key] = createEmptyDraft(key === 'sire' ? 'buck' : 'doe');
      }
      cursor = cursor[key];
    }
    const leaf = path[path.length - 1];
    if (patch === null) {
      cursor[leaf] = null;
    } else {
      cursor[leaf] = {
        ...(cursor[leaf] || createEmptyDraft(leaf === 'sire' ? 'buck' : 'doe')),
        ...patch,
      };
    }
    setDraft(clone);
  }

  async function handleAutoImport(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || (!targetRabbitId && !draft.name.trim())) {
      setError('Please enter the rabbit name before importing.');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const lbs = Number(weightLbs || 0);
      const oz = Number(weightOz || 0);
      const weightGrams = lbs > 0 || oz > 0 ? lbsOzToGrams(lbs, oz) : null;

      const payload: OcrRabbitDraft = {
        ...draft,
        weightGrams,
      };

      const created = await apiFetch<{ id: string; name: string; ancestorsImported: number }>('/pedigrees/import', {
        method: 'POST',
        body: JSON.stringify({
          pedigree: payload,
          targetRabbitId: targetRabbitId || undefined,
        }),
      });

      if (batchMode) {
        setImportedBanner({
          id: created.id,
          name: created.name,
          ancestors: created.ancestorsImported || 0,
        });
        setDraft(null);
        setPreviewUrl(null);
        setRawText('');
        setMeta(null);
      } else {
        navigate(`/rabbits/${created.id}`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to import pedigree');
    } finally {
      setImporting(false);
    }
  }

  function renderAncestorSlot(
    label: string,
    path: Array<'sire' | 'dam'>,
    node: OcrRabbitDraft | null,
    sex: Sex
  ) {
    const borderColor = sex === 'buck' ? 'border-l-blue-500' : 'border-l-rose-500';
    if (!node) {
      return (
        <div
          key={path.join('-')}
          className={`rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-2.5 flex items-center justify-between border-l-4 ${borderColor}`}
        >
          <span className="text-xs text-stone-500">{label} (Empty)</span>
          <button
            type="button"
            onClick={() => updateAncestor(path, { name: '', breed: draft?.breed || '' })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-700 hover:border-[#1B4332] cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Add
          </button>
        </div>
      );
    }

    return (
      <div
        key={path.join('-')}
        className={`rounded-xl border border-[#E5E2D8] bg-white p-3 space-y-2 border-l-4 ${borderColor}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wide text-stone-500">{label}</span>
          <button
            type="button"
            onClick={() => updateAncestor(path, null)}
            className="text-stone-400 hover:text-red-500 cursor-pointer"
            title="Clear ancestor"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            placeholder="Name"
            value={node.name}
            onChange={(e) => updateAncestor(path, { name: e.target.value })}
            className="col-span-2 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold"
          />
          <input
            placeholder="Tattoo / Ear #"
            value={node.tattoo}
            onChange={(e) => updateAncestor(path, { tattoo: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-mono"
          />
          <input
            placeholder="Variety / Color"
            value={node.variety}
            onChange={(e) => updateAncestor(path, { variety: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
          />
          <input
            placeholder="Reg # or GC #"
            value={node.gcNumber || node.registrationNumber}
            onChange={(e) => updateAncestor(path, { registrationNumber: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs"
          />
          <input
            placeholder="Genotype"
            value={node.genotype}
            onChange={(e) => updateAncestor(path, { genotype: e.target.value })}
            className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-mono"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {importedBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <span>
              Imported <strong>{importedBanner.name}</strong> + {importedBanner.ancestors} pedigree ancestor
              {importedBanner.ancestors === 1 ? '' : 's'}! Ready for your next photo.
            </span>
          </div>
          <button
            onClick={() => navigate(`/rabbits/${importedBanner.id}`)}
            className="px-3 py-1 rounded-lg bg-[#1B4332] text-white text-xs font-semibold cursor-pointer"
          >
            View Profile →
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Photo Dropzone & Camera Capture */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file && file.type.startsWith('image/')) handleImageFile(file);
        }}
        className="bg-white rounded-2xl border-2 border-dashed border-[#B7E4C7] hover:border-[#1B4332] transition p-6 text-center space-y-4"
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#EDF6F0] text-[#1B4332]">
          <ScanLine className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-bold text-base text-[#1C241E]">
            Snap or Drop a Pedigree / Cage Card Photo
          </h2>
          <p className="text-xs text-stone-500 mt-1 max-w-lg mx-auto">
            Works with printed ARBA pedigrees, Evans/Everbreed sheets, and barn cage cards. You can also press{' '}
            <kbd className="px-1.5 py-0.5 bg-stone-100 rounded border border-stone-300 font-mono text-[10px]">
              Ctrl+V
            </kbd>{' '}
            to paste a screenshot directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={scanning}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-4 h-4" /> Take Photo
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-[#1C241E] text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" /> Choose Image
          </button>
          <button
            type="button"
            onClick={() => {
              setShowRawText(true);
              if (!draft) setDraft(createEmptyDraft('unknown'));
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Paste Pedigree Text
          </button>
        </div>

        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleImageFile(e.target.files[0])}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleImageFile(e.target.files[0])}
        />

        <div className="flex flex-wrap items-center justify-center gap-5 pt-1 text-xs text-stone-600">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={enhanceContrast}
              onChange={(e) => setEnhanceContrast(e.target.checked)}
              className="accent-[#1B4332]"
            />
            Enhance contrast (best for faded paper scans)
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={batchMode}
              onChange={(e) => setBatchMode(e.target.checked)}
              className="accent-[#1B4332]"
            />
            Batch mode (stay here to scan multiple photos)
          </label>
        </div>

        {/* Live OCR Progress Bar */}
        {scanning && (
          <div className="max-w-md mx-auto pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1B4332]">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> {statusText}
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full bg-[#1B4332] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Review & Auto-Import Workspace */}
      {(draft || showRawText) && (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left column: Source Photo + Raw OCR Text */}
          <div className="lg:col-span-4 space-y-4">
            {previewUrl && (
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3 space-y-2">
                <div className="text-xs font-bold text-stone-600 uppercase">Scanned Photo</div>
                <img
                  src={previewUrl}
                  alt="Scanned pedigree"
                  className="w-full rounded-xl border border-stone-200 max-h-80 object-contain bg-stone-50"
                />
              </div>
            )}

            <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-stone-600">Extracted OCR Text</span>
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="text-xs font-semibold text-[#1B4332] hover:underline cursor-pointer"
                >
                  {showRawText ? 'Hide' : 'Show / Edit'}
                </button>
              </div>
              {showRawText && (
                <>
                  <textarea
                    rows={8}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Paste or edit OCR text (supports Name:, Ear #:, Breed:, Variety:, Sire:, Dam:, SS:, SD:, DS:, DD:)..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={reparseRawText}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Re-Parse Text
                  </button>
                </>
              )}
              {meta && (
                <div className="text-[11px] text-stone-500 pt-1 space-y-1">
                  <div>
                    Engine: <strong className="text-stone-700">{meta.engine}</strong> • Layout:{' '}
                    <strong className="text-stone-700">{meta.mode.replace('_', ' ')}</strong>
                  </div>
                  {meta.warnings.map((w, i) => (
                    <div key={i} className="text-amber-700">
                      • {w}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Editable Subject & Ancestor Tree */}
          {draft && (
            <form onSubmit={handleAutoImport} className="lg:col-span-8 space-y-5">
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                    <Sparkles className="w-4 h-4 text-[#1B4332]" /> Import Target & Subject Details
                  </div>
                  <button
                    type="submit"
                    disabled={importing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    {importing ? 'Importing...' : targetRabbitId ? 'Attach Pedigree to Rabbit' : 'Auto-Import Rabbit & Pedigree'}
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-[#EDF6F0] border border-[#B7E4C7] flex flex-wrap items-center gap-3">
                  <label className="text-xs font-bold text-[#1B4332]">Import into:</label>
                  <select
                    value={targetRabbitId}
                    onChange={(e) => setTargetRabbitId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium"
                  >
                    <option value="">Create brand-new rabbit + full pedigree tree</option>
                    {existingRabbits.map((r) => (
                      <option key={r.id} value={r.id}>
                        Attach scanned pedigree to existing: {r.prefix ? `${r.prefix} ` : ''}{r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Prefix</label>
                    <input
                      value={draft.prefix}
                      onChange={(e) => setDraft({ ...draft, prefix: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Rabbit Name *</label>
                    <input
                      required
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Ear Tattoo / ID</label>
                    <input
                      value={draft.tattoo}
                      onChange={(e) => setDraft({ ...draft, tattoo: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Sex</label>
                    <select
                      value={draft.sex}
                      onChange={(e) => setDraft({ ...draft, sex: e.target.value as Sex })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white"
                    >
                      <option value="unknown">Unknown</option>
                      <option value="buck">Buck (Male)</option>
                      <option value="doe">Doe (Female)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Breed</label>
                    <input
                      list="ocr-arba-breeds"
                      value={draft.breed}
                      onChange={(e) => setDraft({ ...draft, breed: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                    <datalist id="ocr-arba-breeds">
                      {ARBA_BREEDS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Variety / Color</label>
                    <input
                      value={draft.variety}
                      onChange={(e) => setDraft({ ...draft, variety: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">DOB</label>
                    <input
                      type="date"
                      value={draft.dob || ''}
                      onChange={(e) => setDraft({ ...draft, dob: e.target.value || null })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Weight (lbs)</label>
                    <input
                      type="number"
                      min="0"
                      value={weightLbs}
                      onChange={(e) => setWeightLbs(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Weight (oz)</label>
                    <input
                      type="number"
                      min="0"
                      max="15.9"
                      step="0.1"
                      value={weightOz}
                      onChange={(e) => setWeightOz(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Cage #</label>
                    <input
                      value={draft.cage}
                      onChange={(e) => setDraft({ ...draft, cage: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Genotype</label>
                    <input
                      value={draft.genotype}
                      onChange={(e) => setDraft({ ...draft, genotype: e.target.value })}
                      placeholder="aa BB CC Dd ee"
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">ARBA Reg #</label>
                    <input
                      value={draft.registrationNumber}
                      onChange={(e) => setDraft({ ...draft, registrationNumber: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">GC #</label>
                    <input
                      value={draft.gcNumber}
                      onChange={(e) => setDraft({ ...draft, gcNumber: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Ancestors Editor (Parents & Grandparents) */}
              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
                <div className="flex items-center gap-2 font-bold text-base text-[#1C241E]">
                  <GitFork className="w-4 h-4 text-[#1B4332]" /> Detected Pedigree Ancestors (Parents & Grandparents)
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {renderAncestorSlot('Sire (Father)', ['sire'], draft.sire, 'buck')}
                  {renderAncestorSlot('Dam (Mother)', ['dam'], draft.dam, 'doe')}
                </div>

                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  {renderAncestorSlot("Sire's Sire (Paternal Grandsire)", ['sire', 'sire'], draft.sire?.sire ?? null, 'buck')}
                  {renderAncestorSlot("Sire's Dam (Paternal Granddam)", ['sire', 'dam'], draft.sire?.dam ?? null, 'doe')}
                  {renderAncestorSlot("Dam's Sire (Maternal Grandsire)", ['dam', 'sire'], draft.dam?.sire ?? null, 'buck')}
                  {renderAncestorSlot("Dam's Dam (Maternal Granddam)", ['dam', 'dam'], draft.dam?.dam ?? null, 'doe')}
                </div>

                <div className="pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => setShowGen4((v) => !v)}
                    className="text-xs font-bold text-[#1B4332] hover:underline cursor-pointer"
                  >
                    {showGen4 ? 'Hide' : 'Show / Edit'} 4th Generation — Great-Grandparents (8 slots)
                  </button>
                  {showGen4 && (
                    <div className="grid sm:grid-cols-2 gap-3 mt-3">
                      {renderAncestorSlot('SSS (Sire → Sire → Sire)', ['sire', 'sire', 'sire'], draft.sire?.sire?.sire ?? null, 'buck')}
                      {renderAncestorSlot('SSD (Sire → Sire → Dam)', ['sire', 'sire', 'dam'], draft.sire?.sire?.dam ?? null, 'doe')}
                      {renderAncestorSlot('SDS (Sire → Dam → Sire)', ['sire', 'dam', 'sire'], draft.sire?.dam?.sire ?? null, 'buck')}
                      {renderAncestorSlot('SDD (Sire → Dam → Dam)', ['sire', 'dam', 'dam'], draft.sire?.dam?.dam ?? null, 'doe')}
                      {renderAncestorSlot('DSS (Dam → Sire → Sire)', ['dam', 'sire', 'sire'], draft.dam?.sire?.sire ?? null, 'buck')}
                      {renderAncestorSlot('DSD (Dam → Sire → Dam)', ['dam', 'sire', 'dam'], draft.dam?.sire?.dam ?? null, 'doe')}
                      {renderAncestorSlot('DDS (Dam → Dam → Sire)', ['dam', 'dam', 'sire'], draft.dam?.dam?.sire ?? null, 'buck')}
                      {renderAncestorSlot('DDD (Dam → Dam → Dam)', ['dam', 'dam', 'dam'], draft.dam?.dam?.dam ?? null, 'doe')}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={importing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {importing ? 'Importing...' : 'Auto-Import Rabbit & Pedigree'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
