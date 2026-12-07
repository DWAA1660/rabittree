import { describe, it, expect } from 'vitest';
import {
  describePhenotype,
  lookupRabbitVariety,
  parseGenotype,
  predictHiddenRecessivePossibilities,
  predictOffspringColors,
  searchRabbitVarieties,
  analyzePedigree,
  buildPedigreeTree,
  formatRabbitAge,
  formatWeight,
  lbsOzToGrams,
  RABBIT_VARIETY_CATALOG,
  type Rabbit,
} from './index.js';

function makeRabbit(overrides: Partial<Rabbit> & { id: string; name: string }): Rabbit {
  return {
    userId: 'u1',
    species: 'rabbit',
    prefix: '',
    breederName: '',
    tattoo: overrides.id,
    registrationNumber: '',
    gcNumber: '',
    sex: 'buck',
    breed: 'Holland Lop',
    variety: 'Black Tort',
    genotype: '',
    dob: null,
    acquiredDate: null,
    weightGrams: 1800,
    cage: 'A1',
    status: 'active',
    origin: 'born_here',
    sireId: null,
    damId: null,
    litterId: null,
    priceCents: null,
    isPublicForSale: false,
    isPedigreePublic: true,
    photoUrl: null,
    notes: '',
    shareToken: `tok-${overrides.id}`,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  };
}

describe('Rabbit Coat Genetics Engine', () => {
  it('identifies classic coat phenotypes', () => {
    expect(describePhenotype(parseGenotype('aa BB CC DD ee'))).toBe('Black Tortoiseshell');
    expect(describePhenotype(parseGenotype('AA BB CC DD EE'))).toBe('Chestnut Agouti / Castor');
    expect(describePhenotype(parseGenotype('aa BB CC dd EE Enen'))).toBe('Broken Blue');
    expect(describePhenotype(parseGenotype('aa bb cc dd ee'))).toBe('Ruby-Eyed White (REW)');
    expect(describePhenotype(parseGenotype('AA BB CC DD EE vv'))).toBe('Blue-Eyed White (BEW)');
  });

  it('predicts Punnett square probabilities accurately', () => {
    // Two Black Tort carriers of dilute (Dd) -> 75% Black Tort, 25% Blue Tort
    const outcomes = predictOffspringColors('aa BB CC Dd ee', 'aa BB CC Dd ee');
    const blackTort = outcomes.find((o) => o.phenotype === 'Black Tortoiseshell');
    const blueTort = outcomes.find((o) => o.phenotype === 'Blue Tortoiseshell');
    expect(blackTort?.probability).toBe(75);
    expect(blueTort?.probability).toBe(25);
  });

  it('matches recognized varieties (including Broken/Charlie & aliases) to standard genotypes and flags unknown colors', () => {
    expect(lookupRabbitVariety('Black Tort')?.genotype).toBe('aa B_ C_ D_ ee');
    expect(lookupRabbitVariety('Broken Black Tort')?.genotype).toBe('aa B_ C_ D_ ee Enen');
    expect(lookupRabbitVariety('Charlie Blue Otter')?.genotype).toBe('at_ B_ C_ dd E_ EnEn');
    expect(lookupRabbitVariety('REW')?.genotype).toBe('__ __ cc __ __');
    expect(lookupRabbitVariety('Castor')?.genotype).toBe('A_ B_ C_ D_ E_');

    // Unknown / developing colors return null so UI requires explicit genotype entry
    expect(lookupRabbitVariety('Developing Velvet Pearl')).toBeNull();
    expect(lookupRabbitVariety('Unknown Kit Color')).toBeNull();

    // Dropdown search supports Broken prefix filtering
    const brokenTorts = searchRabbitVarieties('broken tort');
    expect(brokenTorts.some((e) => e.name === 'Broken Black Tort' && e.genotype === 'aa B_ C_ D_ ee Enen')).toBe(true);
    expect(brokenTorts.some((e) => e.name === 'Broken Blue Tort' && e.genotype === 'aa B_ C_ dd ee Enen')).toBe(true);
  });
});

describe('Pedigree Tree & Wright COI Calculator', () => {
  it('computes 0% COI for unrelated parents and 25% COI for full siblings', () => {
    const gSire = makeRabbit({ id: 'gs', name: 'Grand Sire', sex: 'buck' });
    const gDam = makeRabbit({ id: 'gd', name: 'Grand Dam', sex: 'doe' });
    const sire = makeRabbit({ id: 's', name: 'Sire', sex: 'buck', sireId: 'gs', damId: 'gd' });
    const dam = makeRabbit({ id: 'd', name: 'Dam', sex: 'doe', sireId: 'gs', damId: 'gd' });
    const kit = makeRabbit({ id: 'k', name: 'Kit', sex: 'doe', sireId: 's', damId: 'd' });

    const map = new Map<string, Rabbit>([gSire, gDam, sire, dam, kit].map((r) => [r.id, r]));

    // Unrelated sire & dam
    expect(analyzePedigree('gs', 'gd', map).coiPercent).toBe(0);

    // Full-sibling mating => Wright COI = (0.5)^3 + (0.5)^3 = 0.25 (25%)
    const siblingAnalysis = analyzePedigree('s', 'd', map);
    expect(siblingAnalysis.coiPercent).toBe(25);
    expect(siblingAnalysis.commonAncestors).toHaveLength(2);

    const tree = buildPedigreeTree('k', map, 4);
    expect(tree?.sire?.sire?.id).toBe('gs');
    expect(tree?.dam?.dam?.id).toBe('gd');
  });
});

