import type { PedigreeNode } from '@rabbittree/shared';

export type PreviewCount =
  | { state: 'loading' | 'unavailable' }
  | { state: 'ready'; count: number };

export function countTransferAncestors(root: PedigreeNode | null): number {
  const seen = new Set<string>();
  function visit(node: PedigreeNode | null) {
    if (!node) return;
    if (node.id) seen.add(node.id);
    visit(node.sire);
    visit(node.dam);
  }
  visit(root?.sire ?? null);
  visit(root?.dam ?? null);
  return seen.size;
}

export function transferSaleActions(pedigreeOnly: boolean, markSold: boolean, recordSale: boolean, price: string) {
  const amount = price.trim() ? Number(price) : NaN;
  const salePriceCents = Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : null;
  return {
    salePriceCents,
    markSold: !pedigreeOnly && markSold,
    recordSaleTransaction: !pedigreeOnly && recordSale && salePriceCents !== null && salePriceCents > 0,
  };
}

type LinkNavigator = { clipboard?: Pick<Clipboard, 'writeText'>; share?: Navigator['share'] };
export async function copyTransferLink(url: string, browser: LinkNavigator): Promise<'copied' | 'manual'> {
  try {
    if (!browser.clipboard) return 'manual';
    await browser.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'manual';
  }
}

export async function shareTransferLink(url: string, browser: LinkNavigator): Promise<'shared' | 'cancelled' | 'manual'> {
  try {
    if (!browser.share) return 'manual';
    await browser.share({ title: 'RabbitTree private transfer link', url });
    return 'shared';
  } catch (error) {
    return (error as { name?: string } | null)?.name === 'AbortError' ? 'cancelled' : 'manual';
  }
}
