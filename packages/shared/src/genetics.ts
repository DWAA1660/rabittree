/**
 * Rabbit Coat Color Genetics Engine (A, B, C, D, E + En Broken + V Vienna loci)
 * Computes Punnett square probabilities and ARBA-standard variety predictions.
 */

export interface ParsedGenotype {
  A: [string, string];
  B: [string, string];
  C: [string, string];
  D: [string, string];
  E: [string, string];
  En: [string, string];
  V: [string, string];
}

export interface PredictedOutcome {
  phenotype: string;
  genotypeSummary: string;
  probability: number; // 0..100
}

const DOMINANCE_ORDER: Record<keyof ParsedGenotype, string[]> = {
  A: ['A', 'at', 'a', '_'],
  B: ['B', 'b', '_'],
  C: ['C', 'cchd', 'cchl', 'ch', 'c', '_'],
  D: ['D', 'd', '_'],
  E: ['Es', 'E', 'ej', 'e', '_'],
  En: ['En', 'en', '_'],
  V: ['V', 'v', '_'],
};

function sortPair(locus: keyof ParsedGenotype, a: string, b: string): [string, string] {
  const order = DOMINANCE_ORDER[locus];
  const ia = order.indexOf(a);
  const ib = order.indexOf(b);
  if (ia === -1 || ib === -1) return a <= b ? [a, b] : [b, a];
  return ia <= ib ? [a, b] : [b, a];
}

function parseLocus(tokens: string[], locus: keyof ParsedGenotype, fallback: [string, string]): [string, string] {
  const raw = tokens.find((t) => {
    const low = t.toLowerCase();
    if (locus === 'A') return /^(a|at|_){1,2}$/i.test(t) && low.startsWith('a');
    if (locus === 'B') return /^[b_]{2}$/i.test(t) && low.startsWith('b');
    if (locus === 'C') return /^c/i.test(t);
    if (locus === 'D') return /^[d_]{2}$/i.test(t) && low.startsWith('d');
    if (locus === 'E') return /^e(?!n)/i.test(t);
    if (locus === 'En') return /^en/i.test(t);
    if (locus === 'V') return /^[v_]{2}$/i.test(t) && low.startsWith('v');
    return false;
  });

  if (!raw) return fallback;

  const patterns: Record<keyof ParsedGenotype, RegExp> = {
    A: /(at|A|a|_)/g,
    B: /(B|b|_)/g,
    C: /(cchd|cchl|ch|C|c|_)/g,
    D: /(D|d|_)/g,
    E: /(Es|ej|E|e|_)/g,
    En: /(En|en|_)/g,
    V: /(V|v|_)/g,
  };

  const matches = raw.match(patterns[locus]);
  if (!matches || matches.length < 2) {
    if (matches && matches.length === 1) {
      return sortPair(locus, matches[0], '_');
    }
    return fallback;
  }
  return sortPair(locus, matches[0], matches[1]);
}

export function parseGenotype(input: string | null | undefined): ParsedGenotype {
  const tokens = (input || '')
    .trim()
    .split(/[\s,;/]+/)
    .filter(Boolean);

  return {
    A: parseLocus(tokens, 'A', ['A', '_']),
    B: parseLocus(tokens, 'B', ['B', '_']),
    C: parseLocus(tokens, 'C', ['C', '_']),
    D: parseLocus(tokens, 'D', ['D', '_']),
    E: parseLocus(tokens, 'E', ['E', '_']),
    En: parseLocus(tokens, 'En', ['en', 'en']),
    V: parseLocus(tokens, 'V', ['V', 'V']),
  };
}

export function formatGenotype(g: ParsedGenotype): string {
  const base = `${g.A[0]}${g.A[1]} ${g.B[0]}${g.B[1]} ${g.C[0]}${g.C[1]} ${g.D[0]}${g.D[1]} ${g.E[0]}${g.E[1]}`;
  const extras: string[] = [];
  if (g.En[0] !== 'en' || g.En[1] !== 'en') extras.push(`${g.En[0]}${g.En[1]}`);
  if (g.V[0] !== 'V' || g.V[1] !== 'V') extras.push(`${g.V[0]}${g.V[1]}`);
  return extras.length ? `${base} ${extras.join(' ')}` : base;
}

