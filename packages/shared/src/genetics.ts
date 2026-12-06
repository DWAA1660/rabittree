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
