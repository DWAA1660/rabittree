import { readMarketplaceFilters, writeMarketplaceFilters } from './marketplaceFilters';

const MAX_SEARCHES = 20;
const key = (userId: string) => `rabbittree_saved_marketplace_searches:${userId}`;
const canonical = (query: string) => writeMarketplaceFilters(readMarketplaceFilters(new URLSearchParams(query))).toString();

export function savedMarketplaceSearches(userId: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key(userId)) || '[]');
    if (!Array.isArray(stored)) return [];
    return [...new Set(stored.flatMap((item) => typeof item === 'string' ? [canonical(item)] : []))]
      .filter(Boolean).slice(0, MAX_SEARCHES);
  } catch {
    return [];
  }
}

export function saveMarketplaceSearch(userId: string, query: string): void {
  const clean = canonical(query);
  if (!clean) return;
  const result = [clean, ...savedMarketplaceSearches(userId).filter((item) => item !== clean)].slice(0, MAX_SEARCHES);
  localStorage.setItem(key(userId), JSON.stringify(result));
}

export function removeMarketplaceSearch(userId: string, query: string): void {
  const result = savedMarketplaceSearches(userId).filter((item) => item !== query);
  localStorage.setItem(key(userId), JSON.stringify(result));
}
