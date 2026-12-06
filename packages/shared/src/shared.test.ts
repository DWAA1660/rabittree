import { describe, it, expect } from 'vitest';
import {
  describePhenotype,
  parseGenotype,
  predictOffspringColors,
  analyzePedigree,
  buildPedigreeTree,
  formatWeight,
  lbsOzToGrams,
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
