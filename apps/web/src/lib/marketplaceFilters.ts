export type MarketplaceSort = 'newest' | 'routes_desc' | 'price_asc' | 'price_desc';

export interface MarketplaceFilters {
  breed: string;
  species: 'all' | 'rabbit' | 'cavy';
  sex: 'all' | 'buck' | 'doe';
  sort: MarketplaceSort;
  q: string;
  maxPrice: string;
  hasRoutes: boolean;
}

function validMaxPrice(value: string): boolean {
  return /^(?:\d+|\d*\.\d{1,2})$/.test(value) &&
    Number.isSafeInteger(Math.round(Number(value) * 100)) && Number(value) > 0;
}

export function readMarketplaceFilters(params: URLSearchParams): MarketplaceFilters {
  const species = params.get('species');
  const sex = params.get('sex');
  const sort = params.get('sort');
  const maxPrice = params.get('maxPrice') ?? '';
  return {
    breed: params.get('breed')?.trim() || 'all',
    species: species === 'rabbit' || species === 'cavy' ? species : 'all',
    sex: sex === 'buck' || sex === 'doe' ? sex : 'all',
    sort: sort === 'routes_desc' || sort === 'price_asc' || sort === 'price_desc' ? sort : 'newest',
    q: params.get('q')?.trim() ?? '',
    maxPrice: validMaxPrice(maxPrice) ? maxPrice : '',
    hasRoutes: params.get('hasRoutes') === 'true',
  };
}

export function writeMarketplaceFilters(filters: MarketplaceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.breed !== 'all') params.set('breed', filters.breed);
  if (filters.species !== 'all') params.set('species', filters.species);
  if (filters.sex !== 'all') params.set('sex', filters.sex);
  if (filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (validMaxPrice(filters.maxPrice)) params.set('maxPrice', filters.maxPrice);
  if (filters.hasRoutes) params.set('hasRoutes', 'true');
  return params;
}
