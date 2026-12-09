export interface SellerListingDraft {
  rabbitId: string;
  priceDollars: string;
  routeMiles: string;
  sellerCity: string;
  sellerCityVerified: boolean;
  sellerLat: number | null;
  sellerLon: number | null;
  notes: string;
  photoNames: string[];
}

const keyFor = (userId: string) => `rabbittree:seller-listing-draft:v1:${encodeURIComponent(userId)}`;

export function readSellerListingDraft(userId: string): SellerListingDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as Partial<SellerListingDraft> | null;
    if (!draft || typeof draft.rabbitId !== 'string' || typeof draft.priceDollars !== 'string' ||
        typeof draft.routeMiles !== 'string' || typeof draft.sellerCity !== 'string' ||
        typeof draft.notes !== 'string' || typeof draft.sellerCityVerified !== 'boolean' ||
        !Array.isArray(draft.photoNames) || !draft.photoNames.every((name) => typeof name === 'string')) return null;
    return {
      rabbitId: draft.rabbitId, priceDollars: draft.priceDollars, routeMiles: draft.routeMiles,
      sellerCity: draft.sellerCity, sellerCityVerified: draft.sellerCityVerified,
      sellerLat: typeof draft.sellerLat === 'number' && Number.isFinite(draft.sellerLat) ? draft.sellerLat : null,
      sellerLon: typeof draft.sellerLon === 'number' && Number.isFinite(draft.sellerLon) ? draft.sellerLon : null,
      notes: draft.notes, photoNames: draft.photoNames.slice(0, 10),
    };
  } catch { return null; }
}

export function writeSellerListingDraft(userId: string, draft: SellerListingDraft): boolean {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(draft));
    return true;
  } catch { return false; }
}

export function discardSellerListingDraft(userId: string): boolean {
  try {
    localStorage.removeItem(keyFor(userId));
    return true;
  } catch { return false; }
}
