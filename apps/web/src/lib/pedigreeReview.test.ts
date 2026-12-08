import { createEmptyDraft } from '@rabbittree/shared';
import { describe, expect, it } from 'vitest';
import { collectPedigreeReview, pendingPedigreeReview, reviewKey } from './pedigreeReview';

function family() {
  return {
    ...createEmptyDraft('unknown'), name: 'Healthy Rabbit', tattoo: 'ROOT-1', dob: '2025-02-12',
    sire: { ...createEmptyDraft('buck'), name: 'Smudged Buck', tattoo: 'S-02', dob: '2025-02-30' },
    dam: { ...createEmptyDraft('doe'), name: 'Healthy Doe', tattoo: 'D-03', dob: '2024-04-29' },
  };
}

describe('pedigree OCR field review', () => {
  it('flags only the affected cards and uses actual word confidence on unique fields', () => {
    const issues = collectPedigreeReview(family(), {
      text: '', uncertainWords: ['Healthy', 'Smudged'],
      cells: [
        { position: 'root', text: 'Name: Healthy Rabbit\nTattoo: ROOT-1' },
        { position: 'S', text: 'Smudged Buck\nTattoo: S-02\nDOB: 2025-02-30' },
        { position: 'D', text: 'Healthy Doe\nTattoo: D-?03', uncertainWords: ['D-03'] },
      ],
    });
    expect(issues.map(reviewKey).sort()).toEqual(['D.tattoo', 'S.dob', 'S.name']);
    expect(issues.find((item) => reviewKey(item) === 'S.name')?.reason).toContain('low confidence');
    expect(issues.find((item) => reviewKey(item) === 'S.dob')?.invalid).toBe(true);
  });

  it('requires a correction for invalid dates but lets the breeder confirm uncertain readings', () => {
    const pedigree = family();
    const issues = collectPedigreeReview(pedigree, { text: '', uncertainWords: ['Smudged'] });
    const reviewed = { 'S.name': 'Smudged Buck', 'S.dob': '2025-02-30' };
    expect(pendingPedigreeReview(pedigree, issues, reviewed).map(reviewKey)).toEqual(['S.dob']);
    pedigree.sire.dob = '2025-02-28';
    expect(pendingPedigreeReview(pedigree, issues, reviewed)).toEqual([]);
  });

  it('reviews discarded source labels but does not infer confidence from digital files', () => {
    const pedigree = family();
    const sire = { ...pedigree.sire, dob: null, tattoo: 'B' };
    const issues = collectPedigreeReview({ ...pedigree, sire }, {
      text: 'Name: Healthy Rabbit\nSire: Smudged Buck\nTattoo: B?42\nDOB: unreadable\nDam: Healthy Doe',
    });
    expect(issues.map(reviewKey)).toEqual(['S.tattoo', 'S.dob']);
    expect(issues.every((item) => !item.reason.includes('low confidence'))).toBe(true);
  });
});
