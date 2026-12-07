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
  carrierNotes?: string[];
}

export interface HiddenRecessiveOutcome {
  phenotype: string;
  genotypeSummary: string;
  requires: string;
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

export function describeCarriers(g: ParsedGenotype): string[] {
  const notes: string[] = [];
  if (g.A[0] === 'A' && g.A[1] === 'a') notes.push('Self (a)');
  if (g.A[0] === 'A' && g.A[1] === 'at') notes.push('Otter/Tan (at)');
  if (g.A[0] === 'at' && g.A[1] === 'a') notes.push('Self (a)');
  if (g.B[0] === 'B' && g.B[1] === 'b') notes.push('Chocolate (b)');
  if (g.C[0] === 'C' && g.C[1] === 'cchd') notes.push('Chinchilla (cchd)');
  if (g.C[0] === 'C' && g.C[1] === 'cchl') notes.push('Shaded/Sable (cchl)');
  if (g.C[0] === 'C' && g.C[1] === 'ch') notes.push('Pointed White (ch)');
  if (g.C[0] === 'C' && g.C[1] === 'c') notes.push('REW (c)');
  if (g.D[0] === 'D' && g.D[1] === 'd') notes.push('Blue/Dilute (d)');
  if (g.E[0] === 'E' && g.E[1] === 'e') notes.push('Non-Extension (e)');
  if (g.E[0] === 'E' && g.E[1] === 'ej') notes.push('Harlequin (ej)');
  if (g.V[0] === 'V' && g.V[1] === 'v') notes.push('Vienna/BEW (v)');
  return notes;
}

function formatOffspringGenotypeWithUnknowns(
  sample: ParsedGenotype,
  sire: ParsedGenotype,
  dam: ParsedGenotype
): string {
  // If both parents had an unknown '_' on a dominant locus (e.g. B_ x B_), keep B_ rather than falsely claiming BB
  const keepUnknown = (locus: keyof ParsedGenotype): [string, string] => {
    const pair = sample[locus];
    if (
      pair[0] === pair[1] &&
      (sire[locus][1] === '_' || sire[locus][0] === '_') &&
      (dam[locus][1] === '_' || dam[locus][0] === '_')
    ) {
      return [pair[0], '_'];
    }
    return pair;
  };
  return formatGenotype({
    A: keepUnknown('A'),
    B: keepUnknown('B'),
    C: keepUnknown('C'),
    D: keepUnknown('D'),
    E: keepUnknown('E'),
    En: sample.En,
    V: sample.V,
  });
}

export function predictOffspringColors(
  sireGenotypeStr: string | null | undefined,
  damGenotypeStr: string | null | undefined
): PredictedOutcome[] {
  const sire = parseGenotype(sireGenotypeStr);
  const dam = parseGenotype(damGenotypeStr);

  const loci: Array<keyof ParsedGenotype> = ['A', 'B', 'C', 'D', 'E', 'En', 'V'];
  const dists = loci.map((l) => ({ locus: l, outcomes: crossLocus(l, sire[l], dam[l]) }));

  const grouped = new Map<string, { prob: number; sampleGenotype: string; carrierNotes: string[] }>();

  function recurse(idx: number, current: Partial<ParsedGenotype>, prob: number) {
    if (idx === dists.length) {
      const full = current as ParsedGenotype;
      const phenotype = describePhenotype(full);
      const existing = grouped.get(phenotype);
      if (existing) {
        existing.prob += prob;
      } else {
        grouped.set(phenotype, {
          prob,
          sampleGenotype: formatOffspringGenotypeWithUnknowns(full, sire, dam),
          carrierNotes: describeCarriers(full),
        });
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
      carrierNotes: data.carrierNotes,
    }))
    .filter((o) => o.probability > 0)
    .sort((a, b) => b.probability - a.probability);
}

/**
 * Evaluates additional coat colors that are genetically possible if either parent's unknown '_'
 * alleles hide common recessives (e.g. a, b, d, e, cchl, cchd, ch, c).
 */
export function predictHiddenRecessivePossibilities(
  sireGenotypeStr: string | null | undefined,
  damGenotypeStr: string | null | undefined
): HiddenRecessiveOutcome[] {
  const sire = parseGenotype(sireGenotypeStr);
  const dam = parseGenotype(damGenotypeStr);

  const guaranteed = new Set(predictOffspringColors(sireGenotypeStr, damGenotypeStr).map((o) => o.phenotype));
  const found = new Map<string, HiddenRecessiveOutcome>();

  const hasUnknown = (pair: [string, string]) => pair[0] === '_' || pair[1] === '_';
  const hasAllele = (pair: [string, string], allele: string) => pair[0] === allele || pair[1] === allele;

  type Scenario = {
    sirePatch?: Partial<ParsedGenotype>;
    damPatch?: Partial<ParsedGenotype>;
    label: string;
  };

  const singleScenarios: Scenario[] = [];

  // A locus: Self (a) or Otter/Tan (at)
  if (hasUnknown(sire.A) && (hasAllele(dam.A, 'a') || hasUnknown(dam.A))) {
    singleScenarios.push({
      sirePatch: { A: sortPair('A', sire.A[0], 'a') },
      damPatch: hasUnknown(dam.A) ? { A: sortPair('A', dam.A[0], 'a') } : undefined,
      label: hasUnknown(dam.A) ? 'Both carry Self (a)' : 'Sire carries Self (a)',
    });
  } else if (hasUnknown(dam.A) && hasAllele(sire.A, 'a')) {
    singleScenarios.push({
      damPatch: { A: sortPair('A', dam.A[0], 'a') },
      label: 'Dam carries Self (a)',
    });
  }

  // D locus: Blue / Dilute (d)
  if (hasUnknown(sire.D) && (hasAllele(dam.D, 'd') || hasUnknown(dam.D))) {
    singleScenarios.push({
      sirePatch: { D: ['D', 'd'] },
      damPatch: hasUnknown(dam.D) ? { D: ['D', 'd'] } : undefined,
      label: hasUnknown(dam.D) ? 'Both carry Blue/Dilute (d)' : 'Sire carries Blue/Dilute (d)',
    });
  } else if (hasUnknown(dam.D) && hasAllele(sire.D, 'd')) {
    singleScenarios.push({
      damPatch: { D: ['D', 'd'] },
      label: 'Dam carries Blue/Dilute (d)',
    });
  }

  // E locus: Non-extension (e) -> Tort / Orange / Fawn / Cream
  if (hasUnknown(sire.E) && (hasAllele(dam.E, 'e') || hasUnknown(dam.E))) {
    singleScenarios.push({
      sirePatch: { E: sortPair('E', sire.E[0], 'e') },
      damPatch: hasUnknown(dam.E) ? { E: sortPair('E', dam.E[0], 'e') } : undefined,
      label: hasUnknown(dam.E) ? 'Both carry Non-Extension (e)' : 'Sire carries Non-Extension (e)',
    });
  } else if (hasUnknown(dam.E) && hasAllele(sire.E, 'e')) {
    singleScenarios.push({
      damPatch: { E: sortPair('E', dam.E[0], 'e') },
      label: 'Dam carries Non-Extension (e)',
    });
  }

  // B locus: Chocolate (b)
  if (hasUnknown(sire.B) && (hasAllele(dam.B, 'b') || hasUnknown(dam.B))) {
    singleScenarios.push({
      sirePatch: { B: ['B', 'b'] },
      damPatch: hasUnknown(dam.B) ? { B: ['B', 'b'] } : undefined,
      label: hasUnknown(dam.B) ? 'Both carry Chocolate (b)' : 'Sire carries Chocolate (b)',
    });
  } else if (hasUnknown(dam.B) && hasAllele(sire.B, 'b')) {
    singleScenarios.push({
      damPatch: { B: ['B', 'b'] },
      label: 'Dam carries Chocolate (b)',
    });
  }

  // C locus: REW (c) or Chinchilla (cchd) or Shaded (cchl)
  if ((hasUnknown(sire.C) || hasAllele(sire.C, 'c')) && (hasUnknown(dam.C) || hasAllele(dam.C, 'c'))) {
    if (hasUnknown(sire.C) || hasUnknown(dam.C)) {
      singleScenarios.push({
        sirePatch: hasUnknown(sire.C) ? { C: sortPair('C', sire.C[0], 'c') } : undefined,
        damPatch: hasUnknown(dam.C) ? { C: sortPair('C', dam.C[0], 'c') } : undefined,
        label:
          hasUnknown(sire.C) && hasUnknown(dam.C)
            ? 'Both carry REW (c)'
            : hasUnknown(sire.C)
              ? 'Sire carries REW (c)'
              : 'Dam carries REW (c)',
      });
    }
  }

  // Test single-locus scenarios first, then pairwise combinations of the top 3 (A, D, E)
  const testScenario = (sc: Scenario) => {
    const modSire: ParsedGenotype = { ...sire, ...sc.sirePatch };
    const modDam: ParsedGenotype = { ...dam, ...sc.damPatch };
    const outcomes = predictOffspringColors(formatGenotype(modSire), formatGenotype(modDam));
    for (const o of outcomes) {
      if (!guaranteed.has(o.phenotype) && !found.has(o.phenotype)) {
        found.set(o.phenotype, {
          phenotype: o.phenotype,
          genotypeSummary: o.genotypeSummary,
          requires: sc.label,
        });
      }
    }
  };

  for (const sc of singleScenarios) {
    testScenario(sc);
  }

  // Pairwise combinations (e.g. Sire carries a + Dam carries d -> Blue; Sire carries a + Dam carries e -> Black Tort)
  const coreScenarios = singleScenarios.slice(0, 4);
  for (let i = 0; i < coreScenarios.length; i++) {
    for (let j = i + 1; j < coreScenarios.length; j++) {
      testScenario({
        sirePatch: { ...coreScenarios[i].sirePatch, ...coreScenarios[j].sirePatch },
        damPatch: { ...coreScenarios[i].damPatch, ...coreScenarios[j].damPatch },
        label: `${coreScenarios[i].label} + ${coreScenarios[j].label}`,
      });
    }
  }

  return Array.from(found.values()).slice(0, 12);
}

export interface RabbitVarietyEntry {
  name: string;
  genotype: string;
  group:
    | 'Self'
    | 'Shaded'
    | 'Agouti'
    | 'Wide Band'
    | 'Tan Pattern'
    | 'Ticked / Steel'
    | 'Harlequin / Tricolor'
    | 'Marked / Patterned'
    | 'Broken';
  aliases?: string[];
  allowBrokenPrefix?: boolean;
}

export const RABBIT_VARIETY_CATALOG: RabbitVarietyEntry[] = [
  // ── Self ──────────────────────────────────────────────────────────────────
  { name: 'Black', genotype: 'aa B_ C_ D_ E_', group: 'Self', aliases: ['Self Black'], allowBrokenPrefix: true },
  { name: 'Blue', genotype: 'aa B_ C_ dd E_', group: 'Self', aliases: ['Self Blue'], allowBrokenPrefix: true },
  { name: 'Chocolate', genotype: 'aa bb C_ D_ E_', group: 'Self', aliases: ['Self Chocolate'], allowBrokenPrefix: true },
  { name: 'Lilac', genotype: 'aa bb C_ dd E_', group: 'Self', aliases: ['Self Lilac'], allowBrokenPrefix: true },
  { name: 'Ruby-Eyed White (REW)', genotype: '__ __ cc __ __', group: 'Self', aliases: ['REW', 'Ruby-Eyed White', 'Ruby Eyed White', 'White (REW)', 'Albino'], allowBrokenPrefix: false },
  { name: 'White', genotype: '__ __ cc __ __', group: 'Self', aliases: ['New Zealand White', 'Florida White', 'Flemish White'], allowBrokenPrefix: false },
  { name: 'Blue-Eyed White (BEW)', genotype: '__ __ __ __ __ vv', group: 'Self', aliases: ['BEW', 'Blue-Eyed White', 'Blue Eyed White', 'White (BEW)'], allowBrokenPrefix: false },

  // ── Shaded & Tortoiseshell ────────────────────────────────────────────────
  { name: 'Black Tort', genotype: 'aa B_ C_ D_ ee', group: 'Shaded', aliases: ['Tort', 'Tortoiseshell', 'Black Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Blue Tort', genotype: 'aa B_ C_ dd ee', group: 'Shaded', aliases: ['Blue Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Chocolate Tort', genotype: 'aa bb C_ D_ ee', group: 'Shaded', aliases: ['Chocolate Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Lilac Tort', genotype: 'aa bb C_ dd ee', group: 'Shaded', aliases: ['Lilac Tortoiseshell'], allowBrokenPrefix: true },
  { name: 'Siamese Sable', genotype: 'aa B_ cchl_ D_ E_', group: 'Shaded', aliases: ['Sable', 'American Sable'], allowBrokenPrefix: true },
  { name: 'Siamese', genotype: 'aa B_ cchl_ D_ E_', group: 'Shaded', aliases: ['Satin Siamese'], allowBrokenPrefix: true },
  { name: 'Seal', genotype: 'aa B_ cchlcchl D_ E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Blue Seal', genotype: 'aa B_ cchlcchl dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Smoke Pearl', genotype: 'aa B_ cchl_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Chocolate Sable', genotype: 'aa bb cchl_ D_ E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Lilac Sable', genotype: 'aa bb cchl_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Sable Point', genotype: 'aa B_ cchl_ D_ ee', group: 'Shaded', aliases: ['Siamese Sable Point'], allowBrokenPrefix: true },
  { name: 'Smoke Pearl Point', genotype: 'aa B_ cchl_ dd ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Chocolate Sable Point', genotype: 'aa bb cchl_ D_ ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Lilac Sable Point', genotype: 'aa bb cchl_ dd ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Pearl', genotype: 'A_ B_ cchl_ D_ ee', group: 'Shaded', aliases: ['Satin Pearl', 'Angora Pearl'], allowBrokenPrefix: true },
  { name: 'Frosty', genotype: 'A_ B_ cchd_ D_ ee', group: 'Shaded', aliases: ['Ermine', 'Frosted Pearl', 'Frosty (Ermine)'], allowBrokenPrefix: true },
  { name: 'Blue Frosty', genotype: 'A_ B_ cchd_ dd ee', group: 'Shaded', aliases: ['Blue Ermine'], allowBrokenPrefix: true },
  { name: 'Chocolate Frosty', genotype: 'A_ bb cchd_ D_ ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Lilac Frosty', genotype: 'A_ bb cchd_ dd ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Sallander', genotype: 'aa B_ cchd_ D_ ee', group: 'Shaded', aliases: ['Black Sallander'], allowBrokenPrefix: true },
  { name: 'Blue Sallander', genotype: 'aa B_ cchd_ dd ee', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Californian', genotype: 'aa B_ ch_ D_ E_', group: 'Shaded', aliases: ['Californian Black'], allowBrokenPrefix: true },
  { name: 'Black Pointed White', genotype: 'aa B_ ch_ D_ E_', group: 'Shaded', aliases: ['Pointed White'], allowBrokenPrefix: true },
  { name: 'Blue Pointed White', genotype: 'aa B_ ch_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Chocolate Pointed White', genotype: 'aa bb ch_ D_ E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Lilac Pointed White', genotype: 'aa bb ch_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Black Himalayan', genotype: 'aa B_ ch_ D_ E_', group: 'Shaded', aliases: ['Himalayan'], allowBrokenPrefix: true },
  { name: 'Blue Himalayan', genotype: 'aa B_ ch_ dd E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Chocolate Himalayan', genotype: 'aa bb ch_ D_ E_', group: 'Shaded', allowBrokenPrefix: true },
  { name: 'Lilac Himalayan', genotype: 'aa bb ch_ dd E_', group: 'Shaded', allowBrokenPrefix: true },

  // ── Agouti (including all official ARBA breed-specific variety names) ─────
  { name: 'Chestnut Agouti', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Chestnut', 'Agouti', 'Chestnut Agouti / Castor'], allowBrokenPrefix: true },
  { name: 'Castor', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Castor Rex'], allowBrokenPrefix: true },
  { name: 'Copper', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Copper Satin'], allowBrokenPrefix: true },
  { name: 'Sandy', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Sandy Flemish'], allowBrokenPrefix: true },
  { name: 'Light Gray', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Light Grey', 'Gray', 'Grey'], allowBrokenPrefix: true },
  { name: 'Rufus', genotype: 'A_ B_ C_ D_ E_', group: 'Agouti', aliases: ['Belgian Hare Rufus', 'Rufus Red'], allowBrokenPrefix: true },
  { name: 'Opal', genotype: 'A_ B_ C_ dd E_', group: 'Agouti', aliases: ['Blue Agouti'], allowBrokenPrefix: true },
  { name: 'Chocolate Agouti', genotype: 'A_ bb C_ D_ E_', group: 'Agouti', aliases: ['Chocolate Agouti / Amber'], allowBrokenPrefix: true },
  { name: 'Amber', genotype: 'A_ bb C_ D_ E_', group: 'Agouti', aliases: ['Amber Rex'], allowBrokenPrefix: true },
  { name: 'Cinnamon', genotype: 'A_ bb C_ D_ E_', group: 'Agouti', aliases: ['Cinnamon Agouti'], allowBrokenPrefix: true },
  { name: 'Lynx', genotype: 'A_ bb C_ dd E_', group: 'Agouti', aliases: ['Lilac Agouti', 'Palomino Lynx'], allowBrokenPrefix: true },
  { name: 'Chinchilla', genotype: 'A_ B_ cchd_ D_ E_', group: 'Agouti', aliases: ['Black Chinchilla', 'Chin', 'Standard Chinchilla'], allowBrokenPrefix: true },
  { name: 'Squirrel', genotype: 'A_ B_ cchd_ dd E_', group: 'Agouti', aliases: ['Blue Chinchilla'], allowBrokenPrefix: true },
  { name: 'Chocolate Chinchilla', genotype: 'A_ bb cchd_ D_ E_', group: 'Agouti', aliases: ['Chocolate Chin'], allowBrokenPrefix: true },
  { name: 'Lilac Chinchilla', genotype: 'A_ bb cchd_ dd E_', group: 'Agouti', aliases: ['Lilac Chin'], allowBrokenPrefix: true },
  { name: 'Sable Agouti', genotype: 'A_ B_ cchl_ D_ E_', group: 'Agouti', aliases: ['Sable Chin', 'Sable Chinchilla'], allowBrokenPrefix: true },
  { name: 'Smoke Pearl Agouti', genotype: 'A_ B_ cchl_ dd E_', group: 'Agouti', allowBrokenPrefix: true },

  // ── Wide Band / Non-Extension Agouti ──────────────────────────────────────
  { name: 'Orange', genotype: 'A_ B_ C_ D_ ee', group: 'Wide Band', aliases: ['Orange / Red'], allowBrokenPrefix: true },
  { name: 'Red', genotype: 'A_ B_ C_ D_ ee', group: 'Wide Band', aliases: ['New Zealand Red', 'Thrianta', 'Satin Red'], allowBrokenPrefix: true },
  { name: 'Golden', genotype: 'A_ B_ C_ D_ ee', group: 'Wide Band', aliases: ['Golden Palomino', 'Palomino Golden'], allowBrokenPrefix: true },
  { name: 'Fawn', genotype: 'A_ B_ C_ dd ee', group: 'Wide Band', aliases: ['Fawn / Cream', 'Flemish Fawn'], allowBrokenPrefix: true },
  { name: 'Cream', genotype: 'A_ B_ C_ dd ee', group: 'Wide Band', allowBrokenPrefix: true },
  { name: 'Chocolate Orange', genotype: 'A_ bb C_ D_ ee', group: 'Wide Band', aliases: ['Chocolate Fawn'], allowBrokenPrefix: true },
  { name: 'Lilac Orange', genotype: 'A_ bb C_ dd ee', group: 'Wide Band', aliases: ['Lilac Fawn', 'Lilac Cream'], allowBrokenPrefix: true },

  // ── Tan Pattern (Otter / Tan / Marten / Fox) ──────────────────────────────
  { name: 'Black Otter', genotype: 'at_ B_ C_ D_ E_', group: 'Tan Pattern', aliases: ['Otter'], allowBrokenPrefix: true },
  { name: 'Blue Otter', genotype: 'at_ B_ C_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Chocolate Otter', genotype: 'at_ bb C_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Lilac Otter', genotype: 'at_ bb C_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Black Tan', genotype: 'atat B_ C_ D_ E_', group: 'Tan Pattern', aliases: ['Black & Tan', 'Black and Tan'], allowBrokenPrefix: true },
  { name: 'Blue Tan', genotype: 'atat B_ C_ dd E_', group: 'Tan Pattern', aliases: ['Blue & Tan'], allowBrokenPrefix: true },
  { name: 'Chocolate Tan', genotype: 'atat bb C_ D_ E_', group: 'Tan Pattern', aliases: ['Chocolate & Tan'], allowBrokenPrefix: true },
  { name: 'Lilac Tan', genotype: 'atat bb C_ dd E_', group: 'Tan Pattern', aliases: ['Lilac & Tan'], allowBrokenPrefix: true },
  { name: 'Black Silver Marten', genotype: 'at_ B_ cchd_ D_ E_', group: 'Tan Pattern', aliases: ['Silver Marten'], allowBrokenPrefix: true },
  { name: 'Blue Silver Marten', genotype: 'at_ B_ cchd_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Chocolate Silver Marten', genotype: 'at_ bb cchd_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Lilac Silver Marten', genotype: 'at_ bb cchd_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Sable Marten', genotype: 'at_ B_ cchl_ D_ E_', group: 'Tan Pattern', aliases: ['Black Sable Marten'], allowBrokenPrefix: true },
  { name: 'Smoke Pearl Marten', genotype: 'at_ B_ cchl_ dd E_', group: 'Tan Pattern', aliases: ['Blue Sable Marten'], allowBrokenPrefix: true },
  { name: 'Chocolate Sable Marten', genotype: 'at_ bb cchl_ D_ E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Lilac Sable Marten', genotype: 'at_ bb cchl_ dd E_', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Sable Point Marten', genotype: 'at_ B_ cchl_ D_ ee', group: 'Tan Pattern', allowBrokenPrefix: true },
  { name: 'Black Fox', genotype: 'at_ B_ C_ D_ ee', group: 'Tan Pattern', aliases: ['Fox', 'Black Tort Otter'], allowBrokenPrefix: true },
  { name: 'Blue Fox', genotype: 'at_ B_ C_ dd ee', group: 'Tan Pattern', aliases: ['Blue Tort Otter'], allowBrokenPrefix: true },
  { name: 'Chocolate Fox', genotype: 'at_ bb C_ D_ ee', group: 'Tan Pattern', aliases: ['Chocolate Tort Otter'], allowBrokenPrefix: true },
  { name: 'Lilac Fox', genotype: 'at_ bb C_ dd ee', group: 'Tan Pattern', aliases: ['Lilac Tort Otter'], allowBrokenPrefix: true },

  // ── Ticked / Steel / Silver / D'Argent ────────────────────────────────────
  { name: 'Black Gold-Tipped Steel', genotype: 'A_ B_ C_ D_ Es_', group: 'Ticked / Steel', aliases: ['Black Steel', 'Gold-Tipped Steel', 'Gold Tipped Steel', 'Steel'], allowBrokenPrefix: true },
  { name: 'Black Silver-Tipped Steel', genotype: 'A_ B_ cchd_ D_ Es_', group: 'Ticked / Steel', aliases: ['Silver-Tipped Steel', 'Silver Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Steel Gray', genotype: 'A_ B_ C_ D_ Es_', group: 'Ticked / Steel', aliases: ['Steel Grey', 'Flemish Steel Gray'], allowBrokenPrefix: true },
  { name: 'Blue Steel', genotype: 'A_ B_ C_ dd Es_', group: 'Ticked / Steel', aliases: ['Blue Gold-Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Blue Silver-Tipped Steel', genotype: 'A_ B_ cchd_ dd Es_', group: 'Ticked / Steel', allowBrokenPrefix: true },
  { name: 'Chocolate Steel', genotype: 'A_ bb C_ D_ Es_', group: 'Ticked / Steel', aliases: ['Chocolate Gold-Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Chocolate Silver-Tipped Steel', genotype: 'A_ bb cchd_ D_ Es_', group: 'Ticked / Steel', allowBrokenPrefix: true },
  { name: 'Lilac Steel', genotype: 'A_ bb C_ dd Es_', group: 'Ticked / Steel', aliases: ['Lilac Gold-Tipped Steel'], allowBrokenPrefix: true },
  { name: 'Lilac Silver-Tipped Steel', genotype: 'A_ bb cchd_ dd Es_', group: 'Ticked / Steel', allowBrokenPrefix: true },
  { name: "Champagne d'Argent", genotype: 'aa B_ C_ D_ E_', group: 'Ticked / Steel', aliases: ['Champagne', 'Champagne DArgent'], allowBrokenPrefix: false },
  { name: "Creme d'Argent", genotype: 'A_ B_ C_ D_ ee', group: 'Ticked / Steel', aliases: ['Creme', 'Creme DArgent'], allowBrokenPrefix: false },
  { name: 'Argente Brun', genotype: 'aa bb C_ D_ E_', group: 'Ticked / Steel', aliases: ['Brun'], allowBrokenPrefix: false },
  { name: 'Silver Black', genotype: 'aa B_ C_ D_ E_', group: 'Ticked / Steel', aliases: ['Silver Fox Black'], allowBrokenPrefix: false },
  { name: 'Silver Brown', genotype: 'A_ B_ C_ D_ E_', group: 'Ticked / Steel', allowBrokenPrefix: false },
  { name: 'Silver Fawn', genotype: 'A_ B_ C_ D_ ee', group: 'Ticked / Steel', allowBrokenPrefix: false },
  { name: 'Silver Fox Chocolate', genotype: 'aa bb C_ D_ E_', group: 'Ticked / Steel', allowBrokenPrefix: false },

  // ── Harlequin / Magpie / Tricolor ─────────────────────────────────────────
  { name: 'Black Harlequin', genotype: 'A_ B_ C_ D_ ej_', group: 'Harlequin / Tricolor', aliases: ['Harlequin', 'Black Japanese', 'Japanese Harlequin'], allowBrokenPrefix: true },
  { name: 'Blue Harlequin', genotype: 'A_ B_ C_ dd ej_', group: 'Harlequin / Tricolor', aliases: ['Blue Japanese'], allowBrokenPrefix: true },
  { name: 'Chocolate Harlequin', genotype: 'A_ bb C_ D_ ej_', group: 'Harlequin / Tricolor', aliases: ['Chocolate Japanese'], allowBrokenPrefix: true },
  { name: 'Lilac Harlequin', genotype: 'A_ bb C_ dd ej_', group: 'Harlequin / Tricolor', aliases: ['Lilac Japanese'], allowBrokenPrefix: true },
  { name: 'Black Magpie', genotype: 'A_ B_ cchd_ D_ ej_', group: 'Harlequin / Tricolor', aliases: ['Magpie'], allowBrokenPrefix: true },
  { name: 'Blue Magpie', genotype: 'A_ B_ cchd_ dd ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Chocolate Magpie', genotype: 'A_ bb cchd_ D_ ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Lilac Magpie', genotype: 'A_ bb cchd_ dd ej_', group: 'Harlequin / Tricolor', allowBrokenPrefix: true },
  { name: 'Black Tricolor', genotype: 'A_ B_ C_ D_ ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Tricolor', 'Tri', 'Black Tri'], allowBrokenPrefix: false },
  { name: 'Blue Tricolor', genotype: 'A_ B_ C_ dd ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Blue Tri'], allowBrokenPrefix: false },
  { name: 'Chocolate Tricolor', genotype: 'A_ bb C_ D_ ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Chocolate Tri'], allowBrokenPrefix: false },
  { name: 'Lilac Tricolor', genotype: 'A_ bb C_ dd ej_ Enen', group: 'Harlequin / Tricolor', aliases: ['Lilac Tri'], allowBrokenPrefix: false },

  // ── Marked / Patterned Breeds (Dutch, English Spot, Checkered Giant, Hotot, Rhinelander) ──
  { name: 'Black Dutch', genotype: 'aa B_ C_ D_ E_', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Blue Dutch', genotype: 'aa B_ C_ dd E_', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Chocolate Dutch', genotype: 'aa bb C_ D_ E_', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Chinchilla Dutch', genotype: 'A_ B_ cchd_ D_ E_', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Gray Dutch', genotype: 'A_ B_ C_ D_ E_', group: 'Marked / Patterned', aliases: ['Grey Dutch'], allowBrokenPrefix: false },
  { name: 'Steel Dutch', genotype: 'A_ B_ C_ D_ Es_', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Tortoise Dutch', genotype: 'aa B_ C_ D_ ee', group: 'Marked / Patterned', aliases: ['Tort Dutch'], allowBrokenPrefix: false },
  { name: 'Black English Spot', genotype: 'aa B_ C_ D_ E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Blue English Spot', genotype: 'aa B_ C_ dd E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Chocolate English Spot', genotype: 'aa bb C_ D_ E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Lilac English Spot', genotype: 'aa bb C_ dd E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Gold English Spot', genotype: 'A_ B_ C_ D_ ee Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Gray English Spot', genotype: 'A_ B_ C_ D_ E_ Enen', group: 'Marked / Patterned', aliases: ['Grey English Spot'], allowBrokenPrefix: false },
  { name: 'Tortoise English Spot', genotype: 'aa B_ C_ D_ ee Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Black Checkered Giant', genotype: 'aa B_ C_ D_ E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Blue Checkered Giant', genotype: 'aa B_ C_ dd E_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
  { name: 'Black Band (Hotot)', genotype: 'aa B_ C_ D_ E_ EnEn', group: 'Marked / Patterned', aliases: ['Hotot', 'Blanc de Hotot', 'Dwarf Hotot Black'], allowBrokenPrefix: false },
  { name: 'Chocolate Band (Hotot)', genotype: 'aa bb C_ D_ E_ EnEn', group: 'Marked / Patterned', aliases: ['Dwarf Hotot Chocolate'], allowBrokenPrefix: false },
  { name: 'Black Rhinelander', genotype: 'A_ B_ C_ D_ ej_ Enen', group: 'Marked / Patterned', aliases: ['Rhinelander'], allowBrokenPrefix: false },
  { name: 'Blue Rhinelander', genotype: 'A_ B_ C_ dd ej_ Enen', group: 'Marked / Patterned', allowBrokenPrefix: false },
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

export interface BreedingRecipeScenario {
  title: string;
  chanceLabel: string;
  parent1Variety: string;
  parent1Genotype: string;
  parent2Variety: string;
  parent2Genotype: string;
  notes: string;
}

/**
 * Generate clear, genetically accurate parent pairing scenarios ("recipes") to produce
 * any ARBA recognized rabbit color, including multiple routes (like-to-like, carrier crosses, etc.).
 */
export function getBreedingRecipesForVariety(entry: RabbitVarietyEntry): BreedingRecipeScenario[] {
  const g = parseGenotype(entry.genotype);
  const name = entry.name;
  const scenarios: BreedingRecipeScenario[] = [];

  // Special case 1: Blue-Eyed White (vv)
  if (g.V[0] === 'v' && g.V[1] === 'v') {
    return [
      {
        title: 'BEW × BEW (Guaranteed)',
        chanceLabel: '100% BEW',
        parent1Variety: 'Blue-Eyed White (BEW)',
        parent1Genotype: '__ __ __ __ __ vv',
        parent2Variety: 'Blue-Eyed White (BEW)',
        parent2Genotype: '__ __ __ __ __ vv',
        notes: 'Both parents are homozygous Vienna (vv), so every kit will be Blue-Eyed White.',
      },
      {
        title: 'BEW × Vienna Carrier (VM / VC)',
        chanceLabel: '50% BEW',
        parent1Variety: 'Blue-Eyed White (BEW)',
        parent1Genotype: '__ __ __ __ __ vv',
        parent2Variety: 'Black',
        parent2Genotype: 'aa B_ C_ D_ E_ Vv',
        notes: 'A BEW bred to any Vienna-marked or Vienna-carrying rabbit (Vv) produces ~50% BEW and 50% Vienna carriers.',
      },
      {
        title: 'Two Vienna Carriers (Vv × Vv)',
        chanceLabel: '25% BEW',
        parent1Variety: 'Blue',
        parent1Genotype: 'aa B_ C_ dd E_ Vv',
        parent2Variety: 'Black',
        parent2Genotype: 'aa B_ C_ D_ E_ Vv',
        notes: 'Breeding two Vienna carriers (Vv) gives a 25% chance of BEW kits, 50% Vienna carriers, and 25% non-Vienna.',
      },
    ];
  }

  // Special case 2: Ruby-Eyed White (cc)
  if (g.C[0] === 'c' && g.C[1] === 'c') {
    return [
      {
        title: 'REW × REW (Guaranteed)',
        chanceLabel: '100% REW',
        parent1Variety: name,
        parent1Genotype: '__ __ cc __ __',
        parent2Variety: name,
        parent2Genotype: '__ __ cc __ __',
        notes: 'Two Ruby-Eyed White rabbits always produce 100% REW kits.',
      },
      {
        title: 'REW × REW-Carrier (Cc)',
        chanceLabel: '50% REW',
        parent1Variety: name,
        parent1Genotype: '__ __ cc __ __',
        parent2Variety: 'Black',
        parent2Genotype: 'aa B_ Cc D_ E_',
        notes: 'Any colored rabbit that carries one copy of the recessive albino gene (c) bred to a REW yields ~50% REW.',
      },
      {
        title: 'Two REW-Carriers (Cc × Cc)',
        chanceLabel: '25% REW',
        parent1Variety: 'Chestnut Agouti',
        parent1Genotype: 'A_ B_ Cc D_ E_',
        parent2Variety: 'Black',
        parent2Genotype: 'aa B_ Cc D_ E_',
        notes: 'Two colored rabbits that each carry hidden REW (c) produce ~25% REW kits.',
      },
    ];
  }

  // Special case 3: Broken / Tricolor / Spotted (Enen)
  if (g.En[0] === 'En' && g.En[1] === 'en') {
    const solidName = name.replace(/^Broken\s+/i, '').replace(/Tricolor/i, 'Harlequin');
    const solidGeno = entry.genotype.replace(/\s*Enen/i, '');
    scenarios.push(
      {
        title: 'Broken × Solid (Recommended — No Charlies)',
        chanceLabel: `50% ${name}`,
        parent1Variety: name,
        parent1Genotype: entry.genotype,
        parent2Variety: solidName,
        parent2Genotype: solidGeno,
        notes: 'Standard ARBA pairing: gives ~50% evenly marked Brokens/Tricolors and 50% Solids without producing lightly marked Charlies.',
      },
      {
        title: 'Broken × Broken',
        chanceLabel: `50% ${name}`,
        parent1Variety: name,
        parent1Genotype: entry.genotype,
        parent2Variety: name,
        parent2Genotype: entry.genotype,
        notes: 'Produces ~50% Broken (Enen), 25% Solid (enen), and 25% Charlie (EnEn, heavily white).',
      }
    );
    return scenarios;
  }

  // Special case 4: Hotot / Charlie (EnEn)
  if (g.En[0] === 'En' && g.En[1] === 'En') {
    return [
      {
        title: `${name} × ${name}`,
        chanceLabel: `100% ${name}`,
        parent1Variety: name,
        parent1Genotype: entry.genotype,
        parent2Variety: name,
        parent2Genotype: entry.genotype,
        notes: 'Two homozygous EnEn parents breed true for the Hotot eye-band / Charlie pattern.',
      },
      {
        title: 'Broken (Enen) × Broken (Enen)',
        chanceLabel: '25% EnEn',
        parent1Variety: 'Broken Black',
        parent1Genotype: 'aa B_ C_ D_ E_ Enen',
        parent2Variety: 'Broken Black',
        parent2Genotype: 'aa B_ C_ D_ E_ Enen',
        notes: 'Breeding two heterozygous Broken rabbits yields ~25% EnEn offspring.',
      },
    ];
  }

  // Special case 5: Siamese Sable (cchl_) & Seal (cchlcchl)
  if (g.C[0] === 'cchl' && g.C[1] === 'cchl') {
    const sableName = g.D[0] === 'd' ? 'Smoke Pearl' : 'Siamese Sable';
    scenarios.push(
      {
        title: `${name} × ${name} (Direct)`,
        chanceLabel: `100% ${name}`,
        parent1Variety: name,
        parent1Genotype: entry.genotype,
        parent2Variety: name,
        parent2Genotype: entry.genotype,
        notes: 'Two homozygous cchlcchl Seal parents produce 100% Seal kits.',
      },
      {
        title: `${sableName} × ${sableName}`,
        chanceLabel: `25% ${name}`,
        parent1Variety: sableName,
        parent1Genotype: entry.genotype.replace('cchlcchl', 'cchlc'),
        parent2Variety: sableName,
        parent2Genotype: entry.genotype.replace('cchlcchl', 'cchlc'),
        notes: 'Two heterozygous Siamese Sables (cchlc or cchlch) yield 25% Seal, 50% Siamese Sable, and 25% REW/Pointed.',
      },
      {
        title: `${name} × ${sableName}`,
        chanceLabel: `50% ${name}`,
        parent1Variety: name,
        parent1Genotype: entry.genotype,
        parent2Variety: sableName,
        parent2Genotype: entry.genotype.replace('cchlcchl', 'cchlc'),
        notes: 'Breeding Seal to Siamese Sable produces ~50% Seal and 50% Siamese Sable.',
      }
    );
    return scenarios;
  }

  // General Scenario 1: Like × Like (Best / Most Reliable)
  scenarios.push({
    title: `${name} × ${name} (Most Reliable)`,
    chanceLabel: `Up to 100% ${name}`,
    parent1Variety: name,
    parent1Genotype: entry.genotype,
    parent2Variety: name,
    parent2Genotype: entry.genotype,
    notes: 'Pairing two rabbits of the same variety is the most consistent way to preserve color depth and type.',
  });

  // General Scenario 2: Dominant-carrier × Target (when any recessive locus is present: a, b, d, e, cchd, cchl, ch, ej)
  const isDilute = g.D[0] === 'd';
  const isChoc = g.B[0] === 'b';
  const isNonExt = g.E[0] === 'e';
  const isSelf = g.A[0] === 'a';
  const isHarl = g.E[0] === 'ej';
  const isShaded = g.C[0] === 'cchl';
  const isChin = g.C[0] === 'cchd';
  const isPointed = g.C[0] === 'ch';

  if (isDilute) {
    const denseCarrier: ParsedGenotype = { ...g, D: ['D', 'd'] };
    const denseName = describePhenotype(denseCarrier);
    scenarios.push({
      title: `${denseName} (Carrying d) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: denseName,
      parent1Genotype: formatGenotype(denseCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'A dense-colored parent carrying dilute (Dd) bred to a dilute (dd) gives ~50% dilute kits while strengthening coat density.',
    });
  }

  if (isChoc) {
    const blackCarrier: ParsedGenotype = { ...g, B: ['B', 'b'] };
    const blackName = describePhenotype(blackCarrier);
    scenarios.push({
      title: `${blackName} (Carrying b) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: blackName,
      parent1Genotype: formatGenotype(blackCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'A Black-based carrier (Bb) bred to a Chocolate-based rabbit (bb) produces ~50% Chocolate/Lilac offspring.',
    });
  }

  if (isNonExt) {
    const extCarrier: ParsedGenotype = { ...g, E: ['E', 'e'] };
    const extName = describePhenotype(extCarrier);
    scenarios.push({
      title: `${extName} (Carrying e) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: extName,
      parent1Genotype: formatGenotype(extCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'A full-extension parent carrying non-extension (Ee) bred to an ee parent produces ~50% ee kits.',
    });
  }

  if (isShaded) {
    const sealParent: ParsedGenotype = { ...g, C: ['cchl', 'cchl'] };
    const rewParent: ParsedGenotype = { ...g, C: ['c', 'c'] };
    scenarios.push({
      title: `${describePhenotype(sealParent)} × Ruby-Eyed White (REW)`,
      chanceLabel: `100% ${name}`,
      parent1Variety: describePhenotype(sealParent),
      parent1Genotype: formatGenotype(sealParent),
      parent2Variety: 'Ruby-Eyed White (REW)',
      parent2Genotype: formatGenotype(rewParent),
      notes: 'Breeding a homozygous Seal (cchlcchl) to a REW (cc) or Pointed White (chch) guarantees heterozygous cchl shaded kits.',
    });
  }

  if (isPointed) {
    const fullCarrier: ParsedGenotype = { ...g, C: ['C', 'ch'] };
    scenarios.push({
      title: `${describePhenotype(fullCarrier)} (Carrying ch) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: describePhenotype(fullCarrier),
      parent1Genotype: formatGenotype(fullCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'Any full-color rabbit carrying Himalayan/Pointed White (Cch) bred to a Pointed White yields ~50% pointed kits.',
    });
  }

  if (isChin) {
    const fullCarrier: ParsedGenotype = { ...g, C: ['C', 'cchd'] };
    scenarios.push({
      title: `${describePhenotype(fullCarrier)} (Carrying cchd) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: describePhenotype(fullCarrier),
      parent1Genotype: formatGenotype(fullCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'A full-color rabbit carrying Chinchilla (Ccchd) bred to a Chinchilla produces ~50% Chinchilla kits.',
    });
  }

  if (isHarl) {
    const nonExtPartner: ParsedGenotype = { ...g, E: ['e', 'e'] };
    scenarios.push({
      title: `${name} × ${describePhenotype(nonExtPartner)}`,
      chanceLabel: `50%–100% ${name}`,
      parent1Variety: name,
      parent1Genotype: entry.genotype,
      parent2Variety: describePhenotype(nonExtPartner),
      parent2Genotype: formatGenotype(nonExtPartner),
      notes: 'Because Harlequin (ej) is dominant over non-extension (e), breeding Harlequin to Orange/Fawn/Tort produces Harlequin kits.',
    });
  }

  // If Self (aa) and we still have < 3 scenarios, add Agouti carrier (Aa) × Self (aa)
  if (isSelf && scenarios.length < 3) {
    const agoutiCarrier: ParsedGenotype = { ...g, A: ['A', 'a'] };
    const agoutiName = describePhenotype(agoutiCarrier);
    scenarios.push({
      title: `${agoutiName} (Carrying a) × ${name}`,
      chanceLabel: `50% ${name}`,
      parent1Variety: agoutiName,
      parent1Genotype: formatGenotype(agoutiCarrier),
      parent2Variety: name,
      parent2Genotype: entry.genotype,
      notes: 'An Agouti parent carrying Self (Aa) bred to a Self (aa) yields ~50% Self kits and 50% Agouti.',
    });
  }

  // If dominant Agouti / Steel and only 1 scenario so far, add Agouti × Self outcross
  if (scenarios.length === 1 && g.A[0] === 'A') {
    const selfPartner: ParsedGenotype = { ...g, A: ['a', 'a'] };
    const selfName = describePhenotype(selfPartner);
    scenarios.push({
      title: `${name} × ${selfName}`,
      chanceLabel: `50%–100% ${name}`,
      parent1Variety: name,
      parent1Genotype: entry.genotype,
      parent2Variety: selfName,
      parent2Genotype: formatGenotype(selfPartner),
      notes: 'Because Agouti (A) is dominant over Self (a), breeding Agouti to Self yields Agouti kits (all carrying Self).',
    });
  }

  return scenarios.slice(0, 4);
}
