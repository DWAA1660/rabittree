import type { WorkspaceStartView } from '@rabbittree/shared';

export const startViewOptions = [
  { value: 'barn', label: 'Rabbitry overview', href: '/' },
  { value: 'shopping', label: 'Shopping workspace', href: '/shopping' },
  { value: 'transport', label: 'Transporter dashboard', href: '/deliveries?tab=dash' },
] as const satisfies ReadonlyArray<{ value: WorkspaceStartView; label: string; href: string }>;

export function workspaceStartPath(preference?: WorkspaceStartView | null): string {
  return startViewOptions.find(({ value }) => value === preference)?.href ?? '/';
}

export function afterSignInPath(next: string | null, preference?: WorkspaceStartView | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(next)) {
    return workspaceStartPath(preference);
  }
  const base = 'https://rabbittree.invalid';
  try {
    const target = new URL(next, base);
    if (target.origin === base && !/^\/auth(?:\/|$)/i.test(target.pathname)) return next;
  } catch {
    // An invalid continuation falls back to the user's start view.
  }
  return workspaceStartPath(preference);
}
