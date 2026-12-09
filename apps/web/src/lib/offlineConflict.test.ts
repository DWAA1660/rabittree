import { describe, expect, it } from 'vitest';
import { captureOfflineConflictBaseline, describeOfflineConflict, offlineConflictTarget } from './offlineConflict';

describe('offline conflict review', () => {
  const write = {
    method: 'PUT', path: '/rabbits/rab-1', body: JSON.stringify({ name: 'My name', notes: 'My draft' }),
  };
  it('captures only intended fields, and distinguishes fields changed since the original read', () => {
    const baseline = captureOfflineConflictBaseline(write, new Map([['/rabbits', [
      { id: 'rab-1', name: 'Old name', notes: 'Old note', unedited: 'Do not copy' },
    ]]]));
    expect(baseline).toEqual({ name: 'Old name', notes: 'Old note' });
    const comparison = describeOfflineConflict({ ...write, baseline }, { name: 'Old name', notes: 'New server note' });
    expect(comparison.fields).toEqual([
      { key: 'name', intended: 'My name', actual: 'Old name', serverChanged: false },
      { key: 'notes', intended: 'My draft', actual: 'New server note', serverChanged: true },
    ]);
  });
  it('keeps drafts without a baseline reviewable and recognizes nested weight records', () => {
    expect(captureOfflineConflictBaseline(write, new Map())).toBeUndefined();
    expect(describeOfflineConflict(write, { notes: 'Current note' }).fields[1].serverChanged).toBe(false);
    expect(offlineConflictTarget({ ...write, path: '/rabbits/rab-1/weights/wgt-1' })).toMatchObject({
      id: 'wgt-1', readPath: '/rabbits/rab-1', container: 'weights',
    });
    expect(offlineConflictTarget({ ...write, path: '/unrecognized-scope/x' })).toBeUndefined();
  });
});
