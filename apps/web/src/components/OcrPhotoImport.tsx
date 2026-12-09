import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createWorker, PSM, type RecognizeResult, type Worker } from 'tesseract.js';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  GitFork,
  List,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ARBA_BREEDS,
  countDraftAncestors,
  createEmptyDraft,
  detectBoxedPedigree,
  gramsToLbsOz,
  lbsOzToGrams,
  readPedigreeCellWeight,
  type OcrLineInput,
  type OcrPedigreeBox,
  type OcrPedigreeCell,
  type OcrRabbitDraft,
  type PedigreeNode,
  type Rabbit,
  type Sex,
} from '@rabbittree/shared';
import { apiFetch } from '../lib/api';
import { useTattooConfirmation } from './TattooConfirmation';
import { useAuth } from '../context/AuthContext';
import { PedigreeTree } from './PedigreeTree';
import { discardPedigreeDraft, loadPedigreeDraft, pedigreeDraftForStorage, savePedigreeDraft, type LocalPedigreeDraft } from '../lib/pedigreeDraftStore';
import { collectPedigreeReview, pendingPedigreeReview, reviewFieldLabels, reviewKey, type PedigreeReviewItem, type PedigreeReviewEvidence, type ReviewField } from '../lib/pedigreeReview';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PrepMode = 'contrast' | 'bw' | 'original';
type ImageCrop = { top: number; right: number; bottom: number; left: number };
const FULL_IMAGE: ImageCrop = { top: 0, right: 0, bottom: 0, left: 0 };
const CROP_EDGES = [
  ['top', 'bottom', 'Top'], ['right', 'left', 'Right'],
  ['bottom', 'top', 'Bottom'], ['left', 'right', 'Left'],
] as const;

function turnImageCrop(crop: ImageCrop, degrees: number): ImageCrop {
  return degrees > 0 ? { top: crop.left, right: crop.top, bottom: crop.right, left: crop.bottom }
    : { top: crop.right, right: crop.bottom, bottom: crop.left, left: crop.top };
}


function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(signal.reason);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel));
  });
}

async function withPdf<T>(file: Blob, signal: AbortSignal, read: (pdf: pdfjsLib.PDFDocumentProxy) => Promise<T>): Promise<T> {
  const buf = await abortable(file.arrayBuffer(), signal);
  signal.throwIfAborted();
  const loading = pdfjsLib.getDocument({ data: buf });
  let closing: Promise<void> | undefined;
  const close = () => { closing ??= loading.destroy().catch(() => {}); };
  signal.addEventListener('abort', close, { once: true });
  try {
    const pdf = await abortable(loading.promise, signal);
    signal.throwIfAborted();
    return await abortable(read(pdf), signal);
  } finally {
    signal.removeEventListener('abort', close);
    close();
    await closing;
  }
}

async function renderPdfPage(page: pdfjsLib.PDFPageProxy, scale: number, signal: AbortSignal) {
  const viewport = page.getViewport({ scale });
  const canvas = makeCanvas(viewport.width, viewport.height);
  const canvasContext = canvas.getContext('2d')!;
  const render = page.render({ canvasContext, viewport, canvas, background: '#fff' });
  const cancel = () => render.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await abortable(render.promise, signal);
    return { canvas, viewport };
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

interface ParseResponse {
  pedigree: OcrRabbitDraft;
  detectedMode: string;
  ancestorsFound: number;
  warnings: string[];
  engine: 'vision-ai' | 'local-ocr';
}

const POSITION_LABELS: Record<string, string> = {
  root: 'Subject Rabbit',
  S: 'Sire (Father)',
  D: 'Dam (Mother)',
  SS: "Sire's Sire (Paternal Grandsire)",
  SD: "Sire's Dam (Paternal Granddam)",
  DS: "Dam's Sire (Maternal Grandsire)",
  DD: "Dam's Dam (Maternal Granddam)",
  SSS: 'SSS (Sire → Sire → Sire)',
  SSD: 'SSD (Sire → Sire → Dam)',
  SDS: 'SDS (Sire → Dam → Sire)',
  SDD: 'SDD (Sire → Dam → Dam)',
  DSS: 'DSS (Dam → Sire → Sire)',
  DSD: 'DSD (Dam → Sire → Dam)',
  DDS: 'DDS (Dam → Dam → Sire)',
  DDD: 'DDD (Dam → Dam → Dam)',
};

function positionToPath(pos: string): Array<'sire' | 'dam'> {
  if (!pos || pos === 'root') return [];
  return pos
    .split('')
    .map((ch) => (ch === 'S' ? 'sire' : 'dam'));
}

function getNodeByPosition(root: OcrRabbitDraft | null, pos: string): OcrRabbitDraft | null {
  if (!root) return null;
  if (!pos || pos === 'root') return root;
  let cursor: OcrRabbitDraft | null = root;
  for (const step of positionToPath(pos)) {
    if (!cursor) return null;
    cursor = cursor[step];
  }
  return cursor;
}

function draftToPedigreeNode(
  draft: OcrRabbitDraft | null,
  generation = 1,
  position = 'root'
): PedigreeNode | null {
  if (!draft) return null;
  const basePos = position === 'root' ? '' : position;
  return {
    id: position,
    generation,
    position,
    prefix: draft.prefix,
    name: draft.name,
    breederName: draft.breederName,
    tattoo: draft.tattoo,
    registrationNumber: draft.registrationNumber,
    gcNumber: draft.gcNumber,
    sex: draft.sex,
    breed: draft.breed,
    variety: draft.variety,
    genotype: draft.genotype,
    dob: draft.dob,
    weightGrams: draft.weightGrams,
    sire: generation < 4 ? draftToPedigreeNode(draft.sire, generation + 1, `${basePos}S`) : null,
    dam: generation < 4 ? draftToPedigreeNode(draft.dam, generation + 1, `${basePos}D`) : null,
  };
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function drawCrop(source: HTMLCanvasElement, box: Omit<OcrPedigreeBox, 'position'>, scale: number): HTMLCanvasElement {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const crop = makeCanvas(width * scale, height * scale);
  const ctx = crop.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, box.x0, box.y0, width, height, 0, 0, crop.width, crop.height);
  return crop;
}

function enhanceContrast(canvas: HTMLCanvasElement, mode: PrepMode, strength: number) {
  if (mode === 'original') return;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = img.data;
  let threshold = 0;
  if (mode === 'bw') {
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    }
    threshold = Math.max(95, Math.min(185, (sum / (pixels.length / 4)) * 0.88));
  }

  for (let i = 0; i < pixels.length; i += 4) {
    const lum = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    const value = mode === 'bw' ? (lum > threshold ? 255 : 0) : (lum - 128) * strength + 128;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  ctx.putImageData(img, 0, 0);
}

function findPedigreeBoxes(canvas: HTMLCanvasElement): OcrPedigreeBox[] {
  const scale = Math.min(1, 1200 / Math.max(canvas.width, canvas.height));
  const sample = scale < 1
    ? drawCrop(canvas, { x0: 0, y0: 0, x1: canvas.width, y1: canvas.height }, scale)
    : canvas;
  const pixels = sample.getContext('2d')!.getImageData(0, 0, sample.width, sample.height);
  const scaleX = canvas.width / sample.width;
  const scaleY = canvas.height / sample.height;

  return detectBoxedPedigree(pixels).map((box) => ({
    position: box.position,
    x0: box.x0 * scaleX,
    x1: box.x1 * scaleX,
    y0: box.y0 * scaleY,
    y1: box.y1 * scaleY,
  }));
}

async function loadPedigreeImage(file: Blob, rotationDeg: number): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not open this image. Try a JPG, PNG, or WebP.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, 2600 / Math.max(img.width, img.height));
    const width = img.width * scale;
    const height = img.height * scale;
    const rotation = ((rotationDeg % 360) + 360) % 360;
    const swap = rotation === 90 || rotation === 270;
    const canvas = makeCanvas(swap ? height : width, swap ? width : height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img, -width / 2, -height / 2, width, height);

    // Restore the identity transform before drawing or reading OCR crops.
    ctx.resetTransform();
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatBoxText(header: string, cells: OcrPedigreeCell[]): string {
  return [header, ...cells.filter(({ text }) => text.trim()).map(({ position, text }) => (
    `${position === 'root' ? 'Name' : position}: ${text.trim()}`
  ))].filter(Boolean).join('\n\n');
}

