import type { DB } from './db.js';

export function normalizeTattoo(tattoo: unknown) {
  return String(tattoo ?? '').normalize('NFKC').trim().toLowerCase();
}

const herdStatuses = new Set(['active', 'junior', 'for_sale', 'fostered']);

export interface TattooCandidate {
  id?: string;
  species: string;
  tattoo: string;
  status: string;
  origin: string;
}

function isInHerd(candidate: TattooCandidate) {
  return candidate.origin !== 'external' && herdStatuses.has(candidate.status);
}

export function duplicateActiveTattoos(db: DB, ownerId: string, next: TattooCandidate, previous?: TattooCandidate) {
  const tattoo = normalizeTattoo(next.tattoo);
  if (!tattoo || !isInHerd(next)) return [];
  if (previous && isInHerd(previous) && previous.species === next.species && normalizeTattoo(previous.tattoo) === tattoo) {
    // Saving other details must not force confirmation of an unchanged legacy duplicate.
    return [];
  }
  return db.prepare(`
    SELECT id, name, prefix, tattoo, status, cage FROM rabbits
    WHERE user_id = ? AND species = ? AND id != ?
      AND origin != 'external' AND status IN ('active', 'junior', 'for_sale', 'fostered') AND tattoo != ''
    ORDER BY name, id
  `).all(ownerId, next.species, next.id || '')
    .filter((row) => normalizeTattoo(row.tattoo) === tattoo)
    .map((row) => ({ id: row.id, name: [row.prefix, row.name].filter(Boolean).join(' '), tattoo: row.tattoo, status: row.status, cage: row.cage }));
}
