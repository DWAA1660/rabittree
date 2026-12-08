import { useState } from 'react';
import type { CommunityPostType } from '@rabbittree/shared';

const PREFIX = 'rabbittree:composer:v1:';

export interface CommunityDraft {
  postType: CommunityPostType;
  title: string;
  body: string;
  linkedRabbitId: string;
  breedTag: string;
  photoName: string;
}

export const EMPTY_POST: CommunityDraft = {
  postType: 'update', title: '', body: '', linkedRabbitId: '', breedTag: '', photoName: '',
};

export function communityDraftKey(account: string, partner?: string, listing?: string): string {
  return PREFIX + JSON.stringify(partner ? [account, 'message', partner, listing ?? null] : [account, 'post']);
}

export function readComposerDraft<T>(
  storage: Pick<Storage, 'getItem'>, key: string, fallback: T, decode: (raw: unknown) => T,
): T {
  try {
    const raw = storage.getItem(key);
    return raw === null ? fallback : decode(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function writeComposerDraft<T>(
  storage: Pick<Storage, 'setItem' | 'removeItem'>, key: string, draft: T | undefined,
): boolean {
  try {
    if (draft === undefined) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

const POST_TYPES = ['update', 'litter_announcement', 'show_win', 'question', 'transport'];
export function decodeCommunityDraft(raw: unknown): CommunityDraft {
  if (!raw || typeof raw !== 'object') return EMPTY_POST;
  const value = raw as Partial<CommunityDraft>;
  return {
    postType: POST_TYPES.includes(value.postType ?? '') ? value.postType! : EMPTY_POST.postType,
    title: typeof value.title === 'string' ? value.title : '',
    body: typeof value.body === 'string' ? value.body : '',
    linkedRabbitId: typeof value.linkedRabbitId === 'string' ? value.linkedRabbitId : '',
    breedTag: typeof value.breedTag === 'string' ? value.breedTag : '',
    photoName: typeof value.photoName === 'string' ? value.photoName : '',
  };
}

export function decodeMessageDraft(raw: unknown): string {
  return typeof raw === 'string' ? raw : '';
}

export function clearComposerDraft<T>(
  storage: Pick<Storage, 'getItem' | 'removeItem'>, key: string, expected: T, force = false,
): 'cleared' | 'changed' | 'unavailable' {
  try {
    const latest = storage.getItem(key);
    if (!force && latest !== null && latest !== JSON.stringify(expected)) return 'changed';
    storage.removeItem(key);
    return 'cleared';
  } catch {
    return 'unavailable';
  }
}

export function useComposerDraft<T>(key: string | undefined, blank: T, decode: (raw: unknown) => T) {
  const [memory, setMemory] = useState<{ key: string; value: T; persisted: boolean }>();
  const current = key && memory?.key === key
    ? memory : { value: key ? readComposerDraft(localStorage, key, blank, decode) : blank, persisted: true };
  function write(value: T | undefined) {
    if (!key) return;
    setMemory({ key, value: value ?? blank, persisted: writeComposerDraft(localStorage, key, value) });
  }
  function clear(force = false) {
    if (!key) return;
    const result = clearComposerDraft(localStorage, key, current.value, force);
    const latest = result === 'changed' ? readComposerDraft(localStorage, key, blank, decode) : blank;
    // A response from a previous conversation must not replace another composer’s memory.
    setMemory((previous) => previous?.key !== key ? previous : { key, value: latest, persisted: result !== 'unavailable' });
  }
  return { value: current.value, persisted: current.persisted, write, clear };
}