function uncertainOcrWords(result: RecognizeResult): string[] {
  const words = result.data.blocks?.flatMap((block) => (block.paragraphs || []).flatMap((paragraph) =>
    (paragraph.lines || []).flatMap((line) => line.words || []))) || [];
  return [...new Set(words.filter((word) => Number.isFinite(word.confidence) && word.confidence >= 0 && word.confidence < 65)
    .map((word) => word.text.trim()).filter(Boolean))];
}

type OcrReviewCell = OcrPedigreeCell & { uncertainWords?: string[] };

async function readPedigreeBoxes(
  worker: Worker,
  page: HTMLCanvasElement,
  boxes: OcrPedigreeBox[],
  mode: PrepMode,
  onBox: (read: number, total: number) => void,
  signal: AbortSignal
): Promise<{ rawText: string; cells: OcrReviewCell[] }> {
  const headerHeight = Math.min(...boxes.map((box) => box.y0)) - page.height * 0.012;
  const total = boxes.length + Number(headerHeight > page.height * 0.05);
  const cells: OcrReviewCell[] = [];
  await abortable(worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK }), signal);
  for (const box of boxes) {
    // Keep the thin gray borders and branch connectors out of the text image.
    const insetX = Math.max(1, (box.x1 - box.x0) * 0.013);
    const insetY = Math.min((box.y1 - box.y0) * 0.08, page.height * 0.007);
    const crop = drawCrop(page, {
      x0: box.x0 + insetX,
      y0: box.y0 + insetY,
      x1: box.x1 - insetX,
      y1: box.y1 - insetY,
    }, Math.min(4, Math.max(1, 1000 / (box.x1 - box.x0))));
    // Preserve anti-aliased small print. Whole-page contrast settings can erase thin strokes.
    if (mode === 'bw') enhanceContrast(crop, mode, 1);
    onBox(cells.length, total);
    const result = await abortable(worker.recognize(crop, {}, { blocks: true }), signal);
    let text = result.data.text.trim();
    const weight = readPedigreeCellWeight(text);
    if (mode === 'contrast' && weight?.hasNumber && weight.grams === null) {
      // Try a second rendering only for an incomplete numeric weight. Keep the other fields from the first pass.
      enhanceContrast(crop, mode, 1.12);
      const retry = await abortable(worker.recognize(crop), signal);
      const clearerWeight = readPedigreeCellWeight(retry.data.text);
      if (clearerWeight?.grams != null) text = text.replace(weight.line, clearerWeight.line);
    }
    cells.push({ position: box.position, text, uncertainWords: uncertainOcrWords(result) });
  }

  let header = '';
  if (total > boxes.length) {
    onBox(cells.length, total);
    await abortable(worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }), signal);
    const crop = drawCrop(page, { x0: 0, y0: 0, x1: page.width, y1: headerHeight }, Math.max(1, 2000 / page.width));
    header = (await abortable(worker.recognize(crop), signal)).data.text.trim();
  }
  return { rawText: formatBoxText(header, cells), cells };
}

/**
 * Extract line segments from Tesseract output, splitting wide horizontal lines when words have
 * large column gaps so multi-column ARBA pedigrees don't glue Sire & Grandsire text together.
 */
function extractSplitOcrLines(recognized: RecognizeResult, imageWidth: number): OcrLineInput[] {
  const results: OcrLineInput[] = [];
  const gapThreshold = Math.max(36, imageWidth * 0.042);
  const blocks = recognized?.data?.blocks || [];

  for (const block of blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const words = (line.words || []).filter((w) => w.text?.trim() && w.bbox);
        if (words.length >= 2) {
          let segWords = [words[0]];
          for (let i = 1; i < words.length; i++) {
            const prev = words[i - 1];
            const curr = words[i];
            const gap = curr.bbox.x0 - prev.bbox.x1;
            if (gap > gapThreshold) {
              results.push({
                text: segWords.map((w) => w.text.trim()).join(' '),
                bbox: {
                  x0: Math.min(...segWords.map((w) => w.bbox.x0)),
                  y0: Math.min(...segWords.map((w) => w.bbox.y0)),
                  x1: Math.max(...segWords.map((w) => w.bbox.x1)),
                  y1: Math.max(...segWords.map((w) => w.bbox.y1)),
                },
              });
              segWords = [curr];
            } else {
              segWords.push(curr);
            }
          }
          if (segWords.length > 0) {
            results.push({
              text: segWords.map((w) => w.text.trim()).join(' '),
              bbox: {
                x0: Math.min(...segWords.map((w) => w.bbox.x0)),
                y0: Math.min(...segWords.map((w) => w.bbox.y0)),
                x1: Math.max(...segWords.map((w) => w.bbox.x1)),
                y1: Math.max(...segWords.map((w) => w.bbox.y1)),
              },
            });
          }
        } else if (line.text?.trim()) {
          results.push({ text: line.text.trim(), bbox: line.bbox });
        }
      }
    }
  }
  return results;
}

/** Render and extract the selected PDF page; scanned pages use the OCR fallback. */
async function extractPdfPedigree(pdf: pdfjsLib.PDFDocumentProxy, pageNumber: number, signal: AbortSignal) {
  const page = await pdf.getPage(pageNumber);
  signal.throwIfAborted();
  const baseViewport = page.getViewport({ scale: 1 });
  const renderScale = Math.min(2.5, 2400 / Math.max(baseViewport.width, baseViewport.height));
  const { canvas, viewport } = await renderPdfPage(page, renderScale, signal);

  // Extract native PDF text items with bounding boxes mapped into viewport coordinates
  const textContent = await page.getTextContent();
  const rawItems: Array<{ text: string; x0: number; y0: number; x1: number; y1: number }> = [];
  for (const item of textContent.items as any[]) {
    const str = String(item.str || '').trim();
    if (!str || !Array.isArray(item.transform)) continue;
    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontH = Math.hypot(tx[2], tx[3]) || 12;
    const x0 = tx[4];
    const y1 = tx[5];
    const y0 = y1 - fontH;
    const x1 = x0 + Math.max(10, (item.width || str.length * 6) * renderScale);
    rawItems.push({ text: str, x0, y0, x1, y1 });
  }

  // Group items on the same horizontal row & nearby X into clean lines (split across column gaps!)
  rawItems.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const gapThreshold = Math.max(32, canvas.width * 0.035);
  const nativeLines: OcrLineInput[] = [];
  for (const item of rawItems) {
    const last = nativeLines[nativeLines.length - 1];
    if (
      last?.bbox &&
      Math.abs(item.y0 - last.bbox.y0) < 10 &&
      item.x0 - last.bbox.x1 < gapThreshold &&
      item.x0 >= last.bbox.x0 - 8
    ) {
      last.text = `${last.text} ${item.text}`.trim();
      last.bbox.x1 = Math.max(last.bbox.x1, item.x1);
      last.bbox.y1 = Math.max(last.bbox.y1, item.y1);
    } else {
      nativeLines.push({
        text: item.text,
        bbox: { x0: item.x0, y0: item.y0, x1: item.x1, y1: item.y1 },
      });
    }
  }

  const previewBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to render PDF page'))), 'image/png');
  });

  const boxes = findPedigreeBoxes(canvas);
  const cells = boxes.map((box) => ({
    position: box.position,
    text: nativeLines.filter(({ bbox }) => {
      if (!bbox) return false;
      const y = (bbox.y0 + bbox.y1) / 2;
      return bbox.x0 >= box.x0 && bbox.x0 < box.x1 && y >= box.y0 && y < box.y1;
    }).map(({ text }) => text).join('\n'),
  }));
  const header = cells.length
    ? nativeLines.filter((line) => line.bbox!.y1 < Math.min(...boxes.map((box) => box.y0))).map(({ text }) => text).join('\n')
    : '';
  const hasBoxText = cells.filter(({ text }) => text).length >= 3;

  return {
    previewBlob,
    previewUrl: canvas.toDataURL('image/jpeg', 0.9),
    width: canvas.width,
    height: canvas.height,
    nativeText: hasBoxText ? formatBoxText(header, cells) : nativeLines.map((line) => line.text).join('\n'),
    nativeLines,
    cells: hasBoxText ? cells : [],
  };
}

