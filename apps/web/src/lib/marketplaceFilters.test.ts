import { describe, expect, it } from 'vitest';
import { readMarketplaceFilters, writeMarketplaceFilters } from './marketplaceFilters';

describe('Marketplace URL filters', () => {
  it('round-trips supported filters without buyer location or account-only settings', () => {
    const filters = readMarketplaceFilters(new URLSearchParams({
      breed: 'Mini Rex', species: 'rabbit', sex: 'doe', sort: 'price_asc', q: 'brown & white',
      maxPrice: '15.75', hasRoutes: 'true',
      buyerCity: 'Cody, WY', buyerLat: '44.5', buyerLon: '-109', buyerMaxMiles: '42', onlyMine: 'true',
    }));
    const share = writeMarketplaceFilters(filters);
    expect(Object.fromEntries(share)).toEqual({
      breed: 'Mini Rex', species: 'rabbit', sex: 'doe', sort: 'price_asc',
      q: 'brown & white', maxPrice: '15.75', hasRoutes: 'true',
    });
    expect(readMarketplaceFilters(share)).toEqual(filters);
  });

  it('drops location-only sorting and invalid price/species/sex values', () => {
    const filters = readMarketplaceFilters(new URLSearchParams('sort=closest&maxPrice=Infinity&species=other&sex=both'));
    expect(writeMarketplaceFilters(filters).toString()).toBe('');
    expect(readMarketplaceFilters(new URLSearchParams('maxPrice=.50')).maxPrice).toBe('.50');
  });
});