describe('Weight utilities', () => {
  it('converts lbs/oz to grams and formats back cleanly', () => {
    const grams = lbsOzToGrams(4, 8);
    expect(formatWeight(grams, 'lbs_oz')).toBe('4 lb 8 oz');
    expect(formatWeight(grams, 'lbs')).toBe('4.50 lbs');
  });
});

describe('formatRabbitAge', () => {
  const ref = new Date(2026, 11, 6); // Dec 6, 2026

  it('shows months and days when under 1 year old', () => {
    expect(formatRabbitAge('2026-05-04', ref)).toBe('7 months and 2 days');
    expect(formatRabbitAge('2026-05-06', ref)).toBe('7 months');
    expect(formatRabbitAge('2026-11-05', ref)).toBe('1 month and 1 day');
    expect(formatRabbitAge('2026-11-24', ref)).toBe('12 days');
    expect(formatRabbitAge('2026-12-06', ref)).toBe('Newborn');
  });

  it('shows years and months only (no days) once 1 year or older', () => {
    expect(formatRabbitAge('2025-08-05', ref)).toBe('1 year and 4 months');
    expect(formatRabbitAge('2025-12-06', ref)).toBe('1 year');
    expect(formatRabbitAge('2024-11-01', ref)).toBe('2 years and 1 month');
    expect(formatRabbitAge('2024-12-02', ref)).toBe('2 years');
  });
});

describe('ARBA recognized variety catalog & genotype sync', () => {
  it('covers breed-specific ARBA varieties with accurate synced genotypes', () => {
    expect(RABBIT_VARIETY_CATALOG.length).toBeGreaterThanOrEqual(110);
    expect(lookupRabbitVariety('Castor')?.genotype).toBe('A_ B_ C_ D_ E_');
    expect(lookupRabbitVariety('Copper')?.genotype).toBe('A_ B_ C_ D_ E_');
    expect(lookupRabbitVariety('Sandy')?.genotype).toBe('A_ B_ C_ D_ E_');
    expect(lookupRabbitVariety('Light Gray')?.genotype).toBe('A_ B_ C_ D_ E_');
    expect(lookupRabbitVariety('Steel Gray')?.genotype).toBe('A_ B_ C_ D_ Es_');
    expect(lookupRabbitVariety('Californian')?.genotype).toBe('aa B_ ch_ D_ E_');
    expect(lookupRabbitVariety('Black Tan')?.genotype).toBe('atat B_ C_ D_ E_');
    expect(lookupRabbitVariety("Champagne d'Argent")?.genotype).toBe('aa B_ C_ D_ E_');
    expect(lookupRabbitVariety("Creme d'Argent")?.genotype).toBe('A_ B_ C_ D_ ee');
    expect(lookupRabbitVariety('Argente Brun')?.genotype).toBe('aa bb C_ D_ E_');
    expect(lookupRabbitVariety('Gray Dutch')?.genotype).toBe('A_ B_ C_ D_ E_');
    expect(lookupRabbitVariety('Gold English Spot')?.genotype).toBe('A_ B_ C_ D_ ee Enen');
    expect(lookupRabbitVariety('Black Band (Hotot)')?.genotype).toBe('aa B_ C_ D_ E_ EnEn');
    expect(lookupRabbitVariety('Black Rhinelander')?.genotype).toBe('A_ B_ C_ D_ ej_ Enen');
    expect(lookupRabbitVariety('Broken Castor')?.genotype).toBe('A_ B_ C_ D_ E_ Enen');
    expect(lookupRabbitVariety('Charlie Black')?.genotype).toBe('aa B_ C_ D_ E_ EnEn');
  });

  it('preserves unknown _ alleles in offspring genotypes and surfaces hidden recessive possibilities', () => {
    // Fawn (A_ B_ C_ dd ee) x Black (aa B_ C_ D_ E_)
    const guaranteed = predictOffspringColors('A_ B_ C_ dd ee', 'aa B_ C_ D_ E_');
    expect(guaranteed).toHaveLength(1);
    expect(guaranteed[0].genotypeSummary).toBe('Aa B_ C_ Dd Ee');
    expect(guaranteed[0].carrierNotes).toContain('Self (a)');
    expect(guaranteed[0].carrierNotes).toContain('Blue/Dilute (d)');
    expect(guaranteed[0].carrierNotes).toContain('Non-Extension (e)');

    const hidden = predictHiddenRecessivePossibilities('A_ B_ C_ dd ee', 'aa B_ C_ D_ E_');
    const names = hidden.map((h) => h.phenotype);
    expect(names).toContain('Black');
    expect(names).toContain('Opal');
    expect(names).toContain('Orange / Red');
    expect(names).toContain('Blue');
    expect(names).toContain('Black Tortoiseshell');
  });
});
