import { describe, expect, it } from 'vitest';
import { clearComposerDraft, communityDraftKey, decodeCommunityDraft, decodeMessageDraft, EMPTY_POST, readComposerDraft, writeComposerDraft } from './communityDrafts';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

describe('Community composer drafts', () => {
  it('restores every post field without persisting raw photo bytes', () => {
    const storage = memoryStorage();
    const key = communityDraftKey('account1');
    const draft = { ...EMPTY_POST, postType: 'litter_announcement' as const, title: 'Headline', body: 'Unsent post', linkedRabbitId: 'rabbit-1', breedTag: 'Holland Lop', photoName: 'camera.jpg' };
    expect(writeComposerDraft(storage, key, draft)).toBe(true);
    expect(readComposerDraft(storage, key, EMPTY_POST, decodeCommunityDraft)).toEqual(draft);
    expect(readComposerDraft(storage, communityDraftKey('account2'), EMPTY_POST, decodeCommunityDraft)).toEqual(EMPTY_POST);
  });

  it('separates the conversation, each listing, and each account', () => {
    const storage = memoryStorage();
    const read = (key: string) => readComposerDraft(storage, key, '', decodeMessageDraft);
    const conversation = communityDraftKey('account', 'recipient');
    const listing = communityDraftKey('account', 'recipient', 'listing');
    writeComposerDraft(storage, conversation, 'Unsent conversation');
    writeComposerDraft(storage, listing, 'Unsent listing inquiry');
    expect(read(conversation)).toBe('Unsent conversation');
    expect(read(listing)).toBe('Unsent listing inquiry');
    expect(read(communityDraftKey('account', 'recipient', 'other-listing'))).toBe('');
    expect(read(communityDraftKey('account', 'another-recipient'))).toBe('');
    expect(read(communityDraftKey('another-account', 'recipient'))).toBe('');
    expect(writeComposerDraft(storage, listing, undefined)).toBe(true);
    expect(read(listing)).toBe('');
    expect(read(conversation)).toBe('Unsent conversation');
  });

  it('does not clear a newer draft when an earlier send finishes', () => {
    const storage = memoryStorage();
    const key = communityDraftKey('account', 'recipient');
    writeComposerDraft(storage, key, 'A newer unsent message');
    expect(clearComposerDraft(storage, key, 'An earlier submitted message')).toBe('changed');
    expect(readComposerDraft(storage, key, '', decodeMessageDraft)).toBe('A newer unsent message');
    expect(clearComposerDraft(storage, key, 'A newer unsent message')).toBe('cleared');
    expect(readComposerDraft(storage, key, '', decodeMessageDraft)).toBe('');
  });

  it('reports unavailable storage and ignores malformed or stale values', () => {
    const storage = memoryStorage();
    const key = communityDraftKey('account');
    storage.setItem(key, 'invalid JSON');
    expect(readComposerDraft(storage, key, EMPTY_POST, decodeCommunityDraft)).toEqual(EMPTY_POST);
    storage.setItem(key, '{"postType":"unknown","title":"Still usable","linkedRabbitId":true}');
    expect(readComposerDraft(storage, key, EMPTY_POST, decodeCommunityDraft)).toEqual({ ...EMPTY_POST, title: 'Still usable' });
    expect(writeComposerDraft({ ...storage, setItem: () => { throw new Error('Quota exhausted'); } }, key, 'unsafe')).toBe(false);
  });
});
