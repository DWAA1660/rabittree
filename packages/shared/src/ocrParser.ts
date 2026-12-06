import { ARBA_BREEDS, lbsOzToGrams } from './constants.js';
import type { Sex } from './types.js';

export interface OcrLineInput {
  text: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrRabbitDraft {
  prefix: string;
  name: string;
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
  detectedMode: 'spatial_pedigree' | 'labeled_pedigree' | 'single_card';
  ancestorsFound: number;
  warnings: string[];
}

const COMMON_VARIETIES = [
  'Broken Black Tort',
  'Broken Blue Tort',
  'Black Tortoiseshell',
  'Blue Tortoiseshell',
  'Chocolate Tortoiseshell',
  'Lilac Tortoiseshell',
  'Black Tort',
  'Blue Tort',
  'Chocolate Tort',
  'Lilac Tort',
  'Chestnut Agouti',
  'Chocolate Agouti',
  'Ruby-Eyed White',
  'Blue-Eyed White',
  'Broken Chestnut',
  'Broken Black',
  'Broken Blue',
  'Broken Orange',
  'Broken Opal',
  'Broken Castor',
  'Broken Red',
  'Siamese Sable',
  'Sable Point',
  'Smoke Pearl',
  'Silver Marten',
  'Black Otter',
  'Blue Otter',
  'Chinchilla',
  'Californian',
  'Himalayan',
  'Harlequin',
  'Tricolor',
  'Chestnut',
  'Castor',
  'Opal',
  'Lynx',
  'Orange',
  'Fawn',
  'Cream',
  'Frosty',
  'Squirrel',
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
  // YYYY-MM-DD
  const iso = text.match(/\b(19\d{2}|20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  // MM/DD/YYYY or MM-DD-YY
  const mdy = text.match(/\b(0?[1-9]|1[0-2])[/.-](0?[1-9]|[12]\d|3[01])[/.-](\d{2,4})\b/);
  if (mdy) {
    let year = Number(mdy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (year >= 1990 && year <= 2099) {
      return `${year}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
    }
  }
  // Month DD, YYYY
  const months: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };
  const named = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(19\d{2}|20\d{2})\b/i);
  if (named) {
    const m = months[named[1].toLowerCase().slice(0, 3)];
    return `${named[3]}-${m}-${named[2].padStart(2, '0')}`;
  }
  return null;
}

export function parseWeightGrams(text: string): number | null {
  // e.g. "3 lb 12 oz", "3# 12oz", "3lbs 8 oz"
  const lbsOz = text.match(/\b(\d{1,2})\s*(?:lbs?|#|pounds?)\s*(\d{1,2}(?:\.\d+)?)\s*(?:oz|ounces?)\b/i);
  if (lbsOz) {
    return lbsOzToGrams(Number(lbsOz[1]), Number(lbsOz[2]));
  }
  // Decimal lbs e.g. "4.25 lbs" or "4.5#"
  const decLbs = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:lbs?|#|pounds?)\b/i);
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
  // Match longest ARBA breed names first so "New Zealand" wins over shorter substrings
  const sorted = [...ARBA_BREEDS].sort((a, b) => b.length - a.length);
  for (const breed of sorted) {
    if (breed === 'Mixed / Meat Cross') continue;
    const escaped = breed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
      return breed;
    }
  }
  return '';
}

function detectVariety(text: string): string {
  // Explicit Variety: or Color: label first
  const labeled = text.match(/(?:variety|color|colour)\s*[:#-]?\s*([A-Za-z][A-Za-z0-9\s\-/']{1,36})/i);
  if (labeled) {
    const cleaned = labeled[1]
      .split(/\b(?:ear|tattoo|dob|born|wt|weight|reg|gc|sex|breed|cage|gen|sire|dam)\b/i)[0]
      .trim()
      .replace(/[|,;]+$/, '');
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

function detectGenotype(text: string): string {
  const explicit = text.match(/(?:genotype|genetics?)\s*[:#-]?\s*([A-Za-z_\s]{6,40})/i);
  if (explicit) {
    const tokens = explicit[1]
      .trim()
      .split(/\s+/)
      .filter((t) => /^(?:A|at|a|B|b|C|cchd|cchl|ch|c|D|d|Es|ej|E|e|En|en|V|v|_){2,5}$/.test(t));
    if (tokens.length >= 3) return tokens.join(' ');
  }
  // Free-floating 5-locus pattern e.g. "aa BB CC Dd ee" or "A_ B_ C_ D_ E_"
  const free = text.match(
    /\b((?:A|at|a|_){2}\s+[Bb_]{2}\s+(?:C|cchd|cchl|ch|c|_){2,5}\s+[Dd_]{2}\s+(?:Es|ej|E|e|_){2,3}(?:\s+(?:En|en|_){2,4})?(?:\s+[Vv_]{2})?)\b/
  );
  return free ? free[1].trim() : '';
}

function splitPrefixAndName(rawName: string): { prefix: string; name: string } {
  const cleaned = rawName
    .replace(/^(?:name|rabbit|subject|sire|dam|father|mother|grandsire|granddam|ss|sd|ds|dd|sss|ssd|sds|sdd|dss|dsd|dds|ddd)\s*[:#-]?\s*/i, '')
    .replace(/\b(?:ear\s*(?:no|#|num)?|tattoo|reg\s*#|gc\s*#|wt|weight|dob|born|color|variety|sex)\b.*$/i, '')
    .replace(/[|]+/g, ' ')
    .trim();

  if (!cleaned) return { prefix: '', name: '' };
  // Handle possessive prefix like "Meadowbrook's Bramble"
  const poss = cleaned.match(/^([A-Za-z0-9&\-]+(?:'s)?)\s+(.+)$/);
  if (poss && poss[1].endsWith("'s")) {
    return { prefix: poss[1], name: poss[2].trim() };
  }
  return { prefix: '', name: cleaned.slice(0, 80) };
}

/**
 * Parse a single block of text (either an entire cage card or a single ancestor box on a pedigree)
 * into structured rabbit fields.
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
    } else if (/\b(?:sr\.?\s*|jr\.?\s*)?buck\b/i.test(text) && !/\bdoe\b/i.test(text)) {
      draft.sex = 'buck';
    } else if (/\b(?:sr\.?\s*|jr\.?\s*)?doe\b/i.test(text) && !/\bbuck\b/i.test(text)) {
      draft.sex = 'doe';
    }
  }

  // Tattoo / Ear #
  const tattooMatch = text.match(/(?:ear\s*(?:no\.?|num\.?|id|#)|tattoo|tat\.?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{0,18})/i);
  if (tattooMatch) draft.tattoo = tattooMatch[1].trim();

  // ARBA Registration #
  const regMatch = text.match(/(?:arba\s*)?(?:reg(?:istration)?\.?\s*(?:no\.?|#)?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{1,18})/i);
  if (regMatch) draft.registrationNumber = regMatch[1].trim();

  // Grand Champion #
  const gcMatch = text.match(/(?:grand\s*champ(?:ion)?\.?|g\.?c\.?)\s*(?:no\.?|#)?\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{1,18})/i);
  if (gcMatch && !/^(?:legs?|eligible)$/i.test(gcMatch[1])) {
    draft.gcNumber = gcMatch[1].trim();
  }

  // Cage #
  const cageMatch = text.match(/(?:cage|hutch|pen)\s*(?:no\.?|#)?\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9\-]{0,12})/i);
  if (cageMatch) draft.cage = cageMatch[1].trim();

  // Breed, Variety, Genotype, DOB, Weight
  draft.breed = detectBreed(text) || inheritedBreed;
  draft.variety = detectVariety(text);
  draft.genotype = detectGenotype(text);
  draft.dob = parseDateString(text);
  draft.weightGrams = parseWeightGrams(text);

  // Name detection: explicit label first, otherwise first clean non-metadata line
  const explicitName = text.match(/(?:^|\n)\s*(?:rabbit\s*)?name\s*[:#-]?\s*([^\n]+)/i);
  if (explicitName) {
    const split = splitPrefixAndName(explicitName[1]);
    draft.prefix = split.prefix;
    draft.name = split.name;
  } else {
    const candidate = lines.find((line) => {
      if (line.length < 2) return false;
      if (/^(?:official|pedigree|certificate|rabbitry|arba|generated|breed\s*:|variety\s*:|color\s*:|dob\s*:|born\s*:|weight\s*:|wt\s*:|ear\s*#|tattoo\s*:|reg\s*#|gc\s*#|cage\s*:|sex\s*:|genotype\s*:)/i.test(line)) {
        return false;
      }
      if (/^[\d\s/.,:\-#]+$/.test(line)) return false;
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

function countAncestors(node: OcrRabbitDraft | null): number {
  if (!node) return 0;
  let total = 0;
  if (node.sire && (node.sire.name || node.sire.tattoo)) {
    total += 1 + countAncestors(node.sire);
  }
  if (node.dam && (node.dam.name || node.dam.tattoo)) {
    total += 1 + countAncestors(node.dam);
  }
  return total;
}

/**
 * Spatial multi-column parser for photographed 3- or 4-generation horizontal ARBA/Evans pedigrees.
 * Uses Tesseract line bounding boxes to cluster text into generation columns & vertical pedigree slots.
 */
function trySpatialPedigreeParse(
  lines: OcrLineInput[],
  imageSize?: { width: number; height: number }
): OcrRabbitDraft | null {
  const boxed = lines.filter(
    (l) => l.text.trim().length > 0 && l.bbox && l.bbox.x1 > l.bbox.x0 && l.bbox.y1 > l.bbox.y0
  );
  if (boxed.length < 6) return null;

  const width = imageSize?.width || Math.max(...boxed.map((l) => l.bbox!.x1));
  const height = imageSize?.height || Math.max(...boxed.map((l) => l.bbox!.y1));
  if (width <= 0 || height <= 0) return null;

  // Ignore top header band (top 12% of page usually holds Rabbitry title & certificate header)
  const headerCutoff = height * 0.14;
  const headerLines = boxed.filter((l) => l.bbox!.y0 < headerCutoff);
  const bodyLines = boxed.filter((l) => l.bbox!.y0 >= headerCutoff);
  if (bodyLines.length < 6) return null;

  // Check if text genuinely spans across left, middle, and right columns (horizontal pedigree tree!)
  const leftCount = bodyLines.filter((l) => l.bbox!.x0 < width * 0.30).length;
  const midCount = bodyLines.filter((l) => l.bbox!.x0 >= width * 0.30 && l.bbox!.x0 < width * 0.62).length;
  const rightCount = bodyLines.filter((l) => l.bbox!.x0 >= width * 0.62).length;
  if (leftCount < 2 || midCount < 2 || rightCount < 2) {
    return null;
  }

  const headerText = headerLines.map((l) => l.text).join('\n');
  const fullText = boxed.map((l) => l.text).join('\n');
  const globalBreed = detectBreed(fullText);

  // Determine whether layout is 3 columns (Parents | Grandparents | Great-Grandparents, with subject in header)
  // OR 4 columns (Subject | Parents | Grandparents | Great-Grandparents)
  const hasSubjectInHeader =
    /(?:name|ear\s*#|tattoo|dob|born)/i.test(headerText) && headerLines.length >= 2;

  const bodyMinY = Math.min(...bodyLines.map((l) => l.bbox!.y0));
  const bodyMaxY = Math.max(...bodyLines.map((l) => l.bbox!.y1));
  const bodySpanY = Math.max(1, bodyMaxY - bodyMinY);

  function bucketText(xMinFrac: number, xMaxFrac: number, ySlotIdx: number, ySlotTotal: number): string {
    const slotTop = bodyMinY + (bodySpanY * ySlotIdx) / ySlotTotal;
    const slotBottom = bodyMinY + (bodySpanY * (ySlotIdx + 1)) / ySlotTotal;
    const matching = bodyLines
      .filter((l) => {
        const cx = l.bbox!.x0 / width;
        const cy = (l.bbox!.y0 + l.bbox!.y1) / 2;
        return cx >= xMinFrac && cx < xMaxFrac && cy >= slotTop && cy <= slotBottom;
      })
      .sort((a, b) => a.bbox!.y0 - b.bbox!.y0);
    return matching.map((l) => l.text).join('\n');
  }

  function makeNode(text: string, sex: Sex): OcrRabbitDraft | null {
    if (!text.trim()) return null;
    const parsed = parseRabbitBlock(text, sex, globalBreed);
    return parsed.name || parsed.tattoo ? parsed : null;
  }

  if (hasSubjectInHeader) {
    // 3-column body: Col 0 = Sire/Dam (2 rows), Col 1 = Grandparents (4 rows), Col 2 = Great-Grandparents (8 rows)
    const root = parseRabbitBlock(headerText, 'unknown', globalBreed);
    const sire = makeNode(bucketText(0, 0.34, 0, 2), 'buck');
    const dam = makeNode(bucketText(0, 0.34, 1, 2), 'doe');

    if (sire) {
      sire.sire = makeNode(bucketText(0.34, 0.67, 0, 4), 'buck');
      sire.dam = makeNode(bucketText(0.34, 0.67, 1, 4), 'doe');
      if (sire.sire) {
        sire.sire.sire = makeNode(bucketText(0.67, 1.01, 0, 8), 'buck');
        sire.sire.dam = makeNode(bucketText(0.67, 1.01, 1, 8), 'doe');
      }
      if (sire.dam) {
        sire.dam.sire = makeNode(bucketText(0.67, 1.01, 2, 8), 'buck');
        sire.dam.dam = makeNode(bucketText(0.67, 1.01, 3, 8), 'doe');
      }
    }
    if (dam) {
      dam.sire = makeNode(bucketText(0.34, 0.67, 2, 4), 'buck');
      dam.dam = makeNode(bucketText(0.34, 0.67, 3, 4), 'doe');
      if (dam.sire) {
        dam.sire.sire = makeNode(bucketText(0.67, 1.01, 4, 8), 'buck');
        dam.sire.dam = makeNode(bucketText(0.67, 1.01, 5, 8), 'doe');
      }
      if (dam.dam) {
        dam.dam.sire = makeNode(bucketText(0.67, 1.01, 6, 8), 'buck');
        dam.dam.dam = makeNode(bucketText(0.67, 1.01, 7, 8), 'doe');
      }
    }
    root.sire = sire;
    root.dam = dam;
    return countAncestors(root) >= 2 ? root : null;
  }

  // 4-column body: Col 0 = Subject (1 row), Col 1 = Parents (2 rows), Col 2 = Grandparents (4 rows), Col 3 = Great-Grandparents (8 rows)
  const root = parseRabbitBlock(bucketText(0, 0.25, 0, 1), 'unknown', globalBreed);
  const sire = makeNode(bucketText(0.25, 0.50, 0, 2), 'buck');
  const dam = makeNode(bucketText(0.25, 0.50, 1, 2), 'doe');

  if (sire) {
    sire.sire = makeNode(bucketText(0.50, 0.75, 0, 4), 'buck');
    sire.dam = makeNode(bucketText(0.50, 0.75, 1, 4), 'doe');
    if (sire.sire) {
      sire.sire.sire = makeNode(bucketText(0.75, 1.01, 0, 8), 'buck');
      sire.sire.dam = makeNode(bucketText(0.75, 1.01, 1, 8), 'doe');
    }
    if (sire.dam) {
      sire.dam.sire = makeNode(bucketText(0.75, 1.01, 2, 8), 'buck');
      sire.dam.dam = makeNode(bucketText(0.75, 1.01, 3, 8), 'doe');
    }
  }
  if (dam) {
    dam.sire = makeNode(bucketText(0.50, 0.75, 2, 4), 'buck');
    dam.dam = makeNode(bucketText(0.50, 0.75, 3, 4), 'doe');
    if (dam.sire) {
      dam.sire.sire = makeNode(bucketText(0.75, 1.01, 4, 8), 'buck');
      dam.sire.dam = makeNode(bucketText(0.75, 1.01, 5, 8), 'doe');
    }
    if (dam.dam) {
      dam.dam.sire = makeNode(bucketText(0.75, 1.01, 6, 8), 'buck');
      dam.dam.dam = makeNode(bucketText(0.75, 1.01, 7, 8), 'doe');
    }
  }

  root.sire = sire;
  root.dam = dam;
  return countAncestors(root) >= 2 ? root : null;
}

/**
 * Labeled pedigree text parser (handles vertical/labeled pedigrees, Evans text exports, and cage cards with Sire/Dam).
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

  type SectionKey = 'root' | 'S' | 'D' | 'SS' | 'SD' | 'DS' | 'DD' | 'SSS' | 'SSD' | 'SDS' | 'SDD' | 'DSS' | 'DSD' | 'DDS' | 'DDD';
  const sections: Record<SectionKey, string[]> = {
    root: [], S: [], D: [], SS: [], SD: [], DS: [], DD: [],
    SSS: [], SSD: [], SDS: [], SDD: [], DSS: [], DSD: [], DDS: [], DDD: [],
  };

  const labelPatterns: Array<{ key: SectionKey; regex: RegExp }> = [
    { key: 'SSS', regex: /^(?:sire'?s\s+sire'?s\s+sire|sss)\s*[:#-]\s*(.*)$/i },
    { key: 'SSD', regex: /^(?:sire'?s\s+sire'?s\s+dam|ssd)\s*[:#-]\s*(.*)$/i },
    { key: 'SDS', regex: /^(?:sire'?s\s+dam'?s\s+sire|sds)\s*[:#-]\s*(.*)$/i },
    { key: 'SDD', regex: /^(?:sire'?s\s+dam'?s\s+dam|sdd)\s*[:#-]\s*(.*)$/i },
    { key: 'DSS', regex: /^(?:dam'?s\s+sire'?s\s+sire|dss)\s*[:#-]\s*(.*)$/i },
    { key: 'DSD', regex: /^(?:dam'?s\s+sire'?s\s+dam|dsd)\s*[:#-]\s*(.*)$/i },
    { key: 'DDS', regex: /^(?:dam'?s\s+dam'?s\s+sire|dds)\s*[:#-]\s*(.*)$/i },
    { key: 'DDD', regex: /^(?:dam'?s\s+dam'?s\s+dam|ddd)\s*[:#-]\s*(.*)$/i },
    { key: 'SS', regex: /^(?:sire'?s\s+sire|paternal\s+grandsire|ss)\s*[:#-]\s*(.*)$/i },
    { key: 'SD', regex: /^(?:sire'?s\s+dam|paternal\s+granddam|sd)\s*[:#-]\s*(.*)$/i },
    { key: 'DS', regex: /^(?:dam'?s\s+sire|maternal\s+grandsire|ds)\s*[:#-]\s*(.*)$/i },
    { key: 'DD', regex: /^(?:dam'?s\s+dam|maternal\s+granddam|dd)\s*[:#-]\s*(.*)$/i },
    { key: 'S', regex: /^(?:sire|father)\s*[:#-]\s*(.*)$/i },
    { key: 'D', regex: /^(?:dam|mother)\s*[:#-]\s*(.*)$/i },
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

  const root = parseRabbitBlock(sections.root.join('\n'), 'unknown', globalBreed);
  const s = build('S', 'buck');
  const d = build('D', 'doe');
  const ss = build('SS', 'buck');
  const sd = build('SD', 'doe');
  const ds = build('DS', 'buck');
  const dd = build('DD', 'doe');

  if (ss) {
    ss.sire = build('SSS', 'buck');
    ss.dam = build('SSD', 'doe');
  }
  if (sd) {
    sd.sire = build('SDS', 'buck');
    sd.dam = build('SDD', 'doe');
  }
  if (ds) {
    ds.sire = build('DSS', 'buck');
    ds.dam = build('DSD', 'doe');
  }
  if (dd) {
    dd.sire = build('DDS', 'buck');
    dd.dam = build('DDD', 'doe');
  }

  if (s) {
    s.sire = ss;
    s.dam = sd;
  } else if (ss || sd) {
    const placeholder = createEmptyDraft('buck');
    placeholder.name = 'Unknown Sire';
    placeholder.breed = globalBreed;
    placeholder.sire = ss;
    placeholder.dam = sd;
    root.sire = placeholder;
  }

  if (d) {
    d.sire = ds;
    d.dam = dd;
  } else if (ds || dd) {
    const placeholder = createEmptyDraft('doe');
    placeholder.name = 'Unknown Dam';
    placeholder.breed = globalBreed;
    placeholder.sire = ds;
    placeholder.dam = dd;
    root.dam = placeholder;
  }

  if (s) root.sire = s;
  if (d) root.dam = d;

  const ancestorCount = countAncestors(root);
  return {
    pedigree: root,
    mode: ancestorCount >= 1 ? 'labeled_pedigree' : 'single_card',
  };
}

export function parseOcrPedigree(input: {
  rawText: string;
  lines?: OcrLineInput[];
  imageSize?: { width: number; height: number };
}): OcrParseResult {
  const warnings: string[] = [];

  // 1. Try labeled pedigree extraction first (highly reliable when labels like Sire:/Dam:/SS: exist)
  const labeled = parseLabeledPedigree(input.rawText);
  const labeledAncestors = countAncestors(labeled.pedigree);

  // 2. Try spatial horizontal pedigree layout if bounding boxes were supplied
  const spatial = input.lines ? trySpatialPedigreeParse(input.lines, input.imageSize) : null;
  const spatialAncestors = countAncestors(spatial);

  let chosen: OcrRabbitDraft;
  let detectedMode: OcrParseResult['detectedMode'];

  if (spatial && spatialAncestors > labeledAncestors) {
    chosen = spatial;
    detectedMode = 'spatial_pedigree';
  } else {
    chosen = labeled.pedigree;
    detectedMode = labeled.mode;
  }

  if (!chosen.name) {
    warnings.push('Could not confidently detect the rabbit name — please review and enter it before importing.');
  }
  if (!chosen.breed) {
    warnings.push('Breed was not matched automatically — select or type the breed below.');
  }

  return {
    pedigree: chosen,
    detectedMode,
    ancestorsFound: countAncestors(chosen),
    warnings,
  };
}
