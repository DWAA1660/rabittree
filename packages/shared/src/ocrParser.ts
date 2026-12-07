import { ARBA_BREEDS, lbsOzToGrams } from './constants.js';
import type { Sex } from './types.js';

export interface OcrLineInput {
  text: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrPedigreeCell {
  position: string;
  text: string;
}

export interface OcrRabbitDraft {
  prefix: string;
  name: string;
  breederName: string;
  tattoo: string;
  registrationNumber: string;
  gcNumber: string;
  sex: Sex;
  breed: string;
  variety: string;
  genotype: string;
  dob: string | null;
  weightGrams: number | null;
  cage: string;
  notes: string;
  sire: OcrRabbitDraft | null;
  dam: OcrRabbitDraft | null;
}

export interface OcrParseResult {
  pedigree: OcrRabbitDraft;
  detectedMode: 'boxed_pedigree' | 'spatial_pedigree' | 'labeled_pedigree' | 'structured_file' | 'single_card';
  ancestorsFound: number;
  warnings: string[];
}

const COMMON_VARIETIES = [
  'Broken Black Tort',
  'Broken Blue Tort',
  'Broken Chocolate Tort',
  'Broken Lilac Tort',
  'Black Tortoiseshell',
  'Blue Tortoiseshell',
  'Chocolate Tortoiseshell',
  'Lilac Tortoiseshell',
  'Black Silver Marten',
  'Blue Silver Marten',
  'Chocolate Silver Marten',
  'Lilac Silver Marten',
  'Gold-Tipped Steel',
  'Silver-Tipped Steel',
  'Broken Sable Point',
  'Broken Chestnut',
  'Broken Chinchilla',
  'Broken Chocolate',
  'Broken Lilac',
  'Broken Black',
  'Broken Blue',
  'Broken Orange',
  'Broken Fawn',
  'Broken Cream',
  'Broken Opal',
  'Broken Castor',
  'Broken Red',
  'Broken Tort',
  'Black Tort',
  'Blue Tort',
  'Chocolate Tort',
  'Lilac Tort',
  'Chestnut Agouti',
  'Chocolate Agouti',
  'Ruby-Eyed White',
  'Red-Eyed White',
  'Blue-Eyed White',
  'Pointed White',
  'Siamese Sable',
  'Sable Point',
  'Sable Marten',
  'Smoke Pearl',
  'Silver Marten',
  'Chocolate Otter',
  'Lilac Otter',
  'Black Otter',
  'Blue Otter',
  'Blue Steel',
  'Black Steel',
  'Chinchilla',
  'Californian',
  'Himalayan',
  'Harlequin',
  'Tricolor',
  'Chestnut',
  'Castor',
  'Copper',
  'Opal',
  'Lynx',
  'Orange',
  'Fawn',
  'Light Gray',
  'Steel Gray',
  'Sandy',
  'Cream',
  'Frosty',
  'Squirrel',
  'Magpie',
  'Steel',
  'Seal',
  'Black',
  'Blue',
  'Chocolate',
  'Lilac',
  'White',
  'Red',
  'REW',
  'BEW',
  'Tort',
];

export function createEmptyDraft(sex: Sex = 'unknown'): OcrRabbitDraft {
  return {
    prefix: '',
    name: '',
    breederName: '',
    tattoo: '',
    registrationNumber: '',
    gcNumber: '',
    sex,
    breed: '',
    variety: '',
    genotype: '',
    dob: null,
    weightGrams: null,
    cage: '',
    notes: '',
    sire: null,
    dam: null,
  };
}

export function parseDateString(text: string): string | null {
  // YYYY-MM-DD or YYYY/MM/DD
  const iso = text.match(/\b(19\d{2}|20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  // MM/DD/YYYY or MM-DD-YY
  const mdy = text.match(/\b(0?[1-9]|1[0-2])[/.-](0?[1-9]|[12]\d|3[01])[/.-](\d{2,4})\b/);
  if (mdy) {
    let year = Number(mdy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (year >= 1980 && year <= 2099) {
      return `${year}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
    }
  }
  // Month DD, YYYY or DD Month YYYY
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const named = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(19\d{2}|20\d{2})\b/i);
  if (named) {
    const m = months[named[1].toLowerCase().slice(0, 3)];
    return `${named[3]}-${m}-${named[2].padStart(2, '0')}`;
  }
  const dmyNamed = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+(19\d{2}|20\d{2})\b/i);
  if (dmyNamed) {
    const m = months[dmyNamed[2].toLowerCase().slice(0, 3)];
    return `${dmyNamed[3]}-${m}-${dmyNamed[1].padStart(2, '0')}`;
  }
  return null;
}

export function parseWeightGrams(text: string): number | null {
  // e.g. "3 lb 12 oz", "3# 12oz", "3#12", "3lbs. 8 oz."
  const lbsOz = text.match(/\b(\d{1,2})\s*(?:lbs?\.?|#|pounds?)\s*(\d{1,2}(?:\.\d+)?)\s*(?:oz\.?|ounces?)?\b/i);
  if (lbsOz) {
    const lbs = Number(lbsOz[1]);
    const oz = Number(lbsOz[2]);
    if (lbs < 30 && oz < 16) return lbsOzToGrams(lbs, oz);
  }
  // Classic ARBA paper notation after Wt/Weight label: "Wt: 3-12" or "Weight: 4-08"
  const dashLbsOz = text.match(/(?:wt\.?|weight)\s*[:#-]?\s*(\d{1,2})\s*[-–]\s*(\d{1,2}(?:\.\d+)?)\b/i);
  if (dashLbsOz) {
    const lbs = Number(dashLbsOz[1]);
    const oz = Number(dashLbsOz[2]);
    if (lbs > 0 && lbs < 30 && oz < 16) return lbsOzToGrams(lbs, oz);
  }
  // Decimal lbs e.g. "4.25 lbs", "4.5#", "3 #", "2 #"
  const decLbs = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:(?:lbs?\.?|pounds?)\b|#(?![A-Za-z0-9]))/i);
  if (decLbs) {
    const val = Number(decLbs[1]);
    if (val > 0 && val < 35) return Math.round(val * 453.59237);
  }
  // Kilograms e.g. "1.85 kg"
  const kg = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*kg\b/i);
  if (kg) {
    const val = Number(kg[1]);
    if (val > 0 && val < 20) return Math.round(val * 1000);
  }
  // Grams e.g. "1750 g"
  const g = text.match(/\b(\d{3,5})\s*(?:g|grams?)\b/i);
  if (g) {
    const val = Number(g[1]);
    if (val >= 50 && val <= 15000) return Math.round(val);
  }
  return null;
}

function detectBreed(text: string): string {
  const lower = text.toLowerCase();
  const sorted = [...ARBA_BREEDS].sort((a, b) => b.length - a.length);
  for (const breed of sorted) {
    if (breed === 'Mixed / Meat Cross') continue;
    const escaped = breed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return breed;
    }
  }
  // Common abbreviations used on paper pedigrees
  if (/\bNZW\b/.test(text) || /\bNZR\b/.test(text) || /\bNZB\b/.test(text)) return 'New Zealand';
  if (/\bHL\b/.test(text) && /\blop\b/i.test(text)) return 'Holland Lop';
  if (/\bND\b/.test(text) && /\bdwarf\b/i.test(text)) return 'Netherland Dwarf';
  if (/\bMR\b/.test(text) && /\brex\b/i.test(text)) return 'Mini Rex';
  return '';
}

function detectVariety(text: string): string {
  const labeled = text.match(/(?:variety|var\.?|color|colour)\s*[:#-]?\s*([A-Za-z][A-Za-z0-9\s\-/']{1,38})/i);
  if (labeled) {
    const cleaned = labeled[1]
      .split(/\b(?:ear|tattoo|tat|dob|born|wt|weight|reg|gc|sex|breed|cage|gen|genotype|sire|dam|breeder|legs)\b/i)[0]
      .trim()
      .replace(/[|,;•]+$/, '');
    if (cleaned.length >= 2) return cleaned;
  }

  for (const v of COMMON_VARIETIES) {
    const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(text)) {
      return v;
    }
  }
  return '';
}

function detectBreederName(text: string): string {
  const labeled = text.match(/(?:original\s+breeder|breeder|bred\s+by|raised\s+by|rabbitry)\s*[:#.-][ \t]*([^\n|;]{2,80})/i);
  if (labeled) {
    const cleaned = labeled[1]
      .split(/\b(?:ear|tattoo|dob|born|wt|weight|reg|gc|sex|breed|variety|color|cage|phone|email|arba)\b/i)[0]
      .trim()
      .replace(/[|,;•]+$/, '');
    if (cleaned.length >= 2) return cleaned.slice(0, 100);
  }

  // Evans Software Rabbit Register V15 header: "<Rabbitry Name>\n<Breed> Pedigree"
  const lines = text.replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = 1; i < Math.min(lines.length, 8); i++) {
    if (/\bpedigree\s*$/i.test(lines[i]) && detectBreed(lines[i])) {
      const prev = lines[i - 1];
      if (
        prev.length >= 3 &&
        prev.length <= 70 &&
        !/^(?:official|certificate|arba|ear|tattoo|reg|gc|dob|weight|sex|printed|generated)\b/i.test(prev) &&
        !/^[A-Z0-9\-]{1,10}$/.test(prev)
      ) {
        // Strip leading all-caps tattoo token if OCR merged top-left ear # with centered title ("DRAW High Country Rabbits")
        const cleaned = prev.replace(/^[A-Z0-9]{2,10}\s+(?=[A-Z][a-z])/, '').trim();
        if (cleaned.length >= 3) return cleaned;
      }
    }
  }
  return '';
}

function detectGenotype(text: string): string {
  const explicit = text.match(/(?:genotype|genetics?|geno)\s*[:#-]?\s*([A-Za-z_\s]{6,44})/i);
  if (explicit) {
    const tokens = explicit[1]
      .trim()
      .split(/\s+/)
      .filter((t) => /^(?:A|at|a|B|b|C|cchd|cchl|ch|c|D|d|Es|ej|E|e|En|en|V|v|_){2,5}$/.test(t));
    if (tokens.length >= 3) return tokens.join(' ');
  }
  const free = text.match(
    /\b((?:A|at|a|_){2}\s+[Bb_]{2}\s+(?:C|cchd|cchl|ch|c|_){2,5}\s+[Dd_]{2}\s+(?:Es|ej|E|e|_){2,3}(?:\s+(?:En|en|_){2,4})?(?:\s+[Vv_]{2})?)\b/
  );
  return free ? free[1].trim() : '';
}

function splitPrefixAndName(rawName: string): { prefix: string; name: string } {
  const cleaned = rawName
    .replace(/[‘’]/g, "'")
    .replace(/^(?:name|rabbit|subject|sire|dam|father|mother|grandsire|granddam|g-?sire|g-?dam|gg-?sire|gg-?dam|ss|sd|ds|dd|sss|ssd|sds|sdd|dss|dsd|dds|ddd)\b\s*[:#-]?\s*/i, '')
    .replace(/\b(?:ear\s*(?:no|#|num)?|tattoo|tat\.?|reg\.?\s*#|gc\s*#|wt\.?|weight|dob|born|color|variety|sex|breeder|legs)\b.*$/i, '')
    .replace(/[|•]+/g, ' ')
    .replace(/^\d{1,2}[.)]\s*/, '')
    .trim();

  if (!cleaned) return { prefix: '', name: '' };
  const poss = cleaned.match(/^([A-Za-z0-9&\-]+(?:'s)?)\s+(.+)$/);
  if (poss && poss[1].endsWith("'s")) {
    return { prefix: poss[1], name: poss[2].trim() };
  }
  return { prefix: '', name: cleaned.slice(0, 80) };
}

/**
 * Parse a single block of text (cage card, PDF cell, or ancestor box) into structured rabbit fields.
 */
export function parseRabbitBlock(blockText: string, defaultSex: Sex = 'unknown', inheritedBreed = ''): OcrRabbitDraft {
  const draft = createEmptyDraft(defaultSex);
  const text = blockText.replace(/\r/g, '\n').trim();
  if (!text) return draft;

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Sex detection
  if (defaultSex === 'unknown') {
    const sexLabel = text.match(/\b(?:sex|gender)\s*[:#-]?\s*(buck|doe|male|female|m|f)\b/i);
    if (sexLabel) {
      const s = sexLabel[1].toLowerCase();
      draft.sex = s === 'buck' || s === 'male' || s === 'm' ? 'buck' : 'doe';
    } else if (/♂/.test(text) || /\(B\)/.test(text)) {
      draft.sex = 'buck';
    } else if (/♀/.test(text) || /\(D\)/.test(text)) {
      draft.sex = 'doe';
    } else if (/\b(?:sr\.?\s*|jr\.?\s*)?buck\b/i.test(text) && !/\bdoe\b/i.test(text)) {
      draft.sex = 'buck';
    } else if (/\b(?:sr\.?\s*|jr\.?\s*)?doe\b/i.test(text) && !/\bbuck\b/i.test(text)) {
      draft.sex = 'doe';
    }
  }

  const FIELD_LABEL_STOPWORDS = /^(?:reg|registration|legs?|weight|wt|dob|born|ear|tattoo|tat|gc|sex|gender|breed|variety|color|colour|cage|hutch|pen|eligible|none|n\/a)$/i;

  // Tattoo / Ear # (horizontal whitespace only so an empty label never swallows the next line)
  const tattooMatch = text.match(/\b(?:ear\s*(?:no\.?|num\.?|id|#)|tattoo|tat\.?|id\s*#)[ \t]*[:#-]?[ \t]*([A-Za-z0-9][A-Za-z0-9\-/]{0,18})/i);
  if (tattooMatch && !FIELD_LABEL_STOPWORDS.test(tattooMatch[1].trim())) {
    draft.tattoo = tattooMatch[1].trim();
  }

  // ARBA Registration #
  const regMatch = text.match(/\b(?:arba\s*)?(?:reg(?:istration)?\.?\s*(?:no\.?|#)?)[ \t]*[:#-]?[ \t]*([A-Za-z0-9][A-Za-z0-9\-]{1,18})/i);
  if (regMatch && !FIELD_LABEL_STOPWORDS.test(regMatch[1].trim())) {
    draft.registrationNumber = regMatch[1].trim();
  }

  // Grand Champion #
  const gcMatch = text.match(/\b(?:grand\s*champ(?:ion)?\.?|g\.?c\.?)[ \t]*(?:no\.?|#)?[ \t]*[:#-]?[ \t]*([A-Za-z0-9][A-Za-z0-9\-]{1,18})/i);
  if (gcMatch && !FIELD_LABEL_STOPWORDS.test(gcMatch[1].trim())) {
    draft.gcNumber = gcMatch[1].trim();
  }

  // Cage # (word-bounded so "PENDING" does not match "pen")
  const cageMatch = text.match(/\b(?:cage|hutch|pen)\b[ \t]*(?:no\.?|#)?[ \t]*[:#-]?[ \t]*([A-Za-z0-9][A-Za-z0-9\-]{0,12})/i);
  if (cageMatch && !FIELD_LABEL_STOPWORDS.test(cageMatch[1].trim())) {
    draft.cage = cageMatch[1].trim();
  }

  // Show legs
  const legsMatch = text.match(/\blegs\s*[:;.]?[ \t]*(\d{1,3})\b(?![\d?])/i);
  if (legsMatch) {
    draft.notes = `Show legs listed on pedigree: ${legsMatch[1]}`;
  }

  // Breeder, Breed, Variety, Genotype, DOB, Weight
  draft.breederName = detectBreederName(text);
  draft.breed = detectBreed(text) || inheritedBreed;
  draft.variety = detectVariety(text);
  draft.genotype = detectGenotype(text);
  draft.dob = parseDateString(text);
  draft.weightGrams = readPedigreeCellWeight(text)?.grams ?? parseWeightGrams(text);

  // Name detection: explicit label first, otherwise first clean non-metadata line
  const explicitName = text.match(/(?:^|\n)\s*(?:rabbit\s*)?name\s*[:#-]?\s*([^\n]+)/i);
  if (explicitName) {
    const split = splitPrefixAndName(explicitName[1]);
    draft.prefix = split.prefix;
    draft.name = split.name;
  } else {
    const skipLineRegex =
      /^(?:official|pedigree|certificate|rabbitry|arba|generated|issued|i\s+hereby|certify|signature|owner\s*:|sold\s+to\s*:|breeder\s*:|bred\s+by\s*:|raised\s+by\s*:|phone\s*:|email\s*:|website\s*:|http|www\.|breed\s*:|variety\s*:|var\.?\s*:|color\s*:|colour\s*:|dob\s*:|born\s*:|date\s*:|weight\s*:|wt\.?\s*:|ear\s*(?:no|#|id)|tattoo\s*:|tat\.?\s*:|reg\.?\s*#|reg\s*:|gc\s*#|gc\s*:|legs\s*:|cage\s*:|sex\s*:|gender\s*:|genotype\s*:|coi\s*:|parents|grandparents|great-?grandparents|subject|gen\s*\d)/i;
    const candidate = lines.find((line) => {
      if (line.length < 2) return false;
      if (skipLineRegex.test(line)) return false;
      if (/^[\d\s/.,:\-#]+$/.test(line)) return false;
      if (/^\d{1,2}\s*(?:lbs?|#|oz|kg|g)\b/i.test(line)) return false;
      return true;
    });
    if (candidate) {
      const split = splitPrefixAndName(candidate);
      draft.prefix = split.prefix;
      draft.name = split.name;
    }
  }

  return draft;
}

export function countDraftAncestors(node: OcrRabbitDraft | null): number {
  if (!node) return 0;
  let total = 0;
  for (const parent of [node.sire, node.dam]) {
    if (parent) total += Number(Boolean(parent.name || parent.tattoo)) + countDraftAncestors(parent);
  }
  return total;
}

function normalizeJsonNode(raw: any, defaultSex: Sex = 'unknown', inheritedBreed = ''): OcrRabbitDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || raw.rabbitName || '').trim();
  const tattoo = String(raw.tattoo || raw.earNumber || raw.ear || '').trim();
  const breed = String(raw.breed || inheritedBreed || '').trim();
  const draft: OcrRabbitDraft = {
    prefix: String(raw.prefix || '').trim(),
    name,
    breederName: String(raw.breederName || raw.breeder || raw.bredBy || '').trim(),
    tattoo,
    registrationNumber: String(raw.registrationNumber || raw.regNumber || raw.reg || '').trim(),
    gcNumber: String(raw.gcNumber || raw.gc || '').trim(),
    sex: raw.sex === 'buck' || raw.sex === 'doe' ? raw.sex : defaultSex,
    breed,
    variety: String(raw.variety || raw.color || '').trim(),
    genotype: String(raw.genotype || '').trim(),
    dob: raw.dob ? parseDateString(String(raw.dob)) || String(raw.dob) : null,
    weightGrams:
      typeof raw.weightGrams === 'number'
        ? raw.weightGrams
        : raw.weight
          ? parseWeightGrams(String(raw.weight))
          : null,
    cage: String(raw.cage || '').trim(),
    notes: String(raw.notes || '').trim(),
    sire: normalizeJsonNode(raw.sire || raw.father, 'buck', breed),
    dam: normalizeJsonNode(raw.dam || raw.mother, 'doe', breed),
  };
  if (!draft.name && !draft.tattoo && !draft.sire && !draft.dam) return null;
  return draft;
}

function tryStructuredJsonParse(rawText: string): OcrRabbitDraft | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const rootObj = Array.isArray(parsed) ? parsed[0] : parsed.pedigree || parsed.tree || parsed.rabbit || parsed;
    return normalizeJsonNode(rootObj, 'unknown', '');
  } catch {
    return null;
  }
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function tryCsvParse(rawText: string): OcrRabbitDraft | null {
  const lines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes('\t') ? '\t' : first.includes(',') ? ',' : '';
  if (!delimiter) return null;

  const headers = parseCsvLine(first, delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const hasNameCol = headers.some((h) => ['name', 'rabbitname', 'rabbit'].includes(h));
  if (!hasNameCol || headers.length < 3) return null;

  const idxOf = (...names: string[]) => headers.findIndex((h) => names.includes(h));
  const posIdx = idxOf('position', 'slot', 'relation', 'relationship', 'role');

  const rowToDraft = (cells: string[], defaultSex: Sex = 'unknown'): OcrRabbitDraft => {
    const get = (...names: string[]) => {
      const i = idxOf(...names);
      return i >= 0 ? (cells[i] || '').trim() : '';
    };
    const rawSex = get('sex', 'gender').toLowerCase();
    const sex: Sex =
      rawSex.startsWith('b') || rawSex === 'm' || rawSex === 'male'
        ? 'buck'
        : rawSex.startsWith('d') || rawSex === 'f' || rawSex === 'female'
          ? 'doe'
          : defaultSex;
    const rawName = get('name', 'rabbitname', 'rabbit');
    const explicitPrefix = get('prefix');
    const split = explicitPrefix ? { prefix: explicitPrefix, name: rawName } : splitPrefixAndName(rawName);
    const weightStr = get('weight', 'wt', 'weightgrams');
    const weightGrams = weightStr
      ? /^\d{3,5}$/.test(weightStr)
        ? Number(weightStr)
        : parseWeightGrams(weightStr)
      : null;

    return {
      prefix: split.prefix,
      name: split.name,
      breederName: get('breeder', 'breedername', 'bredby', 'rabbitry'),
      tattoo: get('tattoo', 'ear', 'earnumber', 'earid', 'id'),
      registrationNumber: get('registrationnumber', 'reg', 'regno', 'arbareg'),
      gcNumber: get('gcnumber', 'gc', 'gcno'),
      sex,
      breed: get('breed'),
      variety: get('variety', 'color', 'colour'),
      genotype: get('genotype', 'genetics'),
      dob: parseDateString(get('dob', 'born', 'birthdate')),
      weightGrams,
      cage: get('cage', 'hutch'),
      notes: get('notes', 'remarks'),
      sire: null,
      dam: null,
    };
  };

  // Multi-row pedigree table with a Position/Slot column (Root, S, D, SS, SD, DS, DD, SSS...)
  if (posIdx >= 0) {
    const byPos = new Map<string, OcrRabbitDraft>();
    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i], delimiter);
      const rawPos = (cells[posIdx] || '').trim().toUpperCase();
      const pos = rawPos === 'SUBJECT' || rawPos === 'SELF' || rawPos === '1' ? 'ROOT' : rawPos;
      if (pos) byPos.set(pos, rowToDraft(cells));
    }
    const root = byPos.get('ROOT') || rowToDraft(parseCsvLine(lines[1], delimiter));
    const link = (pos: string, sex: Sex): OcrRabbitDraft | null => {
      const node = byPos.get(pos);
      const sire = pos.length < 3 ? link(`${pos}S`, 'buck') : null;
      const dam = pos.length < 3 ? link(`${pos}D`, 'doe') : null;
      if (!node && !sire && !dam) return null;
      const base = node ? { ...node, sex: node.sex === 'unknown' ? sex : node.sex } : createEmptyDraft(sex);
      if (!base.breed && root.breed) base.breed = root.breed;
      base.sire = sire;
      base.dam = dam;
      return base;
    };
    root.sire = link('S', 'buck');
    root.dam = link('D', 'doe');
    return root.name || root.tattoo ? root : null;
  }

  // Single-row CSV (like Everbreed single rabbit export with optional Sire / Dam columns)
  const cells = parseCsvLine(lines[1], delimiter);
  const root = rowToDraft(cells);
  const sireCol = idxOf('sire', 'sirename', 'father');
  const damCol = idxOf('dam', 'damname', 'mother');
  if (sireCol >= 0 && cells[sireCol]?.trim()) {
    root.sire = parseRabbitBlock(cells[sireCol], 'buck', root.breed);
  }
  if (damCol >= 0 && cells[damCol]?.trim()) {
    root.dam = parseRabbitBlock(cells[damCol], 'doe', root.breed);
  }
  return root.name || root.tattoo ? root : null;
}

function stripHtmlToText(raw: string): string {
  if (!/<[a-z][\s\S]*>/i.test(raw)) return raw;
  return raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(?:tr|div|p|li|h[1-6]|br|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&bull;/gi, '•')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .trim();
}

export function readPedigreeCellWeight(text: string): { line: string; grams: number | null; hasNumber: boolean } | null {
  const match = text.match(/^[ \t]*w(?:ei|ie|eo|e|i|o)(?:g|q)?(?:h|n)?t\b[ \t]*[:;.!]?[ \t]*([^\n|]*)/im);
  if (!match) return null;
  const value = match[1].trim()
    .replace(/(\d)[. ]*\s*(?:[1ilt][bhnot]|b)\b/gi, '$1 lb')
    .replace(/(\d)\s*[o0][xz]\b/gi, '$1 oz');
  // Accept complete measurements. A number followed by unreadable characters can hide additional ounces.
  const complete = /^(?:\d{1,2}(?:\.\d+)?\s*(?:lbs?\.?|#|pounds?)(?:\s*\d{1,2}(?:\.\d+)?\s*(?:oz\.?|ounces?))?|\d{1,2}\s*-\s*\d{1,2}|\d{1,5}(?:\.\d+)?\s*(?:kg|g|grams?))\.?$/i.test(value);
  return { line: match[0], grams: complete ? parseWeightGrams(`Weight: ${value}`) : null, hasNumber: /\d/.test(value) };
}

/** Normalize common OCR confusions only in the field where they have a known meaning. */
function parsePedigreeCell(text: string, sex: Sex, breed: string): OcrRabbitDraft {
  const normalized = text.replace(/[’‘]/g, "'")
    .replace(/\b(ta[ntih][tih][o0ap][o0un])\b\s*[:;.!]?\s*/gi, 'Tattoo: ')
    .replace(/\b(?:d[o0][b8r]|b[o0]b|[o0][o0]b|[o0][o0]8|s[o0]b)\s*[:;.!]?\s*(?=[0-9oiIlL])/gi, 'DOB: ');

  const rawBirthDate = normalized.match(/\bDOB:[ \t]*([^\n|]+)/i)?.[1]?.trim();
  const birthDate = rawBirthDate
    ? parseDateString(rawBirthDate) ||
      parseDateString(rawBirthDate.replace(/[oO]/g, '0').replace(/[IlL]/g, '1').replace(/\s*([/.-])\s*/g, '$1'))
    : null;
  const draft = parseRabbitBlock(normalized, sex, breed);
  draft.dob = birthDate && new Date(birthDate).toISOString().startsWith(birthDate) ? birthDate : null;
  draft.weightGrams = readPedigreeCellWeight(normalized)?.grams ?? null;

  const dobLine = normalized.match(/^[ \t]*([^|\n]{2,40}?)[ \t]*[|!]?[ \t]+DOB:/im)?.[1]?.trim();
  const colorLine = normalized.match(/^[ \t]*(?:Variety|Color|Colour)[ \t]*[:#-][ \t]*([^|\n]+)/im)?.[1]?.trim();
  const rawColor = colorLine || dobLine;
  const nonTitleLines = normalized.split('\n').slice(1).join('\n');
  draft.variety = rawColor
    ? detectVariety(rawColor.replace(/^fown$/i, 'Fawn')) || rawColor
    : detectVariety(nonTitleLines);
  const title = normalized.split('\n').find((line) => /\p{L}/u.test(line));
  if (!title || /^(?:(?:buck|doe|male|female)(?:\s*[|!]|\s*$)|(?:tattoo|dob|weight|breed|color|variety|reg|gc|legs)\s*[:;])/i.test(title.trim())
    || /\b(?:tattoo|dob|weight)\s*:/i.test(title)) {
    draft.name = '';
    draft.prefix = '';
  }
  const legs = normalized.match(/\blegs\s*[:;.]?\s*(\d{1,3})(?![\d?])/i)?.[1];
  if (legs) draft.notes = `Show legs listed on pedigree: ${legs}`;
  return draft;
}

function tryBoxedPedigreeParse(cells: OcrPedigreeCell[], rawText: string): OcrParseResult | null {
  const texts = new Map<string, string>();
  for (const cell of cells) {
    if (typeof cell?.position === 'string' && /^(root|[SD]{1,3})$/.test(cell.position)
      && typeof cell.text === 'string') texts.set(cell.position, cell.text);
  }
  if (!texts.has('root') || !texts.has('S') || !texts.has('D') || texts.size < 7) return null;

  const root = parsePedigreeCell(texts.get('root')!, 'unknown', detectBreed(rawText));
  if (!root.breederName) {
    root.breederName = detectBreederName(rawText);
  }
  const warnings: string[] = [];
  const missing: string[] = [];

  function readBranch(position: string, sex: Sex): OcrRabbitDraft | null {
    const text = texts.get(position);
    if (text === undefined) return null;
    const node = parsePedigreeCell(text, sex, root.breed);
    if (!node.name) missing.push(position);
    node.sire = readBranch(`${position}S`, 'buck');
    node.dam = readBranch(`${position}D`, 'doe');
    return node.name || node.tattoo || node.sire || node.dam ? node : null;
  }

  root.sire = readBranch('S', 'buck');
  root.dam = readBranch('D', 'doe');
  const ancestorsFound = countDraftAncestors(root);
  if (ancestorsFound === 0 && !root.name && !root.tattoo) return null;
  if (!root.name) warnings.push('Review the subject’s name before importing.');
  if (missing.length) warnings.push(`Review empty or unreadable ancestor boxes: ${missing.join(', ')}.`);
  warnings.push('Review dates, tattoos, and registration numbers against the photo. Small print can be misread.');
  return { pedigree: root, detectedMode: 'boxed_pedigree', ancestorsFound, warnings };
}

/**
 * Spatial multi-column parser for photographed or PDF 2-, 3-, or 4-generation horizontal ARBA/Everbreed/Evans pedigrees.
 * Dynamically adapts to page margins, tall subject headers, and preserves deep ancestors even if a middle slot was smudged.
 */
function trySpatialPedigreeParse(
  lines: OcrLineInput[],
  imageSize?: { width: number; height: number }
): OcrRabbitDraft | null {
  const rawBoxed = lines.filter(
    (l) => l.text.trim().length > 0 && l.bbox && l.bbox.x1 > l.bbox.x0 && l.bbox.y1 > l.bbox.y0
  );
  if (rawBoxed.length < 6) return null;

  const fullText = rawBoxed.map((l) => l.text).join('\n');
  const globalBreed = detectBreed(fullText);
  const globalBreeder = detectBreederName(fullText);

  // Initial bounds to locate footers and bottom-left certification/signature blocks
  const initMinX = Math.min(...rawBoxed.map((l) => l.bbox!.x0));
  const initMaxX = Math.max(...rawBoxed.map((l) => l.bbox!.x1));
  const initMinY = Math.min(...rawBoxed.map((l) => l.bbox!.y0));
  const initMaxY = Math.max(...rawBoxed.map((l) => l.bbox!.y1));
  const initSpanX = Math.max(1, initMaxX - initMinX);
  const initSpanY = Math.max(1, initMaxY - initMinY);

  // Guard against overly narrow / non-multicolumn content
  if (imageSize && initSpanX < imageSize.width * 0.25) return null;

  const initNormX0 = (l: OcrLineInput) => (l.bbox!.x0 - initMinX) / initSpanX;
  const initNormYMid = (l: OcrLineInput) => ((l.bbox!.y0 + l.bbox!.y1) / 2 - initMinY) / initSpanY;

  // Locate bottom-left certification / signature block (e.g. Evans V15 "I hereby certify...")
  const certifyLine = rawBoxed.find(
    (l) =>
      initNormX0(l) < 0.35 &&
      initNormYMid(l) > 0.62 &&
      /^(?:i\s+hereby\s+certify|this\s+is\s+to\s+certify|certified\s+correct)/i.test(l.text.trim())
  );
  const certifyCutY = certifyLine ? certifyLine.bbox!.y0 - 4 : Infinity;

  // Filter out software footers and bottom-left certification/signature blocks
  const boxed = rawBoxed.filter((l) => {
    const t = l.text.trim();
    if (
      initNormYMid(l) > 0.90 &&
      /(?:printed\s+by|generated\s+by|rabbit\s+register|evsoft\.us|https?:\/\/|www\.|page\s+\d)/i.test(t)
    ) {
      return false;
    }
    if (initNormX0(l) < 0.35 && l.bbox!.y0 >= certifyCutY) {
      return false;
    }
    return true;
  });
  if (boxed.length < 6) return null;

  // Normalize against ACTUAL content bounds so desk/photo margins don't skew columns!
  const contentMinX = Math.min(...boxed.map((l) => l.bbox!.x0));
  const contentMaxX = Math.max(...boxed.map((l) => l.bbox!.x1));
  const contentMinY = Math.min(...boxed.map((l) => l.bbox!.y0));
  const contentMaxY = Math.max(...boxed.map((l) => l.bbox!.y1));
  const spanX = Math.max(1, contentMaxX - contentMinX);
  const spanY = Math.max(1, contentMaxY - contentMinY);

  const normX0 = (l: OcrLineInput) => (l.bbox!.x0 - contentMinX) / spanX;
  const normYMid = (l: OcrLineInput) => ((l.bbox!.y0 + l.bbox!.y1) / 2 - contentMinY) / spanY;

  // Must genuinely span multiple horizontal columns
  const totalLeft = boxed.filter((l) => normX0(l) < 0.30).length;
  const totalMid = boxed.filter((l) => normX0(l) >= 0.30 && normX0(l) < 0.62).length;
  const totalRight = boxed.filter((l) => normX0(l) >= 0.62).length;
  if (totalLeft < 2 || (totalMid < 2 && totalRight < 2)) {
    return null;
  }

  function makeBucketReader(sourceLines: OcrLineInput[]) {
    const minY = Math.min(...sourceLines.map((l) => l.bbox!.y0));
    const maxY = Math.max(...sourceLines.map((l) => l.bbox!.y1));
    const span = Math.max(1, maxY - minY);
    return (xMinFrac: number, xMaxFrac: number, ySlotIdx: number, ySlotTotal: number): string => {
      const slotTop = minY + (span * ySlotIdx) / ySlotTotal;
      const slotBottom = minY + (span * (ySlotIdx + 1)) / ySlotTotal;
      const matching = sourceLines
        .filter((l) => {
          const cx = normX0(l);
          const cy = (l.bbox!.y0 + l.bbox!.y1) / 2;
          return cx >= xMinFrac && cx < xMaxFrac && cy >= slotTop && cy <= slotBottom;
        })
        .sort((a, b) => a.bbox!.y0 - b.bbox!.y0 || a.bbox!.x0 - b.bbox!.x0);
      return matching.map((l) => l.text).join('\n');
    };
  }

  function makeNode(text: string, sex: Sex): OcrRabbitDraft | null {
    if (!text.trim()) return null;
    const parsed = parseRabbitBlock(text, sex, globalBreed);
    return parsed.name || parsed.tattoo ? parsed : null;
  }

  // Build ancestor subtree bottom-up so deeper generations are NEVER dropped if a middle box was smudged!
  function attachSubtree(
    node: OcrRabbitDraft | null,
    sire: OcrRabbitDraft | null,
    dam: OcrRabbitDraft | null,
    sex: Sex,
    fallbackLabel: string
  ): OcrRabbitDraft | null {
    if (!node && !sire && !dam) return null;
    const base = node || createEmptyDraft(sex);
    if (!base.name && !base.tattoo) base.name = fallbackLabel;
    if (!base.breed) base.breed = globalBreed;
    base.sire = sire;
    base.dam = dam;
    return base;
  }

  // Candidate 1: 3-column body (Parents | Grandparents | Great-Grandparents) + Subject in top header
  const rightColLines = boxed.filter((l) => normX0(l) >= 0.55).sort((a, b) => a.bbox!.y0 - b.bbox!.y0);
  const firstRightY = rightColLines.length >= 4 ? normYMid(rightColLines[0]) : 0.16;
  const headerCutoffFrac = Math.min(0.36, Math.max(0.10, firstRightY - 0.02));
  const headerLines3 = boxed.filter((l) => normYMid(l) < headerCutoffFrac && normX0(l) < 0.72);
  const bodyLines3 = boxed.filter((l) => normYMid(l) >= headerCutoffFrac);
  const headerText3 = headerLines3.map((l) => l.text).join('\n');

  const build3Col = (): OcrRabbitDraft | null => {
    if (bodyLines3.length < 5) return null;
    const bucketText = makeBucketReader(bodyLines3);
    const root = parseRabbitBlock(headerText3, 'unknown', globalBreed);
    if (!root.breederName && globalBreeder) root.breederName = globalBreeder;

    const ss = attachSubtree(
      makeNode(bucketText(0.32, 0.66, 0, 4), 'buck'),
      makeNode(bucketText(0.66, 1.01, 0, 8), 'buck'),
      makeNode(bucketText(0.66, 1.01, 1, 8), 'doe'),
      'buck',
      'Sire’s Sire'
    );
    const sd = attachSubtree(
      makeNode(bucketText(0.32, 0.66, 1, 4), 'doe'),
      makeNode(bucketText(0.66, 1.01, 2, 8), 'buck'),
      makeNode(bucketText(0.66, 1.01, 3, 8), 'doe'),
      'doe',
      'Sire’s Dam'
    );
    const ds = attachSubtree(
      makeNode(bucketText(0.32, 0.66, 2, 4), 'buck'),
      makeNode(bucketText(0.66, 1.01, 4, 8), 'buck'),
      makeNode(bucketText(0.66, 1.01, 5, 8), 'doe'),
      'buck',
      'Dam’s Sire'
    );
    const dd = attachSubtree(
      makeNode(bucketText(0.32, 0.66, 3, 4), 'doe'),
      makeNode(bucketText(0.66, 1.01, 6, 8), 'buck'),
      makeNode(bucketText(0.66, 1.01, 7, 8), 'doe'),
      'doe',
      'Dam’s Dam'
    );

    root.sire = attachSubtree(makeNode(bucketText(0, 0.32, 0, 2), 'buck'), ss, sd, 'buck', 'Unknown Sire');
    root.dam = attachSubtree(makeNode(bucketText(0, 0.32, 1, 2), 'doe'), ds, dd, 'doe', 'Unknown Dam');
    return countDraftAncestors(root) >= 2 ? root : null;
  };

  // Candidate 2: 4-column body (Subject | Parents | Grandparents | Great-Grandparents)
  // Exclude ONLY top page-title lines (e.g., centered "<Rabbitry>\n<Breed> Pedigree" & top-left ear # banner)
  // without chopping off Column 4 great-grandparents that start near the top of the page (Evans V15 layout).
  const col4Lines = boxed.filter((l) => normX0(l) >= 0.72).sort((a, b) => a.bbox!.y0 - b.bbox!.y0);
  const col4TopY = col4Lines.length >= 4 ? col4Lines[0].bbox!.y0 : contentMinY;
  const titleLine = boxed.find(
    (l) => normYMid(l) < 0.16 && normX0(l) < 0.72 && /\b(?:pedigree|certificate)\s*$/i.test(l.text.trim())
  );
  const titleCutY = titleLine ? titleLine.bbox!.y1 + 4 : col4TopY;

  const bodyLines4 = boxed.filter((l) => {
    if (normX0(l) >= 0.72) return true; // Never chop off right-most great-grandparent column
    // Exclude centered title & rabbitry header lines in columns 1-3 above titleCutY
    if (l.bbox!.y1 <= titleCutY && normYMid(l) < 0.16) return false;
    // Exclude standalone top-left ear # banner above Column 4 start
    if (normX0(l) < 0.25 && l.bbox!.y1 <= col4TopY) return false;
    return true;
  });

  const build4Col = (): OcrRabbitDraft | null => {
    if (bodyLines4.length < 5) return null;
    const bucketText = makeBucketReader(bodyLines4);
    const root = parseRabbitBlock(bucketText(0, 0.25, 0, 1), 'unknown', globalBreed);
    if (!root.breederName && globalBreeder) root.breederName = globalBreeder;

    const ss = attachSubtree(
      makeNode(bucketText(0.50, 0.75, 0, 4), 'buck'),
      makeNode(bucketText(0.75, 1.01, 0, 8), 'buck'),
      makeNode(bucketText(0.75, 1.01, 1, 8), 'doe'),
      'buck',
      'Sire’s Sire'
    );
    const sd = attachSubtree(
      makeNode(bucketText(0.50, 0.75, 1, 4), 'doe'),
      makeNode(bucketText(0.75, 1.01, 2, 8), 'buck'),
      makeNode(bucketText(0.75, 1.01, 3, 8), 'doe'),
      'doe',
      'Sire’s Dam'
    );
    const ds = attachSubtree(
      makeNode(bucketText(0.50, 0.75, 2, 4), 'buck'),
      makeNode(bucketText(0.75, 1.01, 4, 8), 'buck'),
      makeNode(bucketText(0.75, 1.01, 5, 8), 'doe'),
      'buck',
      'Dam’s Sire'
    );
    const dd = attachSubtree(
      makeNode(bucketText(0.50, 0.75, 3, 4), 'doe'),
      makeNode(bucketText(0.75, 1.01, 6, 8), 'buck'),
      makeNode(bucketText(0.75, 1.01, 7, 8), 'doe'),
      'doe',
      'Dam’s Dam'
    );

    root.sire = attachSubtree(makeNode(bucketText(0.25, 0.50, 0, 2), 'buck'), ss, sd, 'buck', 'Unknown Sire');
    root.dam = attachSubtree(makeNode(bucketText(0.25, 0.50, 1, 2), 'doe'), ds, dd, 'doe', 'Unknown Dam');
    return countDraftAncestors(root) >= 2 ? root : null;
  };

  const hasSubjectInHeader =
    headerLines3.length >= 2 &&
    /(?:name\s*:|ear\s*(?:no|#)|tattoo\s*:|dob\s*:|born\s*:|variety\s*:|color\s*:)/i.test(headerText3);

  const c3 = build3Col();
  const c4 = build4Col();

  if (hasSubjectInHeader && c3 && (!c4 || countDraftAncestors(c3) >= countDraftAncestors(c4) - 1)) {
    return c3;
  }
  if (c4 && (!c3 || countDraftAncestors(c4) >= countDraftAncestors(c3))) {
    return c4;
  }
  return c3 || c4;
}

/**
 * Labeled pedigree text parser (handles vertical/labeled pedigrees, Everbreed/Evans text exports,
 * Ahnentafel numbered pedigrees (#2 Sire .. #15 DDD), and cage cards with Sire/Dam).
 */
function parseLabeledPedigree(rawText: string): {
  pedigree: OcrRabbitDraft;
  mode: 'labeled_pedigree' | 'single_card';
} {
  const lines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const globalBreed = detectBreed(rawText);
  const globalBreeder = detectBreederName(rawText);

  type SectionKey = 'root' | 'S' | 'D' | 'SS' | 'SD' | 'DS' | 'DD' | 'SSS' | 'SSD' | 'SDS' | 'SDD' | 'DSS' | 'DSD' | 'DDS' | 'DDD';
  const sections: Record<SectionKey, string[]> = {
    root: [], S: [], D: [], SS: [], SD: [], DS: [], DD: [],
    SSS: [], SSD: [], SDS: [], SDD: [], DSS: [], DSD: [], DDS: [], DDD: [],
  };

  const labelPatterns: Array<{ key: SectionKey; regex: RegExp }> = [
    { key: 'SSS', regex: /^(?:sire'?s\s+sire'?s\s+sire|sss|1\.1\.1|#?8\s*[-:.]?\s*sss?)\s*[:#-]\s*(.*)$/i },
    { key: 'SSD', regex: /^(?:sire'?s\s+sire'?s\s+dam|ssd|1\.1\.2|#?9\s*[-:.]?\s*ssd?)\s*[:#-]\s*(.*)$/i },
    { key: 'SDS', regex: /^(?:sire'?s\s+dam'?s\s+sire|sds|1\.2\.1|#?10\s*[-:.]?\s*sds?)\s*[:#-]\s*(.*)$/i },
    { key: 'SDD', regex: /^(?:sire'?s\s+dam'?s\s+dam|sdd|1\.2\.2|#?11\s*[-:.]?\s*sdd?)\s*[:#-]\s*(.*)$/i },
    { key: 'DSS', regex: /^(?:dam'?s\s+sire'?s\s+sire|dss|2\.1\.1|#?12\s*[-:.]?\s*dss?)\s*[:#-]\s*(.*)$/i },
    { key: 'DSD', regex: /^(?:dam'?s\s+sire'?s\s+dam|dsd|2\.1\.2|#?13\s*[-:.]?\s*dsd?)\s*[:#-]\s*(.*)$/i },
    { key: 'DDS', regex: /^(?:dam'?s\s+dam'?s\s+sire|dds|2\.2\.1|#?14\s*[-:.]?\s*dds?)\s*[:#-]\s*(.*)$/i },
    { key: 'DDD', regex: /^(?:dam'?s\s+dam'?s\s+dam|ddd|2\.2\.2|#?15\s*[-:.]?\s*ddd?)\s*[:#-]\s*(.*)$/i },
    { key: 'SS', regex: /^(?:sire'?s\s+sire|paternal\s+grandsire|sire\s+g-?sire|ss|1\.1|#?4\s*[-:.]?\s*(?:ss|grandsire))\s*[:#-]\s*(.*)$/i },
    { key: 'SD', regex: /^(?:sire'?s\s+dam|paternal\s+granddam|sire\s+g-?dam|sd|1\.2|#?5\s*[-:.]?\s*(?:sd|granddam))\s*[:#-]\s*(.*)$/i },
    { key: 'DS', regex: /^(?:dam'?s\s+sire|maternal\s+grandsire|dam\s+g-?sire|ds|2\.1|#?6\s*[-:.]?\s*(?:ds|grandsire))\s*[:#-]\s*(.*)$/i },
    { key: 'DD', regex: /^(?:dam'?s\s+dam|maternal\s+granddam|dam\s+g-?dam|dd|2\.2|#?7\s*[-:.]?\s*(?:dd|granddam))\s*[:#-]\s*(.*)$/i },
    { key: 'S', regex: /^(?:sire|father|#?2\s*[-:.]?\s*sire)\s*[:#-]\s*(.*)$/i },
    { key: 'D', regex: /^(?:dam|mother|#?3\s*[-:.]?\s*dam)\s*[:#-]\s*(.*)$/i },
  ];

  let current: SectionKey = 'root';

  for (const line of lines) {
    let matched = false;
    for (const { key, regex } of labelPatterns) {
      const m = line.match(regex);
      if (m) {
        current = key;
        if (m[1]?.trim()) {
          sections[key].push(m[1].trim());
        }
        matched = true;
        break;
      }
    }
    if (!matched) {
      sections[current].push(line);
    }
  }

  function build(key: SectionKey, sex: Sex): OcrRabbitDraft | null {
    const content = sections[key].join('\n').trim();
    if (!content) return null;
    const node = parseRabbitBlock(content, sex, globalBreed);
    return node.name || node.tattoo ? node : null;
  }

  function attach(
    node: OcrRabbitDraft | null,
    sire: OcrRabbitDraft | null,
    dam: OcrRabbitDraft | null,
    sex: Sex,
    fallback: string
  ): OcrRabbitDraft | null {
    if (!node && !sire && !dam) return null;
    const base = node || createEmptyDraft(sex);
    if (!base.name && !base.tattoo) base.name = fallback;
    if (!base.breed) base.breed = globalBreed;
    base.sire = sire;
    base.dam = dam;
    return base;
  }

  const root = parseRabbitBlock(sections.root.join('\n'), 'unknown', globalBreed);
  if (!root.breederName && globalBreeder) root.breederName = globalBreeder;

  const ss = attach(build('SS', 'buck'), build('SSS', 'buck'), build('SSD', 'doe'), 'buck', 'Unknown Grandsire');
  const sd = attach(build('SD', 'doe'), build('SDS', 'buck'), build('SDD', 'doe'), 'doe', 'Unknown Granddam');
  const ds = attach(build('DS', 'buck'), build('DSS', 'buck'), build('DSD', 'doe'), 'buck', 'Unknown Grandsire');
  const dd = attach(build('DD', 'doe'), build('DDS', 'buck'), build('DDD', 'doe'), 'doe', 'Unknown Granddam');

  root.sire = attach(build('S', 'buck'), ss, sd, 'buck', 'Unknown Sire');
  root.dam = attach(build('D', 'doe'), ds, dd, 'doe', 'Unknown Dam');

  const ancestorCount = countDraftAncestors(root);
  return {
    pedigree: root,
    mode: ancestorCount >= 1 ? 'labeled_pedigree' : 'single_card',
  };
}

/**
 * Breadth-first sequential block parser for raw text copied from Evans Software Rabbit Register V15
 * (and similar 2-, 3-, or 4-generation PDFs that emit 3, 7, or 15 unlabeled rabbit cards in BFS order:
 * Root, S, D, SS, SD, DS, DD, SSS..DDD).
 */
function trySequentialBlockPedigreeParse(rawText: string): OcrRabbitDraft | null {
  const lines = rawText
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const earAnchorIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^(?:ear\s*(?:no\.?|num\.?|id|#)|tattoo)\s*[:#-]/i.test(lines[i])) {
      earAnchorIndices.push(i);
    }
  }
  if (![3, 7, 15].includes(earAnchorIndices.length)) return null;

  const isMetadataOrBoilerplate = (line: string) =>
    /^(?:ear\s*(?:no|#|id)|tattoo|reg\.?\s*#|weight|wt\.?|gc\s*#|legs|dob|born|sex|gender|phone|email|signed|printed\s+by|generated\s+by|i\s+hereby|pedigree\s+is\s+correct|of\s+my\s+knowledge|http|www\.)\b/i.test(line) ||
    /\bpedigree\s*$/i.test(line);

  const blockStarts: number[] = [];
  for (let k = 0; k < earAnchorIndices.length; k++) {
    const anchor = earAnchorIndices[k];
    const minStart = k === 0 ? 0 : earAnchorIndices[k - 1] + 1;
    let start = anchor;
    // Walk back up to 2 non-metadata lines (Name + optional Variety line)
    for (let step = 1; step <= 2; step++) {
      const idx = anchor - step;
      if (idx < minStart) break;
      if (isMetadataOrBoilerplate(lines[idx])) break;
      start = idx;
    }
    blockStarts.push(start);
  }

  const globalBreed = detectBreed(rawText);
  const globalBreeder = detectBreederName(rawText);

  const nodes: OcrRabbitDraft[] = blockStarts.map((start, k) => {
    const end = k + 1 < blockStarts.length ? blockStarts[k + 1] : lines.length;
    const defaultSex: Sex = k === 0 ? 'unknown' : k % 2 === 1 ? 'buck' : 'doe';
    return parseRabbitBlock(lines.slice(start, end).join('\n'), defaultSex, globalBreed);
  });

  for (let i = 0; i < nodes.length; i++) {
    const sireIdx = 2 * i + 1;
    const damIdx = 2 * i + 2;
    if (sireIdx < nodes.length) nodes[i].sire = nodes[sireIdx];
    if (damIdx < nodes.length) nodes[i].dam = nodes[damIdx];
  }

  const root = nodes[0];
  if (!root.breederName && globalBreeder) root.breederName = globalBreeder;
  return countDraftAncestors(root) >= 2 ? root : null;
}

export function parseOcrPedigree(input: {
  rawText: string;
  lines?: OcrLineInput[];
  imageSize?: { width: number; height: number };
  cells?: OcrPedigreeCell[];
}): OcrParseResult {
  if (input.cells) {
    const boxed = tryBoxedPedigreeParse(input.cells, input.rawText);
    if (boxed) return boxed;
  }
  const warnings: string[] = [];

  // 0. Check for structured JSON or CSV exports first (zero-loss exact import!)
  const jsonDraft = tryStructuredJsonParse(input.rawText);
  if (jsonDraft) {
    return {
      pedigree: jsonDraft,
      detectedMode: 'structured_file',
      ancestorsFound: countDraftAncestors(jsonDraft),
      warnings,
    };
  }

  const cleanedText = stripHtmlToText(input.rawText);
  const csvDraft = tryCsvParse(cleanedText);
  if (csvDraft) {
    return {
      pedigree: csvDraft,
      detectedMode: 'structured_file',
      ancestorsFound: countDraftAncestors(csvDraft),
      warnings,
    };
  }

  // 1. Try labeled pedigree extraction (works for vertical pedigrees, text/HTML exports, Ahnentafel lists)
  const labeled = parseLabeledPedigree(cleanedText);
  const labeledAncestors = countDraftAncestors(labeled.pedigree);

  // 2. Try spatial horizontal pedigree layout if bounding boxes were supplied (images & PDFs!)
  const spatial = input.lines ? trySpatialPedigreeParse(input.lines, input.imageSize) : null;
  const spatialAncestors = countDraftAncestors(spatial);

  // 3. Try breadth-first sequential block layout (e.g., raw text from Evans Rabbit Register V15 PDFs)
  const sequential = labeledAncestors === 0 && spatialAncestors === 0 ? trySequentialBlockPedigreeParse(cleanedText) : null;
  const sequentialAncestors = countDraftAncestors(sequential);

  let chosen: OcrRabbitDraft;
  let detectedMode: OcrParseResult['detectedMode'];

  if (spatial && spatialAncestors > labeledAncestors) {
    chosen = spatial;
    detectedMode = 'spatial_pedigree';
  } else if (sequential && sequentialAncestors > labeledAncestors) {
    chosen = sequential;
    detectedMode = 'labeled_pedigree';
  } else {
    chosen = labeled.pedigree;
    detectedMode = labeled.mode;
  }

  if (cleanedText.trim().length < 15) {
    warnings.push('Very little text was read — try rotating the image, turning Contrast/B&W mode on, or using a sharper photo.');
  }
  if (!chosen.name) {
    warnings.push('Could not confidently detect the rabbit name — click the Subject card in the preview below to enter it.');
  }
  if (!chosen.breed) {
    warnings.push('Breed was not matched automatically — select the breed in the preview editor before importing.');
  }

  return {
    pedigree: chosen,
    detectedMode,
    ancestorsFound: countDraftAncestors(chosen),
    warnings,
  };
}
