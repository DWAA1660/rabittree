import { formatSexLabel, formatWeight, type ShowEntryItem } from '@rabbittree/shared';

export type ShowCsvEntry = Pick<ShowEntryItem, 'showId' | 'prefix' | 'rabbitName' | 'tattoo' | 'breed' |
  'variety' | 'sex' | 'species' | 'weightGrams' | 'entryClass' | 'notes'>;

function csvCell(value: string) {
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/u.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function showEntryCsv(entries: readonly ShowCsvEntry[], showId: string, unit: Parameters<typeof formatWeight>[1]) {
  const rows = entries.filter((entry) => entry.showId === showId);
  return [
    '#,Animal,Ear # / Tag,Breed,Variety / Color,Sex,Weight,Class,Notes',
    ...rows.map((e, index) => [
      String(index + 1), [e.prefix, e.rabbitName].filter(Boolean).join(' '), e.tattoo || '—',
      e.breed || '—', e.variety || '—', formatSexLabel(e.sex, e.species), formatWeight(e.weightGrams, unit),
      e.entryClass || '—', e.notes || '',
    ].map(csvCell).join(',')),
  ].join('\r\n') + '\r\n';
}
