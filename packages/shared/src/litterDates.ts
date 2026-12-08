export const LITTER_DATE_FIELDS = ['bredDate', 'palpationDate', 'expectedDueDate', 'kindleDate', 'weanDate'] as const;
export type LitterDateField = typeof LITTER_DATE_FIELDS[number];
export type LitterDates = Partial<Record<LitterDateField, string | null>>;
export const LITTER_DATE_LABELS: Record<LitterDateField, string> = {
  bredDate: 'Breeding date',
  palpationDate: 'Palpation date',
  expectedDueDate: 'Expected due date',
  kindleDate: 'Kindling date',
  weanDate: 'Weaning date',
};

function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const instant = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}

export function checkLitterDates(dates: LitterDates) {
  const invalid: Partial<Record<LitterDateField, string>> = {};
  const contradictions: Partial<Record<LitterDateField, string>> = {};
  for (const field of LITTER_DATE_FIELDS) {
    const date = dates[field];
    if ((field === 'bredDate' && !date) || (date && !validCalendarDate(date))) {
      invalid[field] = `Enter a valid ${LITTER_DATE_LABELS[field].toLowerCase()}.`;
    }
  }
  const order = (earlier: LitterDateField, later: LitterDateField, message: string) => {
    const first = dates[earlier], second = dates[later];
    if (!invalid[earlier] && !invalid[later] && first && second && first > second && !contradictions[later]) {
      contradictions[later] = message;
    }
  };
  order('bredDate', 'palpationDate', 'Palpation cannot be before breeding.');
  order('bredDate', 'expectedDueDate', 'The expected due date cannot be before breeding.');
  order('bredDate', 'kindleDate', 'Kindling cannot be before breeding.');
  order('palpationDate', 'kindleDate', 'Kindling cannot be before palpation.');
  order('bredDate', 'weanDate', 'Weaning cannot be before breeding.');
  order('palpationDate', 'weanDate', 'Weaning cannot be before palpation.');
  order('kindleDate', 'weanDate', 'Weaning cannot be before kindling.');
  return { invalid, contradictions };
}