function expandUnknown(locus: keyof ParsedGenotype, pair: [string, string]): [string, string] {
  // For Punnett calculation, treat unknown second allele '_' as the dominant allele present (conservative default)
  const [a, b] = pair;
  if (b === '_') return [a, a];
  if (a === '_') return [b, b];
  return [a, b];
}

function crossLocus(
  locus: keyof ParsedGenotype,
  p1: [string, string],
  p2: [string, string]
): Array<{ pair: [string, string]; prob: number }> {
  const [a1, a2] = expandUnknown(locus, p1);
  const [b1, b2] = expandUnknown(locus, p2);
  const counts = new Map<string, { pair: [string, string]; count: number }>();

  for (const x of [a1, a2]) {
    for (const y of [b1, b2]) {
      const sorted = sortPair(locus, x, y);
      const key = `${sorted[0]}|${sorted[1]}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { pair: sorted, count: 1 });
    }
  }

  return Array.from(counts.values()).map((v) => ({
    pair: v.pair,
    prob: v.count / 4,
  }));
}

export function describePhenotype(g: ParsedGenotype): string {
  // Blue-Eyed White overrides everything
  if (g.V[0] === 'v' && g.V[1] === 'v') return 'Blue-Eyed White (BEW)';

  // Ruby-Eyed White (Albino)
  if (g.C[0] === 'c' && g.C[1] === 'c') return 'Ruby-Eyed White (REW)';

  const isBlack = g.B[0] === 'B';
  const isDense = g.D[0] === 'D';

  // Broken / Charlie pattern prefix
  let patternPrefix = '';
  if (g.En[0] === 'En' && g.En[1] === 'En') patternPrefix = 'Charlie ';
  else if (g.En[0] === 'En') patternPrefix = 'Broken ';

  const viennaNote = g.V[0] === 'V' && g.V[1] === 'v' ? ' (Vienna Carrier)' : '';

  // Base pigment name
  const baseColor = isBlack
    ? isDense
      ? 'Black'
      : 'Blue'
    : isDense
      ? 'Chocolate'
      : 'Lilac';

  // Himalayan / Pointed White
  if (g.C[0] === 'ch') {
    return `${patternPrefix}${baseColor} Pointed White (Himalayan)${viennaNote}`;
  }

  // Non-extension (ee) -> Tort / Red / Orange / Fawn / Cream / Frosty / Sable Point
  if (g.E[0] === 'e' && g.E[1] === 'e') {
    if (g.C[0] === 'cchl') {
      return `${patternPrefix}${isDense ? 'Sable Point' : 'Smoke Pearl Point'}${viennaNote}`;
    }
    if (g.C[0] === 'cchd') {
      return `${patternPrefix}Frosty (Ermine)${viennaNote}`;
    }
    if (g.A[0] === 'A') {
      if (isBlack && isDense) return `${patternPrefix}Orange / Red${viennaNote}`;
      if (isBlack && !isDense) return `${patternPrefix}Fawn / Cream${viennaNote}`;
      if (!isBlack && isDense) return `${patternPrefix}Chocolate Orange${viennaNote}`;
      return `${patternPrefix}Cream${viennaNote}`;
    }
    return `${patternPrefix}${baseColor} Tortoiseshell${viennaNote}`;
  }

  // Harlequin (ej)
  if (g.E[0] === 'ej') {
    return `${patternPrefix}${baseColor} Harlequin / Tricolor${viennaNote}`;
  }

  // Shaded (cchl)
  if (g.C[0] === 'cchl') {
    if (g.A[0] === 'A') {
      return `${patternPrefix}${isDense ? 'Sable Agouti' : 'Smoke Pearl Agouti'}${viennaNote}`;
    }
    if (g.A[0] === 'at') {
      return `${patternPrefix}${isDense ? 'Sable Marten' : 'Smoke Pearl Marten'}${viennaNote}`;
    }
    const isSeal = g.C[1] === 'cchl';
    if (isBlack && isDense) return `${patternPrefix}${isSeal ? 'Seal' : 'Siamese Sable'}${viennaNote}`;
    if (isBlack && !isDense) return `${patternPrefix}Smoke Pearl${viennaNote}`;
    return `${patternPrefix}${baseColor} Shaded${viennaNote}`;
  }

  // Chinchilla (cchd)
  if (g.C[0] === 'cchd') {
    if (g.A[0] === 'A') {
      if (isBlack && isDense) return `${patternPrefix}Chinchilla${viennaNote}`;
      if (isBlack && !isDense) return `${patternPrefix}Squirrel${viennaNote}`;
      if (!isBlack && isDense) return `${patternPrefix}Chocolate Chinchilla${viennaNote}`;
      return `${patternPrefix}Lilac Chinchilla${viennaNote}`;
    }
    if (g.A[0] === 'at') {
      return `${patternPrefix}${baseColor} Silver Marten${viennaNote}`;
    }
    return `${patternPrefix}${baseColor}${viennaNote}`;
  }

  // Full color (C)
  // Steel modifier (Es)
  const steelSuffix = g.E[0] === 'Es' ? ' Steel' : '';

  if (g.A[0] === 'A') {
    if (steelSuffix) return `${patternPrefix}${baseColor}${steelSuffix}${viennaNote}`;
    if (isBlack && isDense) return `${patternPrefix}Chestnut Agouti / Castor${viennaNote}`;
    if (isBlack && !isDense) return `${patternPrefix}Opal${viennaNote}`;
    if (!isBlack && isDense) return `${patternPrefix}Chocolate Agouti / Amber${viennaNote}`;
    return `${patternPrefix}Lynx${viennaNote}`;
  }

  if (g.A[0] === 'at') {
    return `${patternPrefix}${baseColor} Otter${viennaNote}`;
  }

  return `${patternPrefix}${baseColor}${viennaNote}`;
}

export function predictOffspringColors(
  sireGenotypeStr: string | null | undefined,
  damGenotypeStr: string | null | undefined
): PredictedOutcome[] {
  const sire = parseGenotype(sireGenotypeStr);
  const dam = parseGenotype(damGenotypeStr);

  const loci: Array<keyof ParsedGenotype> = ['A', 'B', 'C', 'D', 'E', 'En', 'V'];
  const dists = loci.map((l) => ({ locus: l, outcomes: crossLocus(l, sire[l], dam[l]) }));

  const grouped = new Map<string, { prob: number; sampleGenotype: string }>();

  function recurse(idx: number, current: Partial<ParsedGenotype>, prob: number) {
    if (idx === dists.length) {
      const full = current as ParsedGenotype;
      const phenotype = describePhenotype(full);
      const existing = grouped.get(phenotype);
      if (existing) {
        existing.prob += prob;
      } else {
        grouped.set(phenotype, { prob, sampleGenotype: formatGenotype(full) });
      }
      return;
    }

    const { locus, outcomes } = dists[idx];
    for (const o of outcomes) {
      current[locus] = o.pair;
      recurse(idx + 1, current, prob * o.prob);
    }
  }

  recurse(0, {}, 1);

  return Array.from(grouped.entries())
    .map(([phenotype, data]) => ({
      phenotype,
      genotypeSummary: data.sampleGenotype,
      probability: Math.round(data.prob * 1000) / 10,
    }))
    .filter((o) => o.probability > 0)
    .sort((a, b) => b.probability - a.probability);
}

export interface RabbitVarietyEntry {
  name: string;
  genotype: string;
  group: 'Self' | 'Shaded' | 'Agouti' | 'Wide Band' | 'Tan Pattern' | 'Ticked / Steel' | 'Harlequin / Tricolor' | 'Broken';
  aliases?: string[];
  allowBrokenPrefix?: boolean;
}

export const RABBIT_VARIETY_CATALOG: RabbitVarietyEntry[] = [
  // Self
  { name: 'Black', genotype: 'aa B_ C_ D_ E_', group: 'Self', aliases: ['Self Black'], allowBrokenPrefix: true },
  { name: 'Blue', genotype: 'aa B_ C_ dd E_', group: 'Self', aliases: ['Self Blue'], allowBrokenPrefix: true },
  { name: 'Chocolate', genotype: 'aa bb C_ D_ E_', group: 'Self', aliases: ['Self Chocolate'], allowBrokenPrefix: true },
  { name: 'Lilac', genotype: 'aa bb C_ dd E_', group: 'Self', aliases: ['Self Lilac'], allowBrokenPrefix: true },
  { name: 'Ruby-Eyed White (REW)', genotype: '__ __ cc __ __', group: 'Self', aliases: ['REW', 'Ruby-Eyed White', 'Ruby Eyed White', 'White (REW)', 'Albino'], allowBrokenPrefix: false },
  { name: 'Blue-Eyed White (BEW)', genotype: '__ __ __ __ __ vv', group: 'Self', aliases: ['BEW', 'Blue-Eyed White', 'Blue Eyed White', 'White (BEW)'], allowBrokenPrefix: false },

  // Shaded & Tort
  { name: 'Black Tort', genotype: 'aa B_ C_ D_ ee', group: 'Shaded', aliases: ['Tort', 'Tortoiseshell', 'Black Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Blue Tort', genotype: 'aa B_ C_ dd ee', group: 'Shaded', aliases: ['Blue Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Chocolate Tort', genotype: 'aa bb C_ D_ ee', group: 'Shaded', aliases: ['Chocolate Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Lilac Tort', genotype: 'aa bb C_ dd ee', group: 'Shaded', aliases: ['Lilac Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Siamese Sable', genotype: 'aa B_ cchl_ D_ E_', group: 'Shaded', aliases: ['Sable'], allowBrokenPrefix: true },
  { name: 'Seal', genotype: 'aa B_ cchlcchl D_ E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Smoke Pearl', genotype: 'aa B_ cchl_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Sable Point', genotype: 'aa B_ cchl_ D_ ee', group: 'Shaded', aliases: ['Siamese Sable Point'], allowBrokenPrefix: true },
  { name: 'Smoke Pearl Point', genotype: 'aa B_ cchl_ dd ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Frosty', genotype: 'A_ B_ cchd_ D_ ee', group: 'Shaded', aliases: ['Ermine', 'Frosted Pearl', 'Frosty (Ermine)'], allowBrokenPrefix: true },
  { name: 'Sallander', genotype: 'aa B_ cchd_ D_ ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Black Pointed White', genotype: 'aa B_ ch_ D_ E_', group: 'Shaded', aliases: ['Himalayan', 'Black Himalayan', 'Californian', 'Pointed White'], allowBrokenPrefix: true },
  { name: 'Blue Pointed White', genotype: 'aa B_ ch_ dd E_', group: 'Shaded', aliases: ['Blue Himalayan'], allowBrokenPrefix: true },
  { name: 'Chocolate Pointed White', genotype: 'aa bb ch_ D_ E_', group: 'Shaded', aliases: ['Chocolate Himalayan'], allowBrokenPrefix: true },
  { name: 'Lilac Pointed White', genotype: 'aa bb ch_ dd E_', group: 'Shaded', aliases: ['Lilac Himalayan'], allowBrokenPrefix: true },

  // Agouti
  { name: 'Chestnut Agouti', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Chestnut', 'Castor', 'Agouti', 'Chestnut Agouti / Castor'], allowBrokenPrefix: true },
  { name: 'Opal', genotype: 'A_ B_ C_ dd E_', group: 'Agouti', aliases: ['Blue Agouti'], allowBrokenPrefix: true },
  { name: 'Chocolate Agouti', genotype: 'A_ bb C_ D_ E_', group: 'Agouti', aliases: ['Amber', 'Cinnamon Agouti', 'Chocolate Agouti / Amber'], allowBrokenPrefix: true },
  { name: 'Lynx', genotype: 'A_ bb C_ dd E_', group: 'Agouti', aliases: ['Lilac Agouti'], allowBrokenPrefix: true },
  { name: 'Chinchilla', genotype: 'A_ B_ cchd_ D_ E_', group: 'Agouti', aliases: ['Black Chinchilla', 'Chin'], allowBrokenPrefix: true },
  { name: 'Squirrel', genotype: 'A_ B_ cchd_ dd E_', group: 'Agouti', aliases: ['Blue Chinchilla'], allowBrokenPrefix: true },
  { name: 'Chocolate Chinchilla', genotype: 'A_ bb cchd_ D_ E_', group: 'Agouti', aliases: ['Chocolate Chin'], allowBrokenPrefix: true },
  { name: 'Lilac Chinchilla', genotype: 'A_ bb cchd_ dd E_', group: 'Agouti', aliases: ['Lilac Chin'], allowBrokenPrefix: true },
  { name: 'Sable Agouti', genotype: 'A_ B_ cchl_ D_ E_', group: 'Agouti', aliases: ['Sable Chin'], allowBrokenPrefix: true },
  { name: 'Smoke Pearl Agouti', genotype: 'A_ B_ cchl_ dd E_', group: 'Agouti', allowBrokenPrefix: true },

  // Wide Band / Non-Extension Agouti
  { name: 'Orange', genotype: 'A_ B_ C_ D_ ee', group: 'Wide Band', aliases: ['Orange / Red'], allowBrokenPrefix: true },
  { name: 'Red', genotype: 'A_ B_ C_ D_ ee', group: 'Wide Band', allowBrokenPrefix: true },
  { name: 'Fawn', genotype: 'A_ B_ C_ dd ee', group: 'Wide Band', aliases: ['Fawn / Cream'], allowBrokenPrefix: true },
  { name: 'Cream', genotype: 'A_ B_ C_ dd ee', group: 'Wide Band', allowBrokenPrefix: true },
  { name: 'Chocolate Orange', genotype: 'A_ bb C_ D_ ee', group: 'Wide Band', aliases: ['Chocolate Fawn'], allowBrokenPrefix: true },

  // Tan Pattern (Otter / Marten / Fox)
  { name: 'Black Otter', genotype: 'at_ B_ C_ D_ E_', group: 'Tan Pattern', aliases: ['Otter'], allowBrokenPrefix: true },
  { name: 'Blue Otter', genotype: 'at_ B_ C_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Chocolate Otter', genotype: 'at_ bb C_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Lilac Otter', genotype: 'at_ bb C_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Black Silver Marten', genotype: 'at_ B_ cchd_ D_ E_', group: 'Tan Pattern', aliases: ['Silver Marten'], allowBrokenPrefix: true },
  { name: 'Blue Silver Marten', genotype: 'at_ B_ cchd_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Chocolate Silver Marten', genotype: 'at_ bb cchd_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Lilac Silver Marten', genotype: 'at_ bb cchd_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Sable Marten', genotype: 'at_ B_ cchl_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Smoke Pearl Marten', genotype: 'at_ B_ cchl_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Black Fox', genotype: 'at_ B_ C_ D_ ee', group: 'Tan Pattern', aliases: ['Fox'], allowBrokenPrefix: true },
  { name: 'Blue Fox', genotype: 'at_ B_ C_ dd ee', group: 'Tan Pattern', allowBrokenPrefix: true },

  // Ticked / Steel
  { name: 'Black Gold-Tipped Steel', genotype: 'A_ B_ C_ D_ Es_', group: 'Ticked / Steel', aliases: ['Black Steel', 'Gold-Tipped Steel', 'Gold Tipped Steel', 'Steel'], allowBrokenPrefix: true },
  { name: 'Black Silver-Tipped Steel', genotype: 'A_ B_ cchd_ D_ Es_', group: 'Ticked / Steel', aliases: ['Silver-Tipped Steel', 'Silver Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Blue Steel', genotype: 'A_ B_ C_ dd Es_', group: 'Ticked / Steel', aliases: ['Blue Gold-Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Chocolate Steel', genotype: 'A_ bb C_ D_ Es_', group: 'Ticked / Steel', allowBrokenPrefix: true },
  { name: 'Lilac Steel', genotype: 'A_ bb C_ dd Es_', group: 'Ticked / Steel', allowBrokenPrefix: true },

  // Harlequin / Magpie / Tricolor
  { name: 'Black Harlequin', genotype: 'A_ B_ C_ D_ ej_', group: 'Harlequin / Tricolor', aliases: ['Harlequin', 'Black Japanese', 'Japanese Harlequin'], allowBrokenPrefix: true },
  { name: 'Blue Harlequin', genotype: 'A_ B_ C_ dd ej_', group: 'Harlequin / Tricolor', aliases: ['Blue Japanese'], allowBrokenPrefix: true },
  { name: 'Chocolate Harlequin', genotype: 'A_ bb C_ D_ ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Lilac Harlequin', genotype: 'A_ bb C_ dd ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Black Magpie', genotype: 'A_ B_ cchd_ D_ ej_', group: 'Harlequin / Tricolor', aliases: ['Magpie'], allowBrokenPrefix: true },
  { name: 'Blue Magpie', genotype: 'A_ B_ cchd_ dd ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Black Tricolor', genotype: 'A_ B_ C_ D_ ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Tricolor', 'Tri', 'Black Tri'], allowBrokenPrefix: false },
  { name: 'Blue Tricolor', genotype: 'A_ B_ C_ dd ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Blue Tri'], allowBrokenPrefix: false },
  { name: 'Chocolate Tricolor', genotype: 'A_ bb C_ D_ ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Chocolate Tri'], allowBrokenPrefix: false },
  { name: 'Lilac Tricolor', genotype: 'A_ bb C_ dd ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Lilac Tri'], allowBrokenPrefix: false },
];

function normalizeVarietyKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/[^a-z0-9\s/-]/g, ' ')
    .replace(/[-/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function appendBrokenAllele(genotype: string, allele: 'Enen' | 'EnEn'): string {
  if (/\ben/i.test(genotype)) return genotype;
  return `${genotype} ${allele}`;
}

export function lookupRabbitVariety(input: string | null | undefined): RabbitVarietyEntry | null {
  const cleaned = normalizeVarietyKey(input || '');
  if (!cleaned) return null;

  let patternPrefix: 'Broken' | 'Charlie' | null = null;
  let baseQuery = cleaned;
  if (cleaned.startsWith('broken ')) {
    patternPrefix = 'Broken';
    baseQuery = cleaned.slice(7).trim();
  } else if (cleaned.startsWith('charlie ')) {
    patternPrefix = 'Charlie';
    baseQuery = cleaned.slice(8).trim();
  }

  for (const entry of RABBIT_VARIETY_CATALOG) {
    const names = [entry.name, ...(entry.aliases || [])].map(normalizeVarietyKey);
    if (names.includes(baseQuery)) {
      if (patternPrefix) {
        if (entry.allowBrokenPrefix === false) return null;
        return {
          ...entry,
          name: `${patternPrefix} ${entry.name}`,
          genotype: appendBrokenAllele(entry.genotype, patternPrefix === 'Charlie' ? 'EnEn' : 'Enen'),
          group: 'Broken',
        };
      }
      return entry;
    }
  }
  return null;
}

export function searchRabbitVarieties(query: string, limit = 16): RabbitVarietyEntry[] {
  const cleaned = normalizeVarietyKey(query);
  if (!cleaned) {
    return RABBIT_VARIETY_CATALOG.slice(0, limit);
  }

  let patternPrefix: 'Broken' | 'Charlie' | null = null;
  let baseQuery = cleaned;
  if (cleaned === 'broken' || cleaned.startsWith('broken ')) {
    patternPrefix = 'Broken';
    baseQuery = cleaned.slice(6).trim();
  } else if (cleaned === 'charlie' || cleaned.startsWith('charlie ')) {
    patternPrefix = 'Charlie';
    baseQuery = cleaned.slice(7).trim();
  }

  const results: Array<{ entry: RabbitVarietyEntry; score: number }> = [];
  for (const item of RABBIT_VARIETY_CATALOG) {
    if (patternPrefix && item.allowBrokenPrefix === false) continue;

    const candidate: RabbitVarietyEntry = patternPrefix
      ? {
          ...item,
          name: `${patternPrefix} ${item.name}`,
          genotype: appendBrokenAllele(item.genotype, patternPrefix === 'Charlie' ? 'EnEn' : 'Enen'),
          group: 'Broken',
        }
      : item;

    if (patternPrefix && !baseQuery) {
      results.push({ entry: candidate, score: 1 });
      continue;
    }

    const searchTerms = [item.name, ...(item.aliases || [])].map(normalizeVarietyKey);
    let bestScore = 999;
    for (const term of searchTerms) {
      if (term === baseQuery) bestScore = Math.min(bestScore, 0);
      else if (term.startsWith(baseQuery)) bestScore = Math.min(bestScore, 1);
      else if (term.includes(baseQuery)) bestScore = Math.min(bestScore, 2);
      else if (baseQuery.split(' ').every((w) => term.includes(w))) bestScore = Math.min(bestScore, 3);
    }

    if (bestScore < 999) {
      results.push({ entry: candidate, score: bestScore });
    }
  }

  results.sort((a, b) => a.score - b.score || a.entry.name.localeCompare(b.entry.name));
  return results.slice(0, limit).map((r) => r.entry);
}
