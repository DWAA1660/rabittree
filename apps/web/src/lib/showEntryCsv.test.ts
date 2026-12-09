import { expect, test } from 'vitest';
import { showEntryCsv, type ShowCsvEntry } from './showEntryCsv';

test('private show CSV uses the selected show only, with readable placeholders and quoted text', () => {
  const base: ShowCsvEntry = {
    showId: 'current', prefix: '', rabbitName: 'Fixture, Oak', tattoo: '', breed: '', variety: '',
    sex: 'buck', species: 'rabbit', weightGrams: 900, entryClass: '', notes: 'Line one, "quoted"\nline two',
  };
  const csv = showEntryCsv([base, { ...base, showId: 'other', rabbitName: 'Never export' },
    { ...base, rabbitName: 'Second', notes: ' =2+2' }], 'current', undefined);
  expect(csv).toContain('"1","Fixture, Oak","—","—","—"');
  expect(csv).toContain(',"—","Line one, ""quoted""\nline two"');
  expect(csv).toContain('"2","Second"');
  expect(csv).toContain('"\' =2+2"');
  expect(csv).not.toContain('Never export');
});
