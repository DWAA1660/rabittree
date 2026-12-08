import { describe, expect, it, vi } from 'vitest';
import type { PedigreeNode } from '@rabbittree/shared';
import { copyTransferLink, countTransferAncestors, shareTransferLink, transferSaleActions } from './transferReview';

function node(id: string | null, sire: PedigreeNode | null = null, dam: PedigreeNode | null = null): PedigreeNode {
  return { id, sire, dam, generation: 1, position: '', prefix: '', name: id ?? '',
    breederName: '', tattoo: '', registrationNumber: '', gcNumber: '', sex: 'unknown',
    breed: '', variety: '', genotype: '', dob: null, weightGrams: null };
}

describe('transfer review', () => {
  it('counts distinct known ancestors, excluding the transferred animal and empty positions', () => {
    const sharedAncestor = node('grandparent');
    expect(countTransferAncestors(node('root', node('sire', sharedAncestor), node('dam', null, node(null, sharedAncestor))))).toBe(3);
    expect(countTransferAncestors(node('root'))).toBe(0);
  });

  it('uses only enabled seller side effects and requires a positive entered amount before adding ledger income', () => {
    expect(transferSaleActions(false, true, true, '12.34')).toEqual({
      salePriceCents: 1234, markSold: true, recordSaleTransaction: true,
    });
    expect(transferSaleActions(true, true, true, '12.34')).toMatchObject({
      markSold: false, recordSaleTransaction: false,
    });
    for (const amount of ['', '0', '0.001', '-2', 'invalid']) {
      expect(transferSaleActions(false, false, true, amount).recordSaleTransaction).toBe(false);
    }
  });
});

describe('private claim link actions', () => {
  const url = 'https://rabbittree.example.test/transfer/private-fixture';

  it('does not report copying complete until the clipboard resolves', async () => {
    let finish!: () => void;
    const writeText = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const completed = vi.fn();
    const result = copyTransferLink(url, { clipboard: { writeText } }).then(completed);
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(completed).not.toHaveBeenCalled();
    finish();
    await result;
    expect(completed).toHaveBeenCalledWith('copied');
  });

  it('falls back to the selectable URL when the clipboard is disabled or denied', async () => {
    await expect(copyTransferLink(url, {})).resolves.toBe('manual');
    await expect(copyTransferLink(url, { clipboard: {
      writeText: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')),
    } })).resolves.toBe('manual');
  });

  it('offers only the share sheet and does not copy or choose a destination if cancelled', async () => {
    const clipboard = { writeText: vi.fn() };
    const share = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
    await expect(shareTransferLink(url, { share, clipboard })).resolves.toBe('cancelled');
    expect(share).toHaveBeenCalledWith({ title: 'RabbitTree private transfer link', url });
    expect(clipboard.writeText).not.toHaveBeenCalled();
    share.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
    await expect(shareTransferLink(url, { share, clipboard })).resolves.toBe('manual');
    expect(clipboard.writeText).not.toHaveBeenCalled();
  });
});
