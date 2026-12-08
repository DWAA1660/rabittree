import type { OcrRabbitDraft } from '@rabbittree/shared';
import type { PedigreeReviewItem } from './pedigreeReview';

type PrepMode = 'contrast' | 'bw' | 'original';

export interface LocalPedigreeDraft {
  version: 1;
  draft: OcrRabbitDraft | null;
  rawText: string;
  showRawText: boolean;
  meta: {
    mode: string;
    engine: string;
    warnings: string[];
    review?: PedigreeReviewItem[];
    reviewed?: Record<string, string>;
  } | null;
  sourceName: string;
  sourceBlob: Blob | null;
  pdf: { file: Blob; pages: number; page: number } | null;
  sourceOmitted: boolean;
  targetRabbitId: string;
  prepMode: PrepMode;
  rotation: number;
  selectedPosition: string;
  editorView: 'tree' | 'list';
  previewGens: number;
  updatedAt: number;
}

const STORE = 'drafts';
const MAX_SOURCE_BYTES = 24 * 1024 * 1024;
let opened: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (opened) return opened;
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Local draft storage is unavailable.'));
  opened = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rabbittree-pedigree-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other RabbitTree tabs and try again.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opened = null; };
      resolve(db);
    };
  }).catch((error) => { opened = null; throw error; });
  return opened;
}

async function transaction<T>(mode: IDBTransactionMode, perform: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const work = db.transaction(STORE, mode);
    const request = perform(work.objectStore(STORE));
    work.oncomplete = () => resolve(request.result);
    work.onerror = () => reject(work.error ?? request.error);
    work.onabort = () => reject(work.error ?? request.error);
  });
}

export function pedigreeDraftForStorage(draft: LocalPedigreeDraft): LocalPedigreeDraft {
  const pdf = draft.pdf && draft.pdf.file.size <= MAX_SOURCE_BYTES ? draft.pdf : null;
  const sourceBlob = draft.sourceBlob
    && draft.sourceBlob.size <= MAX_SOURCE_BYTES - (pdf?.file.size ?? 0) ? draft.sourceBlob : null;
  return {
    ...draft, pdf, sourceBlob,
    // A rasterized PDF page can be regenerated when the original PDF is retained.
    sourceOmitted: draft.sourceOmitted || Boolean(draft.pdf && !pdf) || Boolean(draft.sourceBlob && !sourceBlob && !pdf),
  };
}

export async function loadPedigreeDraft(workspace: string): Promise<LocalPedigreeDraft | null> {
  const value: unknown = await transaction('readonly', (store) => store.get(workspace));
  if (typeof value !== 'object' || !value || !('version' in value) || value.version !== 1) return null;
  return value as LocalPedigreeDraft;
}

export async function savePedigreeDraft(workspace: string, draft: LocalPedigreeDraft): Promise<void> {
  if (!workspace) throw new Error('Workspace is unavailable.');
  await transaction('readwrite', (store) => store.put(draft, workspace));
}

export async function discardPedigreeDraft(workspace: string): Promise<void> {
  await transaction('readwrite', (store) => store.delete(workspace));
}
