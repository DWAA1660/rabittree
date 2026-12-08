import { expect, it } from 'vitest';
import { buildCageSections, cageCardSelectionForQuery, cageCardSheets, cageSectionKey, filterCageCards, UNASSIGNED_CAGE_SECTION } from './cageCardSelection';

const rabbits = [
  { id:'a', name:'Amber', prefix:'Fixture', tattoo:'X1', cage:' A-1 ', species:'rabbit', breed:'Mini Rex' },
  { id:'b', name:'Berry', prefix:'Fixture', tattoo:'X2', cage:'A-2', species:'cavy', breed:'American' },
  { id:'c', name:'Clover', prefix:'Fixture', tattoo:'B2', cage:'West-2', species:'rabbit', breed:'Mini Rex' },
  { id:'d', name:'Dandelion', prefix:'Fixture', tattoo:'Z2', cage:'Unknown', species:'rabbit', breed:'Mini Rex' },
] as const;

it('uses actual barn sections and matches case-insensitive text across herd fields', () => {
  const index = buildCageSections([
    { code:'a-1', section:'North' }, { code:'a-2', section:'North' }, { code:'West-2', section:'West' },
  ]);
  expect(filterCageCards([...rabbits], { section:cageSectionKey('North'), query:'mini x1', species:'rabbit' }, index.byCage)
    .map(r => r.id)).toEqual(['a']);
  expect(filterCageCards([...rabbits], { section:cageSectionKey('North'), query:'', species:'' }, index.byCage)
    .map(r => r.id)).toEqual(['a','b']);
  expect(filterCageCards([...rabbits], { section:UNASSIGNED_CAGE_SECTION, query:'', species:'' }, index.byCage)
    .map(r => r.id)).toEqual(['d']);
});

it('preselects only owned eligible animals when a handoff explicitly supplies IDs', () => {
  expect([...cageCardSelectionForQuery([...rabbits], '?animal=c&animal=a&animal=other&animal=a')]).toEqual(['a','c']);
  expect([...cageCardSelectionForQuery([...rabbits], '?animal=other&animal=')]).toEqual([]);
  expect([...cageCardSelectionForQuery([...rabbits], '?from=barn')]).toEqual(['a','b','c','d']);
});

it('never inserts empty or duplicate print sheets', () => {
  expect(cageCardSheets([])).toEqual([]);
  expect(cageCardSheets(['a','b','c','d'])).toEqual([['a','b','c','d']]);
  expect(cageCardSheets(['a','b','c','d','e'])).toEqual([['a','b','c','d'], ['e']]);
});
