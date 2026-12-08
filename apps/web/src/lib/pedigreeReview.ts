import type { OcrRabbitDraft } from '@rabbittree/shared';

export type ReviewField = 'name' | 'tattoo' | 'dob';
export interface PedigreeReviewItem {
  position: string;
  field: ReviewField;
  value: string;
  reason: string;
  invalid?: boolean;
}

export interface PedigreeReviewEvidence {
  text: string;
  cells?: Array<{ position: string; text: string; uncertainWords?: string[] }>;
  uncertainWords?: string[];
}

export const reviewFieldLabels: Record<ReviewField, string> = {
  name: 'Rabbit name',
  tattoo: 'Ear tattoo',
  dob: 'Date of birth',
};

export const reviewKey = ({ position, field }: Pick<PedigreeReviewItem, 'position' | 'field'>) => `${position}.${field}`;
const validTattoo = /^[\p{L}\p{N}][\p{L}\p{N}/-]{0,18}$/u;
const ignoredPlaceholder = /^(?:unknown|not available|n\/?a|none|[-–—]+)$/i;
const normalized = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function invalidBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return true;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value || value > new Date().toISOString().slice(0, 10);
}

function labeledSource(text: string): Map<string, string> {
  const result = new Map<string, string>();
  let position = 'root';
  for (const line of text.split(/\r?\n/)) {
    const heading = /^\s*(Sire|Dam|[SD]{1,3})\s*:\s*(.*)$/i.exec(line);
    if (heading) {
      position = heading[1].toLowerCase() === 'sire' ? 'S' : heading[1].toLowerCase() === 'dam' ? 'D' : heading[1].toUpperCase();
      result.set(position, `Name: ${heading[2]}\n`);
    } else {
      result.set(position, (result.get(position) || '') + line + '\n');
    }
  }
  return result;
}

export function collectPedigreeReview(draft: OcrRabbitDraft, evidence?: PedigreeReviewEvidence): PedigreeReviewItem[] {
  const source = evidence?.cells?.length
    ? new Map(evidence.cells.map((cell) => [cell.position, cell.text])) : labeledSource(evidence?.text || '');
  const cellConfidence = new Map(evidence?.cells?.map((cell) => [cell.position, cell.uncertainWords]));
  const allWords = new Set(evidence?.uncertainWords?.map(normalized).filter(Boolean));
  // Whole-page word confidence has no direct card coordinates after parsing. Only flag a value
  // when the same low-confidence token belongs to a unique field across the extracted pedigree.
  const tokenOwners = new Map<string, Set<string>>();
  function track(node: OcrRabbitDraft | null, position: string) {
    if (!node) return;
    for (const field of Object.keys(reviewFieldLabels) as ReviewField[]) {
      for (const word of (node[field] || '').split(/\s+/)) {
        const token = normalized(word);
        if (!token) continue;
        const owners = tokenOwners.get(token) || new Set<string>();
        owners.add(reviewKey({ position, field }));
        tokenOwners.set(token, owners);
      }
    }
    const branch = position === 'root' ? '' : position;
    track(node.sire, `${branch}S`);
    track(node.dam, `${branch}D`);
  }
  track(draft, 'root');

  const result = new Map<string, PedigreeReviewItem>();
  function visit(node: OcrRabbitDraft | null, position: string) {
    if (!node) return;
    const record = (field: ReviewField, reason: string, invalid = false) => {
      const item = { position, field, value: node[field] || '', reason, invalid };
      const key = reviewKey(item);
      if (invalid || !result.has(key)) result.set(key, item);
    };
    const text = source.get(position) || '';
    const firstValue = (pattern: RegExp) => pattern.exec(text)?.[1].trim() || '';
    const tattooRead = firstValue(/(?:^|\n)\s*(?:ear\s*(?:no\.?|num\.?|id|#)|tattoo|tat\.?|id\s*#)[ \t]*[:#-]?[ \t]*([^\n|]+?)(?=\s{2,}|\r?$|[|])/im);
    const dobRead = firstValue(/(?:^|\n)\s*(?:dob|birth date|date of birth|born)[ \t]*[:#-]?[ \t]*([^\n|]+?)(?=\s{2,}|\r?$|[|])/im);
    const name = (node.name || '').trim();
    const tattoo = (node.tattoo || '').trim();
    if (position !== 'root' && !name && (node.tattoo || node.sire || node.dam)) {
      record('name', 'This ancestor has details but no name. Enter a name or clear the ancestor slot.', true);
    } else if (name && (ignoredPlaceholder.test(name) || !/\p{L}/u.test(name))) {
      record('name', 'Check that this is the rabbit’s name and not a placeholder or ID.');
    }
    if (tattoo && !validTattoo.test(tattoo)) {
      record('tattoo', 'Check the ear tattoo for extra characters or a broken label.');
    } else if (tattooRead && !ignoredPlaceholder.test(tattooRead) && (!validTattoo.test(tattooRead) || normalized(tattooRead) !== normalized(tattoo))) {
      record('tattoo', 'The tattoo printed on the source may be missing or partly read.');
    }
    if (node.dob && invalidBirthDate(node.dob)) {
      record('dob', 'Enter a valid birth date that is not in the future, or leave it blank.', true);
    } else if (!node.dob && dobRead && !ignoredPlaceholder.test(dobRead)) {
      record('dob', 'The source has a birth date that could not be read. Enter it or keep the field blank.');
    }
    const scopedWords = new Set(cellConfidence.get(position)?.map(normalized).filter(Boolean));
    for (const field of Object.keys(reviewFieldLabels) as ReviewField[]) {
      const tokens = (node[field] || '').split(/\s+/).map(normalized).filter(Boolean);
      if (tokens.some((token) => scopedWords.has(token) || (allWords.has(token) && tokenOwners.get(token)?.size === 1))) {
        record(field, 'One or more characters were read with low confidence. Check this value against the source.');
      }
    }
    const branch = position === 'root' ? '' : position;
    visit(node.sire, `${branch}S`);
    visit(node.dam, `${branch}D`);
  }
  visit(draft, 'root');
  return [...result.values()];
}

/** Keep checks on the original OCR value until edited or explicitly reviewed, and validate live edits. */
export function pendingPedigreeReview(
  draft: OcrRabbitDraft,
  scanned: PedigreeReviewItem[],
  reviewed: Record<string, string>,
): PedigreeReviewItem[] {
  const result = new Map<string, PedigreeReviewItem>();
  for (const original of scanned) {
    let node: OcrRabbitDraft | null = draft;
    for (const direction of original.position === 'root' ? '' : original.position) {
      node = node ? direction === 'S' ? node.sire : node.dam : null;
    }
    if (node && (node[original.field] || '') === original.value) result.set(reviewKey(original), original);
  }
  for (const current of collectPedigreeReview(draft)) {
    if (!result.has(reviewKey(current)) || current.invalid) result.set(reviewKey(current), current);
  }
  return [...result.values()].filter((item) => item.invalid || reviewed[reviewKey(item)] !== item.value);
}
