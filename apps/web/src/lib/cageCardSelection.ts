import type { BarnCage, Rabbit } from '@rabbittree/shared';

export const ALL_CAGE_SECTIONS = '';
export const UNASSIGNED_CAGE_SECTION = 'unassigned';
export const CARDS_PER_SHEET = 4;

export function cageSectionKey(section: string) {
  return `section:${section.trim() || 'Main Barn'}`;
}

export function buildCageSections(cages: Array<Pick<BarnCage, 'code' | 'section'>>) {
  const byCage = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const { code, section } of cages) {
    const cage = code.trim().toLowerCase();
    if (!cage) continue;
    const label = section.trim() || 'Main Barn';
    const key = cageSectionKey(label);
    byCage.set(cage, key);
    labels.set(key, label);
  }
  return { byCage, labels };
}

export function sectionOf(rabbit: Pick<Rabbit, 'cage'>, index: ReadonlyMap<string, string>) {
  return index.get(rabbit.cage.trim().toLowerCase()) ?? UNASSIGNED_CAGE_SECTION;
}

export function filterCageCards<T extends Pick<Rabbit, 'name' | 'prefix' | 'tattoo' | 'cage' | 'breed' | 'species'>>(
  rabbits: T[],
  filters: { query: string; section: string; species: string },
  sectionByCage: ReadonlyMap<string, string>,
): T[] {
  const terms = filters.query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return rabbits.filter(rabbit => {
    if (filters.section && sectionOf(rabbit, sectionByCage) !== filters.section) return false;
    if (filters.species && rabbit.species !== filters.species) return false;
    const description = [rabbit.name, rabbit.prefix, rabbit.tattoo, rabbit.cage, rabbit.breed].join(' ').toLowerCase();
    return terms.every(term => description.includes(term));
  });
}

export function cageCardSheets<T>(cards: T[]): T[][] {
  const sheets: T[][] = [];
  for (let i = 0; i < cards.length; i += CARDS_PER_SHEET) sheets.push(cards.slice(i, i + CARDS_PER_SHEET));
  return sheets;
}

export function cageCardSelectionForQuery<T extends Pick<Rabbit, 'id'>>(rabbits: T[], search: string): Set<string> {
  const params = new URLSearchParams(search);
  if (!params.has('animal')) return new Set(rabbits.map(rabbit => rabbit.id));
  const requested = new Set(params.getAll('animal'));
  return new Set(rabbits.filter(rabbit => requested.has(rabbit.id)).map(rabbit => rabbit.id));
}