export function OcrPhotoImport() {
  const { user } = useAuth();
  // A shared device can switch accounts without carrying a previous draft or an in-flight scan over.
  return user ? <OcrImportWorkspace key={user.id} workspace={user.id} /> : null;
}

function OcrImportWorkspace({ workspace }: { workspace: string }) {
  const { saveWithTattooConfirmation, tattooConfirmationDialog } = useTattooConfirmation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { settings } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [existingRabbits, setExistingRabbits] = useState<Rabbit[]>([]);
  const [targetRabbitId, setTargetRabbitId] = useState(searchParams.get('rabbitId') || '');

  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [prepMode, setPrepMode] = useState<PrepMode>('contrast');
  const [rotation, setRotation] = useState(0);
  const [imageCrop, setImageCrop] = useState<ImageCrop>(FULL_IMAGE);
  const [preparedSource, setPreparedSource] = useState<{ blob: Blob; rotation: number; url?: string } | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [pdfSource, setPdfSource] = useState<{ file: Blob; pages: number } | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfThumb, setPdfThumb] = useState<{ page: number; url: string } | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const activeScan = useRef<AbortController | null>(null);
  const recoveredPreview = useRef<AbortController | null>(null);
  const storageGeneration = useRef(0);
  const [draftStorageReady, setDraftStorageReady] = useState(false);
  const [draftSaveStatus, setDraftSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [fileNotSaved, setFileNotSaved] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');

  const [rawText, setRawText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [draft, setDraft] = useState<OcrRabbitDraft | null>(null);
  const [meta, setMeta] = useState<LocalPedigreeDraft['meta']>(null);

  // Interactive visual preview & selected rabbit editor state
  const [editorView, setEditorView] = useState<'tree' | 'list'>('tree');
  const [selectedPosition, setSelectedPosition] = useState<string>('root');
  const [previewGens, setPreviewGens] = useState<number>(4);

  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [importedBanner, setImportedBanner] = useState<{ id: string; name: string; ancestors: number } | null>(null);

  useEffect(() => {
    apiFetch<Rabbit[]>('/rabbits').then(setExistingRabbits).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    void loadPedigreeDraft(workspace).then((saved) => {
      if (!alive || !saved) return;
      setDraft(saved.draft);
      setRawText(saved.rawText);
      setShowRawText(saved.showRawText || Boolean(saved.rawText && !saved.draft));
      setMeta(saved.meta);
      setSourceName(saved.sourceName);
      setSourceBlob(saved.sourceBlob);
      if (saved.pdf) {
        setPdfSource({ file: saved.pdf.file, pages: saved.pdf.pages });
        setPdfPage(saved.pdf.page);
      }
      setTargetRabbitId(saved.targetRabbitId);
      setPrepMode(saved.prepMode);
      setRotation(saved.rotation);
      setSelectedPosition(saved.selectedPosition);
      setEditorView(saved.editorView);
      setPreviewGens(saved.previewGens);
      setFileNotSaved(saved.sourceOmitted);
      setRestoredDraft(true);
      if (saved.sourceBlob && saved.draft) {
        const controller = new AbortController();
        recoveredPreview.current = controller;
        void abortable(loadPedigreeImage(saved.sourceBlob, saved.rotation), controller.signal).then((canvas) => {
          if (alive && !controller.signal.aborted) setPreviewUrl(canvas.toDataURL('image/jpeg', 0.9));
        }).catch(() => {});
      }
    }).catch(() => {
      if (alive) setDraftSaveStatus('failed');
    }).finally(() => {
      if (alive) setDraftStorageReady(true);
    });
    return () => {
      alive = false;
      recoveredPreview.current?.abort();
    };
  }, [workspace]);

  useEffect(() => {
    if (!sourceBlob || pdfSource) return;
    const controller = new AbortController();
    void abortable(loadPedigreeImage(sourceBlob, rotation), controller.signal).then((canvas) => {
      if (!controller.signal.aborted) setPreparedSource({ blob: sourceBlob, rotation, url: canvas.toDataURL('image/jpeg', 0.86) });
    }).catch(() => {
      if (!controller.signal.aborted) setPreparedSource({ blob: sourceBlob, rotation });
    });
    return () => controller.abort();
  }, [sourceBlob, pdfSource, rotation]);

  const hasLocalDraft = Boolean(draft || rawText || sourceBlob || pdfSource);
  useEffect(() => {
    if (!draftStorageReady || !hasLocalDraft || importing || discarding) return;
    const generation = ++storageGeneration.current;
    const saving = pedigreeDraftForStorage({
      version: 1, draft, rawText, showRawText, meta, sourceName, sourceBlob,
      pdf: pdfSource ? { ...pdfSource, page: pdfPage } : null,
      sourceOmitted: fileNotSaved,
      targetRabbitId, prepMode, rotation, selectedPosition, editorView, previewGens, updatedAt: Date.now(),
    });
    if (!saving.draft && !saving.rawText && !saving.sourceBlob && !saving.pdf) {
      setDraftSaveStatus('failed');
      return;
    }
    setDraftSaveStatus('saving');
    void savePedigreeDraft(workspace, saving).then(() => {
      if (storageGeneration.current === generation) {
        setDraftSaveStatus('saved');
        if (saving.sourceOmitted) setFileNotSaved(true);
      }
    }).catch(() => {
      if (storageGeneration.current === generation) setDraftSaveStatus('failed');
    });
    return () => { if (storageGeneration.current === generation) storageGeneration.current++; };
  }, [workspace, draftStorageReady, hasLocalDraft, importing, discarding, draft, rawText, showRawText, meta, sourceName, sourceBlob, pdfSource, pdfPage,
    fileNotSaved, targetRabbitId, prepMode, rotation, selectedPosition, editorView, previewGens]);


  // Support Ctrl+V / Cmd+V screenshot paste anywhere on the OCR screen
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (!draftStorageReady || scanning || importing || discarding) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleAnyFile(blob, 'pasted-screenshot.png');
          }
          break;
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [prepMode, scanning, importing, draftStorageReady, discarding]);

  useEffect(() => () => activeScan.current?.abort(), []);
  useEffect(() => {
    if (!pdfSource?.pages) return;
    const controller = new AbortController();
    const { signal } = controller;
    setPdfThumb(null);
    setThumbFailed(false);
    void withPdf(pdfSource.file, signal, async (pdf) => {
      const page = await pdf.getPage(pdfPage);
      signal.throwIfAborted();
      const size = page.getViewport({ scale: 1 });
      const { canvas } = await renderPdfPage(page, Math.min(1, 480 / Math.max(size.width, size.height)), signal);
      return canvas.toDataURL('image/jpeg', 0.85);
    }).then((url) => {
      if (!signal.aborted) setPdfThumb({ page: pdfPage, url });
    }).catch(() => {
      if (!signal.aborted) setThumbFailed(true);
    });
    return () => controller.abort();
  }, [pdfSource, pdfPage]);

  function clearResult() {
    setDraft(null);
    setMeta(null);
    setRawText('');
  }

  async function runScan(initial: string, task: (signal: AbortSignal) => Promise<void>) {
    if (activeScan.current || importing || discarding) return;
    const controller = new AbortController();
    activeScan.current = controller;
    setError('');
    setImportedBanner(null);
    setScanning(true);
    setProgress(0);
    setStatusText(initial);
    try {
      await task(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not scan this pedigree. Try a different image or paste the text.');
    } finally {
      if (activeScan.current === controller) {
        activeScan.current = null;
        if (!controller.signal.aborted) setScanning(false);
      }
    }
  }

  function cancelScan() {
    const controller = activeScan.current;
    if (!controller) return;
    activeScan.current = null;
    controller.abort();
    setScanning(false);
    setProgress(0);
    setStatusText('Scan canceled. Your source is still here.');
  }

  async function parseScan(input: Record<string, unknown> & { rawText: string; cells?: OcrReviewCell[] },
    signal: AbortSignal, engine?: string, uncertainWords?: string[]) {
    signal.throwIfAborted();
    setProgress(90);
    setStatusText('Building the pedigree preview…');
    const parsed = await apiFetch<ParseResponse>('/pedigrees/ocr-parse', {
      method: 'POST', body: JSON.stringify(input), signal,
    });
    signal.throwIfAborted();
    setRawText(input.rawText);
    setDraft(parsed.pedigree);
    setSelectedPosition('root');
    const evidence: PedigreeReviewEvidence | undefined = parsed.detectedMode === 'structured_file' || parsed.engine === 'vision-ai'
      ? undefined : { text: input.rawText, cells: parsed.detectedMode === 'boxed_pedigree' ? input.cells : undefined, uncertainWords };
    setMeta({
      mode: parsed.detectedMode, engine: engine || parsed.engine, warnings: parsed.warnings || [],
      review: collectPedigreeReview(parsed.pedigree, evidence), reviewed: {},
    });
    setProgress(100);
    setStatusText('Ready to preview, edit & import');
  }

  async function runOcrOnImageBlob(blob: Blob, mode: PrepMode, rotDeg: number, signal: AbortSignal, crop: ImageCrop = FULL_IMAGE) {
    setProgress(8);
    setStatusText('Upscaling & preparing image for OCR…');

    const source = await abortable(loadPedigreeImage(blob, rotDeg), signal);
    signal.throwIfAborted();
    const page = Object.values(crop).some((edge) => edge > 0) ? drawCrop(source, {
      x0: source.width * crop.left / 100,
      y0: source.height * crop.top / 100,
      x1: source.width * (100 - crop.right) / 100,
      y1: source.height * (100 - crop.bottom) / 100,
    }, 1) : source;
    const boxes = findPedigreeBoxes(page);
    setPreviewUrl(page.toDataURL('image/jpeg', 0.92));
    setStatusText('Starting OCR…');
    setProgress(18);

    let read = 0;
    let total = 1;
    const workerPromise = createWorker('eng', 1, {
      logger: (entry) => {
        if (!signal.aborted && entry.status === 'recognizing text') {
          setProgress((previous) => Math.max(previous, Math.round(20 + ((read + entry.progress) / total) * 65)));
        }
      },
    });
    let worker: Worker | undefined;
    let closing: Promise<unknown> | undefined;
    const close = () => { closing ??= workerPromise.then((ready) => ready.terminate()).catch(() => {}); };
    signal.addEventListener('abort', close, { once: true });
    try {
      worker = await abortable(workerPromise, signal);
      signal.throwIfAborted();
      let scan: { rawText: string; cells?: OcrReviewCell[]; lines?: OcrLineInput[];
        imageSize?: { width: number; height: number }; imageDataUrl?: string };
      let uncertainWords: string[] | undefined;
      if (boxes.length) {
        scan = await readPedigreeBoxes(worker, page, boxes, mode, (index, count) => {
          read = index;
          total = count;
          setStatusText(index < boxes.length ? `Reading pedigree box ${index + 1} of ${boxes.length}…` : 'Reading the pedigree heading…');
        }, signal);
      } else {
        const longest = Math.max(page.width, page.height);
        const scale = longest < 1500 ? Math.min(2.5, 2000 / longest) : Math.min(1, 2400 / longest);
        const fullPage = drawCrop(page, { x0: 0, y0: 0, x1: page.width, y1: page.height }, scale);
        enhanceContrast(fullPage, mode, 1.5);
        await abortable(worker.setParameters({ tessedit_pageseg_mode: fullPage.width > fullPage.height ? PSM.SPARSE_TEXT : PSM.AUTO }), signal);
        signal.throwIfAborted();
        setStatusText('Reading the full page…');
        const result = await abortable(worker.recognize(fullPage, {}, { blocks: true }), signal);
        signal.throwIfAborted();
        uncertainWords = uncertainOcrWords(result);
        scan = {
          rawText: result.data.text,
          lines: extractSplitOcrLines(result, fullPage.width),
          imageSize: { width: fullPage.width, height: fullPage.height },
          imageDataUrl: fullPage.toDataURL('image/jpeg', 0.9),
        };
      }
      await parseScan(scan, signal, undefined, uncertainWords);
    } finally {
      signal.removeEventListener('abort', close);
      close();
      // Initialization may still be pending after cancellation; terminate as soon as it resolves.
      if (worker && !signal.aborted) await closing;
    }
  }

  async function scanPdf(pdf: pdfjsLib.PDFDocumentProxy, pageNumber: number, signal: AbortSignal) {
    setProgress(15);
    setStatusText(`Rendering PDF page ${pageNumber}…`);
    const result = await extractPdfPedigree(pdf, pageNumber, signal);
    signal.throwIfAborted();
    setSourceBlob(result.previewBlob);
    setPreviewUrl(result.previewUrl);
    if (result.nativeText.trim().length >= 40) {
      await parseScan({
        rawText: result.nativeText, lines: result.nativeLines, cells: result.cells,
        imageSize: { width: result.width, height: result.height },
      }, signal, 'pdf-digital');
    } else {
      await runOcrOnImageBlob(result.previewBlob, prepMode, 0, signal);
    }
  }

  function handleAnyFile(file: Blob, fileName = '') {
    if (!draftStorageReady || activeScan.current || importing || discarding) return;
    recoveredPreview.current?.abort();
    setRestoredDraft(false);
    setFileNotSaved(false);
    const name = fileName || (file instanceof File ? file.name : '');
    const lower = name.toLowerCase();
    const mime = (file.type || '').toLowerCase();

    clearResult();
    setPreviewUrl(null);
    setSourceBlob(null);
    setSourceName(name);
    setRotation(0);
    setImageCrop(FULL_IMAGE);
    setPreparedSource(null);
    setPdfSource(null);
    setPdfPage(1);

    if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
      setPdfSource({ file, pages: 0 });
      openPdf(file);
      return;
    }

    const isTextLike = /json|csv|text\/|html/.test(mime) || /\.(json|csv|tsv|txt|html?)$/.test(lower);
    if (isTextLike) {
      void runScan(`Reading ${name || 'pedigree file'}…`, async (signal) => {
        const text = await abortable(file.text(), signal);
        signal.throwIfAborted();
        setRawText(text);
        setShowRawText(true);
        await parseScan({ rawText: text }, signal, 'file-parser');
      });
      return;
    }
    setSourceBlob(file);
    setStatusText('Image ready to prepare and scan.');
  }

  function openPdf(file: Blob) {
    void runScan('Opening PDF…', (signal) => withPdf(file, signal, async (pdf) => {
      signal.throwIfAborted();
      setPdfSource({ file, pages: pdf.numPages });
      if (pdf.numPages === 1) await scanPdf(pdf, 1, signal);
      else setStatusText('Choose the page you want to scan.');
    }));
  }

  function handleSelectedFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) handleAnyFile(file, file.name);
  }

  function selectPdfPage(page: number) {
    if (!pdfSource || activeScan.current || importing || page < 1 || page > pdfSource.pages || page === pdfPage) return;
    recoveredPreview.current?.abort();
    setPdfPage(page);
    clearResult();
    setPreviewUrl(null);
    setSourceBlob(null);
    setRotation(0);
    setStatusText('Choose Scan selected page when you’re ready.');
    setError('');
  }

  function scanSelectedPage() {
    if (!pdfSource?.pages || activeScan.current || importing || discarding) return;
    recoveredPreview.current?.abort();
    setRotation(0);
    void runScan(`Preparing PDF page ${pdfPage}…`, (signal) => withPdf(pdfSource.file, signal, (pdf) => scanPdf(pdf, pdfPage, signal)));
  }

  function scanCurrentImage(nextMode: PrepMode, nextRotation: number, crop: ImageCrop = imageCrop) {
    if (!sourceBlob || activeScan.current || importing) return;
    recoveredPreview.current?.abort();
    // Keep the current edits available if a rescan is canceled or interrupted.
    void runScan('Preparing image…', (signal) => runOcrOnImageBlob(sourceBlob, nextMode, nextRotation, signal, pdfSource ? FULL_IMAGE : crop));
  }

  function handleRotateAndRescan(deltaDeg: number) {
    if (!sourceBlob || activeScan.current || importing) return;
    const nextRot = (rotation + deltaDeg + 360) % 360;
    const nextCrop = turnImageCrop(imageCrop, deltaDeg);
    setRotation(nextRot);
    setImageCrop(nextCrop);
    scanCurrentImage(prepMode, nextRot, nextCrop);
  }

  function handlePrepModeChange(nextMode: PrepMode) {
    setPrepMode(nextMode);
    if (pdfSource) scanCurrentImage(nextMode, rotation);
  }

  function rotatePreparedImage(degrees: number) {
    setRotation((previous) => (previous + degrees + 360) % 360);
    setImageCrop((previous) => turnImageCrop(previous, degrees));
  }

  function reparseRawText() {
    if (!rawText.trim()) return;
    void runScan('Reading pasted text…', (signal) => parseScan({ rawText }, signal));
  }

  function resetLocalDraft() {
    recoveredPreview.current?.abort();
    storageGeneration.current++;
    clearResult();
    setSourceBlob(null);
    setSourceName('');
    setPreparedSource(null);
    setImageCrop(FULL_IMAGE);
    setPdfSource(null);
    setPdfPage(1);
    setPreviewUrl(null);
    setShowRawText(false);
    setRotation(0);
    setSelectedPosition('root');
    setTargetRabbitId(searchParams.get('rabbitId') || '');
    setRestoredDraft(false);
    setFileNotSaved(false);
    setDraftSaveStatus('idle');
    setConfirmDiscard(false);
  }

  async function discardRecovery() {
    if (scanning || importing || discarding) return;
    setDiscarding(true);
    setError('');
    try {
      await discardPedigreeDraft(workspace);
      resetLocalDraft();
    } catch {
      setError('Could not discard the saved draft. Try again or clear RabbitTree site data on this device.');
    } finally {
      setDiscarding(false);
    }
  }

  function updateNodeAtPosition(pos: string, patch: Partial<OcrRabbitDraft> | null) {
    if (!draft) return;
    if (pos === 'root') {
      if (!patch) return;
      setDraft({ ...draft, ...patch });
      return;
    }
    const path = positionToPath(pos);
    const clone: OcrRabbitDraft = JSON.parse(JSON.stringify(draft));
    let cursor: any = clone;
    for (let i = 0; i < path.length - 1; i++) {
      const key = path[i];
      if (!cursor[key]) {
        cursor[key] = createEmptyDraft(key === 'sire' ? 'buck' : 'doe');
        cursor[key].breed = draft.breed;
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

  function applySubjectBreedToAll() {
    if (!draft || !draft.breed) return;
    const fillBreed = (n: OcrRabbitDraft | null): OcrRabbitDraft | null => {
      if (!n) return null;
      return {
        ...n,
        breed: n.breed || draft.breed,
        sire: fillBreed(n.sire),
        dam: fillBreed(n.dam),
      };
    };
    setDraft(fillBreed(draft));
  }

  const pendingReview = useMemo(() => draft
    ? pendingPedigreeReview(draft, meta?.review || [], meta?.reviewed || {})
    : [], [draft, meta]);

  function focusReview(item: PedigreeReviewItem) {
    setSelectedPosition(item.position);
    requestAnimationFrame(() => document.getElementById(`ocr-rabbit-${item.field}`)?.focus());
  }

  function markFieldReviewed(item: PedigreeReviewItem) {
    if (item.invalid) return;
    setMeta((previous) => ({
      ...(previous || { mode: 'manual', engine: 'editor', warnings: [] }),
      reviewed: { ...previous?.reviewed, [reviewKey(item)]: item.value },
    }));
    setError('');
  }

  function reviewProps(field: ReviewField) {
    const item = pendingReview.find((warning) => warning.position === selectedPosition && warning.field === field);
    return item ? { 'aria-invalid': item.invalid || undefined, 'aria-describedby': `ocr-review-${field}` } : {};
  }

  function fieldReview(field: ReviewField) {
    const item = pendingReview.find((warning) => warning.position === selectedPosition && warning.field === field);
    if (!item) return null;
    return (
      <div id={`ocr-review-${field}`} className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950">
        <p>{item.reason}</p>
        {!item.invalid && (
          <button type="button" onClick={() => markFieldReviewed(item)}
            aria-label={`Mark ${reviewFieldLabels[field].toLowerCase()} reviewed`}
            className="mt-1 min-h-11 px-2 font-semibold underline">Mark reviewed</button>
        )}
        {field === 'dob' && item.invalid && (
          <button type="button" onClick={() => updateNodeAtPosition(selectedPosition, { dob: null })}
            className="mt-1 min-h-11 px-2 font-semibold underline">Clear invalid date</button>
        )}
      </div>
    );
  }

  async function handleAutoImport(e: React.FormEvent) {
    e.preventDefault();
    if (activeScan.current || importing || discarding) return;
    if (!draft || (!targetRabbitId && !draft.name.trim())) {
      setError('Please enter the subject rabbit name before importing.');
      setSelectedPosition('root');
      return;
    }
    if (pendingReview.length) {
      setError('Review the highlighted fields before importing.');
      focusReview(pendingReview[0]);
      return;
    }
    const unnamed = allSlots.find(({ pos }) => {
      if (pos === 'root') return false;
      const node = getNodeByPosition(draft, pos);
      return node && !node.name.trim() && (node.tattoo || node.sire || node.dam);
    });
    if (unnamed) {
      setError(`Enter a name for ${POSITION_LABELS[unnamed.pos]} to keep its details and ancestors.`);
      setSelectedPosition(unnamed.pos);
      return;
    }
    setImporting(true);
    setError('');
    try {
      const created = await saveWithTattooConfirmation((allowDuplicateTattoo) => apiFetch<{ id: string; name: string; ancestorsImported: number } | { offlineQueued: true }>('/pedigrees/import', {
        method: 'POST',
        body: JSON.stringify({
          pedigree: draft,
          allowDuplicateTattoo,
          targetRabbitId: targetRabbitId || undefined,
        }),
      }));
      if (!created) return;
      if ('offlineQueued' in created) {
        setError('Import queued. It has not been checked or saved by the server yet.');
        return;
      }

      // A failed import retains all recovery data. Only clear it after server success.
      const cleared = await discardPedigreeDraft(workspace).then(() => true).catch(() => false);
      resetLocalDraft();
      if (!cleared) {
        setError('Imported successfully, but the local draft could not be removed. Do not re-import it; clear RabbitTree site data if it returns.');
      }

      if (batchMode || !cleared) {
        setImportedBanner({
          id: created.id,
          name: created.name,
          ancestors: created.ancestorsImported || 0,
        });
      } else {
        navigate(`/rabbits/${created.id}`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to import pedigree');
    } finally {
      setImporting(false);
    }
  }

  const previewTree = useMemo(() => draftToPedigreeNode(draft, 1, 'root'), [draft]);
  const totalAncestors = useMemo(() => countDraftAncestors(draft), [draft]);
  const selectedNode = useMemo(() => getNodeByPosition(draft, selectedPosition), [draft, selectedPosition]);
  const selectedWeight = selectedNode?.weightGrams ? gramsToLbsOz(selectedNode.weightGrams) : { lbs: 0, oz: 0 };

  function updateSelectedWeight(newLbsStr: string, newOzStr: string) {
    const lbs = Number(newLbsStr || 0);
    const oz = Number(newOzStr || 0);
    const grams = lbs > 0 || oz > 0 ? lbsOzToGrams(lbs, oz) : null;
    updateNodeAtPosition(selectedPosition, { weightGrams: grams });
  }

  const allSlots: Array<{ pos: string; sex: Sex }> = [
    { pos: 'root', sex: 'unknown' },
    { pos: 'S', sex: 'buck' },
    { pos: 'D', sex: 'doe' },
    { pos: 'SS', sex: 'buck' },
    { pos: 'SD', sex: 'doe' },
    { pos: 'DS', sex: 'buck' },
    { pos: 'DD', sex: 'doe' },
    { pos: 'SSS', sex: 'buck' },
    { pos: 'SSD', sex: 'doe' },
    { pos: 'SDS', sex: 'buck' },
    { pos: 'SDD', sex: 'doe' },
    { pos: 'DSS', sex: 'buck' },
    { pos: 'DSD', sex: 'doe' },
    { pos: 'DDS', sex: 'buck' },
    { pos: 'DDD', sex: 'doe' },
  ];

  if (!draftStorageReady) return <p role="status" className="text-sm text-stone-600">Checking for a saved pedigree draft…</p>;

  return (
    <div className="space-y-5">
      {(hasLocalDraft || draftSaveStatus === 'failed') && (
        <section aria-label="Pedigree draft recovery" className="rounded-xl border border-stone-200 bg-white p-3 space-y-2">
          <p role="status" className="text-sm text-stone-700">
            {restoredDraft && 'Draft restored. '}
            {draftSaveStatus === 'failed' ? 'Could not save this draft on this device. Keep this page open until you finish.'
              : draftSaveStatus === 'saving' ? 'Saving draft on this device…'
                : draftSaveStatus === 'saved' ? 'Draft saved on this device for this workspace.'
                  : 'Your draft is only available in this workspace.'}
          </p>
          {fileNotSaved && <p className="text-xs text-stone-600">The original file was too large to save with the draft. Re-select it if you need to scan again.</p>}
          {hasLocalDraft && !confirmDiscard && (
            <button type="button" disabled={scanning || importing || discarding} onClick={() => setConfirmDiscard(true)}
              className="min-h-11 px-3 text-sm font-semibold text-red-700 disabled:opacity-50">Discard saved draft</button>
          )}
          {confirmDiscard && (
            <div className="space-y-2">
              <p className="text-sm">Remove this draft and its source file from this device? This cannot be undone.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={scanning || importing || discarding} onClick={() => void discardRecovery()}
                  className="min-h-11 rounded-lg bg-red-700 px-3 text-sm font-semibold text-white">Discard draft</button>
                <button type="button" disabled={discarding} onClick={() => setConfirmDiscard(false)}
                  className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm">Keep editing</button>
              </div>
            </div>
          )}
        </section>
      )}
      {tattooConfirmationDialog}
      {importedBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 max-w-full items-start gap-2 font-semibold">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 w-5 h-5 shrink-0 text-emerald-600" />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              Imported <strong>{importedBanner.name}</strong> + {importedBanner.ancestors} pedigree ancestor
              {importedBanner.ancestors === 1 ? '' : 's'}! Ready for your next file or photo.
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

      {/* Multi-Format Dropzone & Camera Capture */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          if (file && !scanning && !importing) handleAnyFile(file, file.name);
        }}
        className="bg-white rounded-2xl border-2 border-dashed border-[#B7E4C7] hover:border-[#1B4332] transition p-6 text-center space-y-4"
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#EDF6F0] text-[#1B4332]">
          <ScanLine className="w-6 h-6" />
        </div>
        <div>
          <h2 className="font-bold text-base text-[#1C241E]">
            Upload Any Pedigree — PDF, Photo, Screenshot, CSV, JSON, HTML or Text
          </h2>
          <p className="text-xs text-stone-500 mt-1 max-w-2xl mx-auto">
            Accepts digital &amp; scanned <strong>PDFs</strong> (Everbreed, Evans, Kintraks, ARBA), phone photos (JPG, PNG, WebP, BMP, GIF), spreadsheets (CSV/TSV), HTML certificates, and JSON transfers. You can also press{' '}
            <kbd className="px-1.5 py-0.5 bg-stone-100 rounded border border-stone-300 font-mono text-[10px]">
              Ctrl+V
            </kbd>{' '}
            to paste a screenshot directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={scanning || importing || discarding}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-4 h-4" /> Take Photo
          </button>
          <button
            type="button"
            disabled={scanning || importing || discarding}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-stone-50 border border-stone-300 text-[#1C241E] text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" /> Choose File (PDF / Image / CSV / JSON)
          </button>
          <button
            type="button"
            disabled={scanning || importing || discarding}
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
          onChange={handleSelectedFile}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf,.csv,.tsv,.json,.txt,.html,.htm,application/pdf,text/csv,application/json,text/plain,text/html"
          className="hidden"
          onChange={handleSelectedFile}
        />

        <div className="flex flex-wrap items-center justify-center gap-4 pt-1 text-xs text-stone-600">
          <div className="inline-flex items-center gap-1.5">
            <label htmlFor="ocr-filter" className="font-semibold">OCR Scan Filter:</label>
            <select
              id="ocr-filter"
              value={prepMode}
              disabled={scanning || importing || discarding}
              onChange={(e) => handlePrepModeChange(e.target.value as PrepMode)}
              className="px-2.5 py-1 rounded-lg border border-stone-300 bg-white text-xs font-medium"
            >
              <option value="contrast">Auto (Recommended)</option>
              <option value="bw">High-Contrast B&amp;W (Faded / shadowed paper)</option>
              <option value="original">Original Color (Crisp screenshots)</option>
            </select>
          </div>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={batchMode}
              onChange={(e) => setBatchMode(e.target.checked)}
              className="accent-[#1B4332]"
            />
            Batch mode (stay here after importing)
          </label>
        </div>

        {scanning && (
          <div className="max-w-md mx-auto pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#1B4332]">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> {statusText}
              </span>
              <span>{progress}%</span>
            </div>
            <div role="progressbar" aria-label="Pedigree scan" aria-valuenow={progress} className="h-2 rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full bg-[#1B4332] transition-all duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <button type="button" onClick={cancelScan} className="min-h-11 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold">
              Cancel scan
            </button>
          </div>
        )}
        {!scanning && statusText.startsWith('Scan canceled.') && <p role="status" className="text-sm text-stone-700">{statusText}</p>}
        {!scanning && pdfSource && pdfSource.pages === 0 && (
          <button type="button" disabled={importing} onClick={() => openPdf(pdfSource.file)}
            className="min-h-11 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold">Reopen selected PDF</button>
        )}
        {!!pdfSource?.pages && (
          <section aria-label="PDF page picker" className="space-y-3 border-t border-stone-200 pt-4">
            <div className="flex flex-wrap justify-center items-center gap-2">
              <button type="button" disabled={pdfPage <= 1 || scanning || importing} onClick={() => selectPdfPage(pdfPage - 1)}
                className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm disabled:opacity-50">Previous page</button>
              <label htmlFor="ocr-pdf-page" className="text-sm font-semibold">PDF page</label>
              <select id="ocr-pdf-page" value={pdfPage} disabled={scanning || importing || discarding}
                onChange={(e) => selectPdfPage(Number(e.target.value))}
                className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-sm">
                {Array.from({ length: pdfSource.pages }, (_, index) => (
                  <option key={index + 1} value={index + 1}>{index + 1} of {pdfSource.pages}</option>
                ))}
              </select>
              <button type="button" disabled={pdfPage >= pdfSource.pages || scanning || importing} onClick={() => selectPdfPage(pdfPage + 1)}
                className="min-h-11 rounded-lg border border-stone-300 px-3 text-sm disabled:opacity-50">Next page</button>
            </div>
            {pdfThumb?.page === pdfPage ? (
              <img src={pdfThumb.url} alt={`Preview of PDF page ${pdfPage}`} className="mx-auto max-h-64 max-w-full rounded-lg border border-stone-200 object-contain" />
            ) : (
              <p role="status" className="text-xs text-stone-600">
                {thumbFailed ? 'Could not show this page preview. You can still try scanning it.' : 'Loading page preview…'}
              </p>
            )}
            <button type="button" disabled={scanning || importing || discarding} onClick={scanSelectedPage}
              className="min-h-11 rounded-xl bg-[#1B4332] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Scan selected page</button>
          </section>
        )}
        {sourceBlob && !pdfSource && (
          <section aria-label="Prepare pedigree image" className="space-y-3 border-t border-stone-200 pt-4">
            <p className="text-sm font-semibold text-[#1C241E]">Crop and orient your image before scanning</p>
            <p className="text-xs text-stone-600">Only the bright area is scanned. Trimming and rotating do not change your original file.</p>
            {preparedSource?.blob === sourceBlob && preparedSource.rotation === rotation ? (
              preparedSource.url ? (
                <div className="relative mx-auto table max-w-full overflow-hidden rounded-lg border border-stone-200">
                  <img src={preparedSource.url} alt="Source pedigree image" className="block h-auto max-h-64 w-auto max-w-full" />
                  <div aria-hidden="true" className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_100vmax_rgba(0,0,0,0.55)]"
                    style={{ inset: `${imageCrop.top}% ${imageCrop.right}% ${imageCrop.bottom}% ${imageCrop.left}%` }} />
                </div>
              ) : <p role="status" className="text-sm text-stone-600">Could not show the image preview. Try choosing a different image.</p>
            ) : <p role="status" className="text-sm text-stone-600">Preparing image preview…</p>}
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" disabled={scanning || importing || discarding} onClick={() => rotatePreparedImage(-90)}
                className="min-h-11 rounded-xl border border-stone-300 px-3 text-sm font-semibold">Rotate preview left</button>
              <button type="button" disabled={scanning || importing || discarding} onClick={() => rotatePreparedImage(90)}
                className="min-h-11 rounded-xl border border-stone-300 px-3 text-sm font-semibold">Rotate preview right</button>
            </div>
            <fieldset disabled={scanning || importing || discarding} className="mx-auto grid max-w-md grid-cols-2 gap-2 text-left sm:grid-cols-4">
              <legend className="mb-2 text-sm font-semibold">Crop edges (%)</legend>
              {CROP_EDGES.map(([edge, opposite, label]) => (
                <label key={edge} className="flex min-w-0 flex-col gap-1 text-xs">
                  Crop {label.toLowerCase()} (%)
                  <input type="number" min={0} max={90 - imageCrop[opposite]} step={1} value={imageCrop[edge]}
                    onChange={(event) => {
                      const desired = event.currentTarget.valueAsNumber;
                      setImageCrop((previous) => ({ ...previous, [edge]: Math.max(0, Math.min(90 - previous[opposite], Number.isFinite(desired) ? Math.round(desired) : 0)) }));
                    }}
                    className="min-h-10 min-w-0 rounded-lg border border-stone-300 px-2 text-sm" />
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" disabled={scanning || importing || discarding} onClick={() => setImageCrop(FULL_IMAGE)}
                className="min-h-11 rounded-xl border border-stone-300 px-4 text-sm font-semibold">Reset crop</button>
              <button type="button" disabled={scanning || importing || discarding || !preparedSource?.url || preparedSource.blob !== sourceBlob || preparedSource.rotation !== rotation}
                onClick={() => scanCurrentImage(prepMode, rotation)}
                className="min-h-11 rounded-xl bg-[#1B4332] px-4 text-sm font-semibold text-white disabled:opacity-50">Scan source image</button>
            </div>
          </section>
        )}
        {!scanning && !draft && sourceBlob && pdfSource && (
          <div className="space-y-2">
            <div className="flex flex-wrap justify-center gap-2">
            <button type="button" disabled={importing} onClick={() => handleRotateAndRescan(-90)}
              className="min-h-11 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold">Rotate left &amp; scan</button>
            <button type="button" disabled={importing} onClick={() => scanCurrentImage(prepMode, rotation)}
              className="min-h-11 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold">Scan source image</button>
            <button type="button" disabled={importing} onClick={() => handleRotateAndRescan(90)}
              className="min-h-11 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold">Rotate right &amp; scan</button>
            </div>
          </div>
        )}
      </div>

      {/* Live Preview & Edit Workspace */}
      {(draft || showRawText) && (
        <div className="space-y-5">
          {/* Interactive Visual Pedigree Preview BEFORE Import */}
          {draft && previewTree && (
            <div className="bg-white rounded-2xl border-2 border-[#B7E4C7] p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#1B4332]" />
                    <h3 className="font-bold text-base text-[#1C241E]">
                      Live Preview Before Importing ({1 + totalAncestors} Rabbit{totalAncestors === 0 ? '' : 's'} Ready)
                    </h3>
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Click any rabbit card below (including empty slots) to inspect &amp; edit its Name, Breeder, Tattoo, Weight, Variety, or Genotype before saving to your barn.
                  </p>
                </div>

                <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                  <div className="inline-flex bg-stone-100 rounded-xl p-0.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setEditorView('tree')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                        editorView === 'tree' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      <GitFork className="w-3.5 h-3.5" /> Visual Tree
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorView('list')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer ${
                        editorView === 'list' ? 'bg-white text-[#1B4332] shadow-2xs' : 'text-stone-600'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" /> All Slots
                    </button>
                  </div>

                  {editorView === 'tree' && (
                    <select
                      value={previewGens}
                      onChange={(e) => setPreviewGens(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold"
                    >
                      <option value={2}>2 Generations</option>
                      <option value={3}>3 Generations</option>
                      <option value={4}>4 Generations</option>
                    </select>
                  )}

                  {draft.breed && (
                    <button
                      type="button"
                      onClick={applySubjectBreedToAll}
                      className="min-h-11 min-w-0 max-w-full px-2.5 py-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-700 cursor-pointer [overflow-wrap:anywhere]"
                    >
                      Fill &ldquo;{draft.breed}&rdquo; to Empty Breeds
                    </button>
                  )}
                </div>
              </div>

              {pendingReview.length > 0 && (
                <section aria-label="Pedigree fields to review" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
                  <h4 className="font-semibold">{pendingReview.length} {pendingReview.length === 1 ? 'field needs' : 'fields need'} review</h4>
                  <ul className="flex flex-wrap gap-2 pt-1">
                    {pendingReview.map((item) => (
                      <li key={reviewKey(item)}>
                        <button type="button" onClick={() => focusReview(item)}
                          className="min-h-11 rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-semibold text-left">
                          {POSITION_LABELS[item.position]} · {reviewFieldLabels[item.field]}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {Boolean(meta?.warnings.length) && (
                <ul className="space-y-1 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900" aria-label="Items to review">
                  {meta?.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              )}

              {editorView === 'tree' ? (
                <PedigreeTree
                  tree={previewTree}
                  generations={previewGens}
                  weightUnit={settings?.weightUnit || 'lbs_oz'}
                  showBreeder
                  selectedPosition={selectedPosition}
                  onSelectNode={(pos, node, _parentId, role) => {
                    if (!node && pos !== 'root') {
                      updateNodeAtPosition(pos, {
                        name: '',
                        sex: role === 'sire' ? 'buck' : 'doe',
                        breed: draft.breed || '',
                      });
                    }
                    setSelectedPosition(pos);
                  }}
                />
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {allSlots.map((slot) => {
                    const n = getNodeByPosition(draft, slot.pos);
                    const active = selectedPosition === slot.pos;
                    return (
                      <button
                        type="button"
                        key={slot.pos}
                        onClick={() => {
                          if (!n && slot.pos !== 'root') {
                            updateNodeAtPosition(slot.pos, { name: '', sex: slot.sex, breed: draft.breed || '' });
                          }
                          setSelectedPosition(slot.pos);
                        }}
                        className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                          active
                            ? 'border-[#1B4332] bg-[#EDF6F0] ring-2 ring-[#1B4332]/20'
                            : n
                              ? 'border-stone-200 bg-white hover:border-stone-400'
                              : 'border-dashed border-stone-300 bg-stone-50 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-stone-500">
                          <span>{POSITION_LABELS[slot.pos]}</span>
                          {!n && <span className="text-[#1B4332]">+ Add</span>}
                        </div>
                        <div className="font-bold text-xs text-[#1C241E] truncate mt-0.5">
                          {n ? `${n.prefix ? `${n.prefix} ` : ''}${n.name || '(Unnamed)'}` : 'Empty Slot'}
                        </div>
                        {pendingReview.some((item) => item.position === slot.pos) && (
                          <span className="text-[11px] font-semibold text-amber-900">Needs review</span>
                        )}
                        {n && (
                          <div className="text-[11px] text-stone-500 truncate">
                            {[n.tattoo ? `#${n.tattoo}` : '', n.variety, n.breederName ? `Breeder: ${n.breederName}` : '']
                              .filter(Boolean)
                              .join(' • ') || 'Click to edit details'}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Side-by-Side Source Document + Selected Rabbit Inspector & Import Form */}
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Scanned Photo (with Rotate controls) & Raw Extracted Text */}
            <div className="lg:col-span-4 space-y-4">
              {previewUrl && (
                <div className="bg-white rounded-2xl border border-[#E5E2D8] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-stone-600 uppercase truncate">
                      {sourceName || 'Source Pedigree'}
                    </span>
                    {sourceBlob && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={scanning || importing || discarding}
                          onClick={() => handleRotateAndRescan(-90)}
                          title="Rotate 90° Left & Re-Scan"
                          className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={scanning || importing || discarding}
                          onClick={() => handleRotateAndRescan(90)}
                          title="Rotate 90° Right & Re-Scan"
                          className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 cursor-pointer disabled:opacity-50"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <img
                    src={previewUrl}
                    alt="Scanned pedigree"
                    className="w-full rounded-xl border border-stone-200 max-h-80 object-contain bg-stone-50"
                  />
                  {sourceBlob && (
                    <div className="text-[11px] text-stone-500">
                      Sideways photo? Use the rotate buttons above to re-scan upright.
                    </div>
                  )}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-stone-600">Extracted Text / File Source</span>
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
                      rows={9}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      placeholder="Paste pedigree text, CSV, JSON, or HTML (supports Name:, Breeder:, Ear #:, Breed:, Variety:, Wt: 3-12, Sire:, Dam:, SS:, SD:, DS:, DD:, #2 Sire...)..."
                      className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-mono"
                    />
                    <button
                      type="button"
                      disabled={scanning || importing || discarding}
                      onClick={reparseRawText}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Re-Parse Into Preview
                    </button>
                  </>
                )}
                {meta && (
                  <div className="text-[11px] text-stone-500 pt-1 space-y-1">
                    <div>
                      Engine: <strong className="text-stone-700">{meta.engine}</strong> • Layout:{' '}
                      <strong className="text-stone-700">{meta.mode.replace('_', ' ')}</strong>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Selected Rabbit Editor + Import Confirmation */}
            {draft && (
              <form onSubmit={handleAutoImport} className="lg:col-span-8 space-y-4">
                <div className="bg-white rounded-2xl border border-[#E5E2D8] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#1B4332]" />
                      <div>
                        <h3 className="font-bold text-base text-[#1C241E]">
                          Editing: {POSITION_LABELS[selectedPosition] || selectedPosition}
                        </h3>
                        {pendingReview.some((item) => item.position === selectedPosition) && (
                          <p className="text-xs font-semibold text-amber-900">This card has fields to review.</p>
                        )}
                        <p className="text-[11px] text-stone-500">
                          Changes update the live pedigree preview immediately.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedPosition !== 'root' && selectedNode && (
                        <button
                          type="button"
                          onClick={() => {
                            updateNodeAtPosition(selectedPosition, null);
                            setSelectedPosition('root');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Clear Slot
                        </button>
                      )}
                      {selectedPosition !== 'root' && (
                        <button
                          type="button"
                          onClick={() => setSelectedPosition('root')}
                          className="px-3 py-1.5 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                        >
                          Back to Subject
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedNode ? (
                    <div className="space-y-3.5">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">Prefix</label>
                          <input
                            value={selectedNode.prefix}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { prefix: e.target.value })}
                            placeholder="e.g. Meadowbrook's"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor="ocr-rabbit-name" className="block text-xs font-semibold text-stone-600 mb-1">
                            Rabbit Name {selectedPosition === 'root' ? '*' : ''}
                          </label>
                          <input
                            id="ocr-rabbit-name"
                            {...reviewProps('name')}
                            required={selectedPosition === 'root' && !targetRabbitId}
                            value={selectedNode.name}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { name: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                          />
                          {fieldReview('name')}
                        </div>
                        <div>
                          <label htmlFor="ocr-rabbit-tattoo" className="block text-xs font-semibold text-stone-600 mb-1">Ear Tattoo / ID</label>
                          <input
                            id="ocr-rabbit-tattoo"
                            {...reviewProps('tattoo')}
                            value={selectedNode.tattoo}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { tattoo: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                          />
                          {fieldReview('tattoo')}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-stone-600 mb-1">
                          Breeder Name / Rabbitry (printed on pedigree)
                        </label>
                        <input
                          value={selectedNode.breederName || ''}
                          onChange={(e) => updateNodeAtPosition(selectedPosition, { breederName: e.target.value })}
                          placeholder="e.g. Pinecrest Rabbitry / Jane Doe"
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">Sex</label>
                          <select
                            value={selectedNode.sex}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { sex: e.target.value as Sex })}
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
                            value={selectedNode.breed}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { breed: e.target.value })}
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
                            value={selectedNode.variety}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { variety: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-4 gap-3">
                        <div>
                          <label htmlFor="ocr-rabbit-dob" className="block text-xs font-semibold text-stone-600 mb-1">DOB</label>
                          <input
                            id="ocr-rabbit-dob"
                            {...reviewProps('dob')}
                            type="date"
                            value={selectedNode.dob || ''}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { dob: e.target.value || null })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                          {fieldReview('dob')}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">Weight (lbs)</label>
                          <input
                            type="number"
                            min="0"
                            value={selectedNode.weightGrams ? String(selectedWeight.lbs) : ''}
                            onChange={(e) => updateSelectedWeight(e.target.value, String(selectedWeight.oz))}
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
                            value={selectedNode.weightGrams ? String(selectedWeight.oz) : ''}
                            onChange={(e) => updateSelectedWeight(String(selectedWeight.lbs), e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">Cage #</label>
                          <input
                            value={selectedNode.cage}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { cage: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">Genotype</label>
                          <input
                            value={selectedNode.genotype}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { genotype: e.target.value })}
                            placeholder="aa BB CC Dd ee"
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">ARBA Reg #</label>
                          <input
                            value={selectedNode.registrationNumber}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { registrationNumber: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-600 mb-1">GC #</label>
                          <input
                            value={selectedNode.gcNumber}
                            onChange={(e) => updateNodeAtPosition(selectedPosition, { gcNumber: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-xs text-stone-500">This ancestor slot is currently empty.</p>
                      <button
                        type="button"
                        onClick={() =>
                          updateNodeAtPosition(selectedPosition, {
                            name: '',
                            sex: selectedPosition.endsWith('S') ? 'buck' : 'doe',
                            breed: draft.breed || '',
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EDF6F0] text-[#1B4332] text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Ancestor Here
                      </button>
                    </div>
                  )}
                </div>

                {/* Final Import Target & Confirm Bar */}
                <div className="bg-white rounded-2xl border border-[#E5E2D8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 flex flex-wrap items-center gap-2">
                    <label className="text-xs font-bold text-[#1B4332]">Import into:</label>
                    <select
                      value={targetRabbitId}
                      onChange={(e) => setTargetRabbitId(e.target.value)}
                      className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs font-medium"
                    >
                      <option value="">Create brand-new rabbit + {totalAncestors} ancestor{totalAncestors === 1 ? '' : 's'}</option>
                      {existingRabbits.map((r) => (
                        <option key={r.id} value={r.id}>
                          Attach scanned pedigree to: {r.prefix ? `${r.prefix} ` : ''}{r.name} {r.tattoo ? `(${r.tattoo})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={scanning || importing || discarding}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-sm font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {importing
                      ? 'Importing...'
                      : targetRabbitId
                        ? 'Attach Pedigree to Rabbit'
                        : `Import ${1 + totalAncestors} Rabbit${totalAncestors === 0 ? '' : 's'} Into Barn`}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
