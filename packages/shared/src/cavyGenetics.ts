/**
 * ARBA / ACBA Cavy (Guinea Pig) Coat Color Genetics Engine
 * Loci: A (Agouti / Solid Agouti / Tan / Self), B (Black / Chocolate),
 *       C (Full / Buff / Cream / Silver-Ruby / Himalayan / Albino),
 *       E (Extension / Partial Tortoiseshell-Brindle / Non-extension Red-Gold),
 *       P (Dark Eye / Pink-Eyed Dilution),
 *       S (Self / White Spotting),
 *       Rn (Roan-Dalmatian / Non-roan; RnRn = Lethal White)
 */

import type { BreedingRecipeScenario, HiddenRecessiveOutcome, PredictedOutcome } from './genetics.js';

export interface ParsedCavyGenotype {
  A: [string, string];
  B: [string, string];
  C: [string, string];
  E: [string, string];
  P: [string, string];
  S: [string, string];
  Rn: [string, string];
}

export type CavyVarietyGroup =
  | 'Self'
  | 'Agouti'
  | 'Solid Agouti'
  | 'Marked'
  | 'Roan / Brindle / Tan';

export interface CavyVarietyEntry {
  name: string;
  genotype: string;
  group: CavyVarietyGroup;
  aliases?: string[];
}

const CAVY_DOMINANCE: Record<keyof ParsedCavyGenotype, string[]> = {
  A: ['A', 'ar', 'at', 'a', '_'],
  B: ['B', 'b', '_'],
  C: ['C', 'ck', 'cd', 'cr', 'ch', 'ca', '_'],
  E: ['E', 'ep', 'e', '_'],
  P: ['P', 'p', '_'],
  S: ['S', 's', '_'],
  Rn: ['Rn', 'rn', '_'],
};

function sortCavyPair(locus: keyof ParsedCavyGenotype, a: string, b: string): [string, string] {
  const order = CAVY_DOMINANCE[locus];
  const ia = order.indexOf(a);
  const ib = order.indexOf(b);
  if (ia === -1 || ib === -1) return a <= b ? [a, b] : [b, a];
  return ia <= ib ? [a, b] : [b, a];
}

function parseCavyLocus(
  tokens: string[],
  locus: keyof ParsedCavyGenotype,
  fallback: [string, string]
): [string, string] {
  const raw = tokens.find((t) => {
    const low = t.toLowerCase();
    if (locus === 'A') return /^(ar|at|a|_){1,2}$/i.test(t) && low.startsWith('a');
    if (locus === 'B') return /^[b_]{2}$/i.test(t) && low.startsWith('b');
    if (locus === 'C') return /^c/i.test(t);
    if (locus === 'E') return /^e/i.test(t);
    if (locus === 'P') return /^[p_]{2}$/i.test(t) && low.startsWith('p');
    if (locus === 'S') return /^[s_]{2}$/i.test(t) && low.startsWith('s');
    if (locus === 'Rn') return /^rn/i.test(t);
    return false;
  });

  if (!raw) return fallback;

  const patterns: Record<keyof ParsedCavyGenotype, RegExp> = {
    A: /(ar|at|A|a|_)/g,
    B: /(B|b|_)/g,
    C: /(ck|cd|cr|ch|ca|C|_)/g,
    E: /(ep|E|e|_)/g,
    P: /(P|p|_)/g,
    S: /(S|s|_)/g,
    Rn: /(Rn|rn|_)/g,
  };

  const matches = raw.match(patterns[locus]);
  if (!matches || matches.length === 0) return fallback;
  if (matches.length === 1) return sortCavyPair(locus, matches[0], '_');
  return sortCavyPair(locus, matches[0], matches[1]);
}

export function parseCavyGenotype(input: string | null | undefined): ParsedCavyGenotype {
  const tokens = (input || '')
    .trim()
    .split(/[\s,;/]+/)
    .filter(Boolean);

  return {
    A: parseCavyLocus(tokens, 'A', ['a', 'a']),
    B: parseCavyLocus(tokens, 'B', ['B', '_']),
    C: parseCavyLocus(tokens, 'C', ['C', '_']),
    E: parseCavyLocus(tokens, 'E', ['E', '_']),
    P: parseCavyLocus(tokens, 'P', ['P', '_']),
    S: parseCavyLocus(tokens, 'S', ['S', '_']),
    Rn: parseCavyLocus(tokens, 'Rn', ['rn', 'rn']),
  };
}

export function formatCavyGenotype(g: ParsedCavyGenotype): string {
  const base = `${g.A[0]}${g.A[1]} ${g.B[0]}${g.B[1]} ${g.C[0]}${g.C[1]} ${g.E[0]}${g.E[1]} ${g.P[0]}${g.P[1]} ${g.S[0]}${g.S[1]}`;
  if (g.Rn[0] !== 'rn' || g.Rn[1] !== 'rn') {
    return `${base} ${g.Rn[0]}${g.Rn[1]}`;
  }
  return base;
}

export function describeCavyPhenotype(g: ParsedCavyGenotype): string {
  // Lethal white check (homozygous Roan/Dalmatian)
  if (g.Rn[0] === 'Rn' && g.Rn[1] === 'Rn') {
    return 'Lethal White (RnRn — Avoid Crossing Two Roans/Dalmatians)';
  }

  const isRoan = g.Rn[0] === 'Rn' || g.Rn[1] === 'Rn';
  const hasWhiteSpotting = g.S[0] === 's' && g.S[1] === 's';
  const isPinkEye = g.P[0] === 'p' && g.P[1] === 'p';
  const isBlack = g.B[0] === 'B' || g.B[1] === 'B';

  const cTop = g.C[0];
  const c2 = g.C[1];
  const isAlbino = cTop === 'ca' && c2 === 'ca';
  const isHimi = cTop === 'ch' && (c2 === 'ch' || c2 === 'ca' || c2 === '_');
  const isSilverDilute = cTop === 'cr' && ['cr', 'ch', 'ca', '_'].includes(c2);
  const isCreamDilute = cTop === 'cd' && ['cd', 'cr', 'ch', 'ca', '_'].includes(c2);
  const isBuffDilute = cTop === 'ck' && ['ck', 'cd', 'cr', 'ch', 'ca', '_'].includes(c2);

  if (isAlbino) return 'Pink-Eyed White (PEW)';

  const isNonExt = g.E[0] === 'e' && g.E[1] === 'e';
  const isPartialExt = g.E[0] === 'ep' && (g.E[1] === 'ep' || g.E[1] === 'e' || g.E[1] === '_');

  // Himalayan pointed
  if (isHimi) {
    if (isNonExt) return isBlack ? 'Californian / Pointed White' : 'Chocolate Pointed White';
    return isBlack ? 'Himalayan (Black)' : 'Himalayan (Chocolate)';
  }

  // Non-extension (Red / Golden / Buff / Cream / White)
  if (isNonExt) {
    let base: string;
    if (isSilverDilute) {
      base = isPinkEye ? 'Pink-Eyed White (PEW)' : 'Dark-Eyed White (DEW)';
    } else if (isCreamDilute) {
      base = isPinkEye ? 'Pink-Eyed Cream' : 'Cream';
    } else if (isBuffDilute) {
      base = isPinkEye ? 'Saffron' : 'Buff';
    } else {
      base = isPinkEye ? 'Red-Eyed Orange / Pink-Eyed Golden' : 'Red';
    }
    if (isRoan) return hasWhiteSpotting ? `Dalmatian (${base})` : `Roan (${base})`;
    if (hasWhiteSpotting && !base.includes('White')) return `Dutch / Broken (${base})`;
    return base;
  }

  // Partial extension (Tortoiseshell / Brindle / TSW / Magpie)
  if (isPartialExt) {
    const darkName = isPinkEye ? (isBlack ? 'Lilac' : 'Beige') : (isBlack ? 'Black' : 'Chocolate');
    if (isSilverDilute) {
      return hasWhiteSpotting ? `Magpie & White (${darkName})` : `Magpie (${darkName} & White)`;
    }
    const lightName = isCreamDilute ? 'Cream' : isBuffDilute ? 'Buff' : 'Red';
    if (hasWhiteSpotting) {
      return darkName === 'Black' && lightName === 'Red'
        ? 'Tortoiseshell & White (TSW)'
        : `Broken / TSW (${darkName} & ${lightName})`;
    }
    return darkName === 'Black' && lightName === 'Red'
      ? 'Tortoiseshell / Brindle (Black & Red)'
      : `Brindle / Tortoiseshell (${darkName} & ${lightName})`;
  }

  // Full extension (E_)
  const aTop = g.A[0];
  const isAgouti = aTop === 'A';
  const isSolidAgouti = aTop === 'ar';
  const isTanPattern = aTop === 'at';

  if (isAgouti || isSolidAgouti) {
    const prefix = isSolidAgouti ? 'Solid ' : '';
    let agoutiName: string;
    if (isPinkEye) {
      if (isSilverDilute) agoutiName = isBlack ? 'Lilac Silver Agouti' : 'Beige Silver Agouti';
      else if (isBuffDilute) agoutiName = isBlack ? 'Salmon Agouti' : 'Beige Buff Agouti';
      else agoutiName = isBlack ? 'Dilute Agouti (Lilac/Gold)' : 'Dilute Agouti (Beige/Gold)';
    } else if (isBlack) {
      if (isSilverDilute) agoutiName = 'Silver Agouti';
      else if (isCreamDilute) agoutiName = 'Lemon Agouti';
      else agoutiName = 'Golden Agouti';
    } else {
      if (isSilverDilute) agoutiName = 'Chocolate Silver Agouti';
      else if (isCreamDilute) agoutiName = 'Cream Agouti';
      else agoutiName = 'Cinnamon Agouti';
    }
    const full = `${prefix}${agoutiName}`;
    if (isRoan) return hasWhiteSpotting ? `Dalmatian (${full})` : `Roan (${full})`;
    if (hasWhiteSpotting) return `Dutch / Broken (${full})`;
    return full;
  }

  if (isTanPattern) {
    const darkName = isPinkEye ? (isBlack ? 'Lilac' : 'Beige') : (isBlack ? 'Black' : 'Chocolate');
    if (isSilverDilute) return `Fox / Otter (${darkName})`;
    return `Tan (${darkName})`;
  }

  // Self (aa E_)
  let selfName: string;
  if (isPinkEye) {
    selfName = isBlack ? 'Lilac' : 'Beige';
  } else if (isSilverDilute && isBlack) {
    selfName = 'Slate';
  } else {
    selfName = isBlack ? 'Black' : 'Chocolate';
  }

  if (isRoan) return hasWhiteSpotting ? `Dalmatian (${selfName})` : `Roan (${selfName})`;
  if (hasWhiteSpotting) return `Dutch (${selfName})`;
  return selfName;
}

function expandCavyAlleles(pair: [string, string]): [string, string] {
  const [a, b] = pair;
  if (b === '_') return [a, a];
  if (a === '_') return [b, b];
  return [a, b];
}

function crossCavyLocus(
  locus: keyof ParsedCavyGenotype,
  p1: [string, string],
  p2: [string, string]
): Array<{ pair: [string, string]; prob: number }> {
  const [a1, a2] = expandCavyAlleles(p1);
  const [b1, b2] = expandCavyAlleles(p2);
  const counts = new Map<string, { pair: [string, string]; count: number }>();

  for (const x of [a1, a2]) {
    for (const y of [b1, b2]) {
      const sorted = sortCavyPair(locus, x, y);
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

function getCavyCarrierNotes(g: ParsedCavyGenotype): string[] {
  const notes: string[] = [];
  if (g.A[0] !== 'a' && g.A[1] === 'a') notes.push('carries Self (a)');
  if (g.A[0] === 'A' && g.A[1] === 'ar') notes.push('carries Solid Agouti (ar)');
  if (g.B[0] === 'B' && g.B[1] === 'b') notes.push('carries Chocolate (b)');
  if (g.C[0] === 'C' && g.C[1] === 'ck') notes.push('carries Buff (ck)');
  if (g.C[0] === 'C' && g.C[1] === 'cd') notes.push('carries Cream (cd)');
  if (g.C[0] === 'C' && g.C[1] === 'cr') notes.push('carries Silver/White (cr)');
  if (g.C[0] !== 'ch' && g.C[1] === 'ch') notes.push('carries Himalayan (ch)');
  if (g.C[0] !== 'ca' && g.C[1] === 'ca') notes.push('carries PEW Albino (ca)');
  if (g.E[0] === 'E' && g.E[1] === 'ep') notes.push('carries Tort/Brindle (ep)');
  if (g.E[0] !== 'e' && g.E[1] === 'e') notes.push('carries Red/Golden (e)');
  if (g.P[0] === 'P' && g.P[1] === 'p') notes.push('carries Pink Eye / Dilute (p)');
  if (g.S[0] === 'S' && g.S[1] === 's') notes.push('carries White Spotting (s)');
  return notes;
}

export function predictCavyOffspringColors(
  sireGenotype: string | null | undefined,
  damGenotype: string | null | undefined
): PredictedOutcome[] {
  const s = parseCavyGenotype(sireGenotype);
  const d = parseCavyGenotype(damGenotype);

  const aC = crossCavyLocus('A', s.A, d.A);
  const bC = crossCavyLocus('B', s.B, d.B);
  const cC = crossCavyLocus('C', s.C, d.C);
  const eC = crossCavyLocus('E', s.E, d.E);
  const pC = crossCavyLocus('P', s.P, d.P);
  const sC = crossCavyLocus('S', s.S, d.S);
  const rnC = crossCavyLocus('Rn', s.Rn, d.Rn);

  const buckets = new Map<
    string,
    { prob: number; example: ParsedCavyGenotype; carriers: Set<string> }
  >();

  for (const A of aC) {
    for (const B of bC) {
      for (const C of cC) {
        for (const E of eC) {
          for (const P of pC) {
            for (const S of sC) {
              for (const Rn of rnC) {
                const prob = A.prob * B.prob * C.prob * E.prob * P.prob * S.prob * Rn.prob;
                if (prob <= 0) continue;
                const child: ParsedCavyGenotype = {
                  A: A.pair,
                  B: B.pair,
                  C: C.pair,
                  E: E.pair,
                  P: P.pair,
                  S: S.pair,
                  Rn: Rn.pair,
                };
                const pheno = describeCavyPhenotype(child);
                const cNotes = getCavyCarrierNotes(child);
                const existing = buckets.get(pheno);
                if (existing) {
                  existing.prob += prob;
                  cNotes.forEach((n) => existing.carriers.add(n));
                } else {
                  buckets.set(pheno, {
                    prob,
                    example: child,
                    carriers: new Set(cNotes),
                  });
                }
              }
            }
          }
        }
      }
    }
  }

  return Array.from(buckets.entries())
    .map(([phenotype, data]) => ({
      phenotype,
      genotypeSummary: formatCavyGenotype(data.example),
      probability: Math.round(data.prob * 1000) / 10,
      carrierNotes: Array.from(data.carriers),
    }))
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 12);
}

export function predictCavyHiddenRecessives(
  sireGenotype: string | null | undefined,
  damGenotype: string | null | undefined
): HiddenRecessiveOutcome[] {
  const s = parseCavyGenotype(sireGenotype);
  const d = parseCavyGenotype(damGenotype);
  const baseline = new Set(predictCavyOffspringColors(sireGenotype, damGenotype).map((o) => o.phenotype));

  const results: HiddenRecessiveOutcome[] = [];
  const seen = new Set<string>();

  const candidates: Array<{
    locus: keyof ParsedCavyGenotype;
    recessive: string;
    label: string;
  }> = [
    { locus: 'A', recessive: 'a', label: 'Self (a)' },
    { locus: 'B', recessive: 'b', label: 'Chocolate (b)' },
    { locus: 'C', recessive: 'cd', label: 'Cream (cd)' },
    { locus: 'C', recessive: 'cr', label: 'Silver / White (cr)' },
    { locus: 'C', recessive: 'ch', label: 'Himalayan (ch)' },
    { locus: 'C', recessive: 'ca', label: 'PEW Albino (ca)' },
    { locus: 'E', recessive: 'ep', label: 'Tort / Brindle (ep)' },
    { locus: 'E', recessive: 'e', label: 'Red / Golden (e)' },
    { locus: 'P', recessive: 'p', label: 'Pink Eye / Lilac-Beige (p)' },
    { locus: 'S', recessive: 's', label: 'White Spotting (s)' },
  ];

  for (const { locus, recessive, label } of candidates) {
    const sPair = s[locus];
    const dPair = d[locus];
    const sHasUnknown = sPair[0] === '_' || sPair[1] === '_';
    const dHasUnknown = dPair[0] === '_' || dPair[1] === '_';
    const sAlreadyHas = sPair.includes(recessive);
    const dAlreadyHas = dPair.includes(recessive);

    if (!sHasUnknown && !dHasUnknown) continue;
    if (!sHasUnknown && !sAlreadyHas) continue;
    if (!dHasUnknown && !dAlreadyHas) continue;

    const testS: ParsedCavyGenotype = {
      ...s,
      [locus]: sHasUnknown ? sortCavyPair(locus, sPair[0] === '_' ? sPair[1] : sPair[0], recessive) : sPair,
    };
    const testD: ParsedCavyGenotype = {
      ...d,
      [locus]: dHasUnknown ? sortCavyPair(locus, dPair[0] === '_' ? dPair[1] : dPair[0], recessive) : dPair,
    };

    const outcomes = predictCavyOffspringColors(formatCavyGenotype(testS), formatCavyGenotype(testD));
    const reqText =
      sHasUnknown && dHasUnknown
        ? `both parents carry ${label}`
        : sHasUnknown
          ? `boar carries ${label}`
          : `sow carries ${label}`;

    for (const o of outcomes) {
      if (!baseline.has(o.phenotype) && !seen.has(o.phenotype)) {
        seen.add(o.phenotype);
        results.push({
          phenotype: o.phenotype,
          genotypeSummary: o.genotypeSummary,
          requires: reqText,
        });
      }
    }
  }

  return results.slice(0, 8);
}

/**
 * Comprehensive ARBA / ACBA Recognized Cavy Varieties Catalog
 */
export const CAVY_VARIETY_CATALOG: CavyVarietyEntry[] = [
  // === SELF ===
  { name: 'Black', genotype: 'aa B_ C_ E_ P_ S_', group: 'Self', aliases: ['Self Black'] },
  { name: 'Chocolate', genotype: 'aa bb C_ E_ P_ S_', group: 'Self', aliases: ['Self Chocolate'] },
  { name: 'Lilac', genotype: 'aa B_ C_ E_ pp S_', group: 'Self', aliases: ['Self Lilac'] },
  { name: 'Beige', genotype: 'aa bb C_ E_ pp S_', group: 'Self', aliases: ['Self Beige'] },
  { name: 'Red', genotype: 'aa B_ C_ ee P_ S_', group: 'Self', aliases: ['Self Red'] },
  { name: 'Golden (Dark-Eyed)', genotype: 'aa B_ C_ ee P_ S_', group: 'Self', aliases: ['Dark-Eyed Golden', 'DEG', 'Golden'] },
  { name: 'Golden (Pink-Eyed)', genotype: 'aa B_ C_ ee pp S_', group: 'Self', aliases: ['Pink-Eyed Golden', 'PEG'] },
  { name: 'Red-Eyed Orange', genotype: 'aa B_ C_ ee pp S_', group: 'Self', aliases: ['REO', 'Orange'] },
  { name: 'Buff', genotype: 'aa B_ ckck ee P_ S_', group: 'Self', aliases: ['Self Buff'] },
  { name: 'Saffron', genotype: 'aa B_ ckck ee pp S_', group: 'Self', aliases: ['Self Saffron'] },
  { name: 'Cream', genotype: 'aa B_ cdcd ee P_ S_', group: 'Self', aliases: ['Self Cream', 'Dark-Eyed Cream'] },
  { name: 'Pink-Eyed Cream', genotype: 'aa B_ cdcd ee pp S_', group: 'Self', aliases: ['PEC'] },
  { name: 'Dark-Eyed White (DEW)', genotype: 'aa B_ crcr ee P_ S_', group: 'Self', aliases: ['DEW', 'Dark Eyed White', 'White (Dark-Eyed)'] },
  { name: 'Pink-Eyed White (PEW)', genotype: 'aa B_ caca E_ P_ S_', group: 'Self', aliases: ['PEW', 'Pink Eyed White', 'Albino', 'White'] },
  { name: 'Slate', genotype: 'aa B_ crcr E_ P_ S_', group: 'Self', aliases: ['Slate Blue'] },

  // === AGOUTI ===
  { name: 'Golden Agouti', genotype: 'A_ B_ C_ E_ P_ S_', group: 'Agouti', aliases: ['Gold Agouti'] },
  { name: 'Silver Agouti', genotype: 'A_ B_ crcr E_ P_ S_', group: 'Agouti' },
  { name: 'Lemon Agouti', genotype: 'A_ B_ cdcd E_ P_ S_', group: 'Agouti' },
  { name: 'Cinnamon Agouti', genotype: 'A_ bb C_ E_ P_ S_', group: 'Agouti', aliases: ['Chocolate Golden Agouti'] },
  { name: 'Cream Agouti', genotype: 'A_ bb cdcd E_ P_ S_', group: 'Agouti' },
  { name: 'Chocolate Silver Agouti', genotype: 'A_ bb crcr E_ P_ S_', group: 'Agouti' },
  { name: 'Dilute Agouti (Lilac/Gold)', genotype: 'A_ B_ C_ E_ pp S_', group: 'Agouti', aliases: ['Lilac Golden Agouti', 'Dilute Agouti'] },
  { name: 'Dilute Agouti (Beige/Gold)', genotype: 'A_ bb C_ E_ pp S_', group: 'Agouti', aliases: ['Beige Golden Agouti'] },
  { name: 'Salmon Agouti', genotype: 'A_ B_ ckck E_ pp S_', group: 'Agouti', aliases: ['Lilac Buff Agouti'] },
  { name: 'Lilac Silver Agouti', genotype: 'A_ B_ crcr E_ pp S_', group: 'Agouti' },
  { name: 'Beige Silver Agouti', genotype: 'A_ bb crcr E_ pp S_', group: 'Agouti' },

  // === SOLID AGOUTI ===
  { name: 'Solid Golden Agouti', genotype: 'arar B_ C_ E_ P_ S_', group: 'Solid Agouti', aliases: ['Solid Gold'] },
  { name: 'Solid Silver Agouti', genotype: 'arar B_ crcr E_ P_ S_', group: 'Solid Agouti', aliases: ['Solid Silver'] },
  { name: 'Solid Lemon Agouti', genotype: 'arar B_ cdcd E_ P_ S_', group: 'Solid Agouti', aliases: ['Solid Lemon'] },
  { name: 'Solid Cinnamon Agouti', genotype: 'arar bb C_ E_ P_ S_', group: 'Solid Agouti', aliases: ['Solid Cinnamon'] },
  { name: 'Solid Cream Agouti', genotype: 'arar bb cdcd E_ P_ S_', group: 'Solid Agouti' },
  { name: 'Solid Dilute Agouti (Lilac/Gold)', genotype: 'arar B_ C_ E_ pp S_', group: 'Solid Agouti', aliases: ['Solid Dilute'] },
  { name: 'Solid Dilute Agouti (Beige/Gold)', genotype: 'arar bb C_ E_ pp S_', group: 'Solid Agouti' },

  // === MARKED ===
  { name: 'Tortoiseshell & White (TSW)', genotype: 'aa B_ C_ epep P_ ss', group: 'Marked', aliases: ['TSW', 'Tortoiseshell and White', 'Tricolor'] },
  { name: 'Tortoiseshell (TS)', genotype: 'aa B_ C_ epep P_ S_', group: 'Marked', aliases: ['TS', 'Tort'] },
  { name: 'Broken Color', genotype: 'aa B_ C_ ep_ P_ ss', group: 'Marked', aliases: ['Broken', 'Bicolor'] },
  { name: 'Dutch (Black)', genotype: 'aa B_ C_ E_ P_ ss', group: 'Marked', aliases: ['Black Dutch', 'Dutch'] },
  { name: 'Dutch (Chocolate)', genotype: 'aa bb C_ E_ P_ ss', group: 'Marked', aliases: ['Chocolate Dutch'] },
  { name: 'Dutch (Red)', genotype: 'aa B_ C_ ee P_ ss', group: 'Marked', aliases: ['Red Dutch'] },
  { name: 'Dutch (Cream)', genotype: 'aa B_ cdcd ee P_ ss', group: 'Marked', aliases: ['Cream Dutch'] },
  { name: 'Dutch (Lilac)', genotype: 'aa B_ C_ E_ pp ss', group: 'Marked', aliases: ['Lilac Dutch'] },
  { name: 'Dutch (Beige)', genotype: 'aa bb C_ E_ pp ss', group: 'Marked', aliases: ['Beige Dutch'] },
  { name: 'Dutch (Golden Agouti)', genotype: 'A_ B_ C_ E_ P_ ss', group: 'Marked', aliases: ['Golden Agouti Dutch'] },
  { name: 'Dutch (Silver Agouti)', genotype: 'A_ B_ crcr E_ P_ ss', group: 'Marked', aliases: ['Silver Agouti Dutch'] },
  { name: 'Himalayan (Black)', genotype: 'aa B_ chch E_ P_ S_', group: 'Marked', aliases: ['Black Himalayan', 'Himalayan'] },
  { name: 'Himalayan (Chocolate)', genotype: 'aa bb chch E_ P_ S_', group: 'Marked', aliases: ['Chocolate Himalayan'] },
  { name: 'Dalmatian (Black)', genotype: 'aa B_ C_ E_ P_ ss Rnrn', group: 'Marked', aliases: ['Black Dalmatian', 'Dalmatian'] },
  { name: 'Dalmatian (Chocolate)', genotype: 'aa bb C_ E_ P_ ss Rnrn', group: 'Marked', aliases: ['Chocolate Dalmatian'] },
  { name: 'Dalmatian (Red)', genotype: 'aa B_ C_ ee P_ ss Rnrn', group: 'Marked', aliases: ['Red Dalmatian'] },
  { name: 'Dalmatian (Lilac)', genotype: 'aa B_ C_ E_ pp ss Rnrn', group: 'Marked', aliases: ['Lilac Dalmatian'] },
  { name: 'Dalmatian (Golden Agouti)', genotype: 'A_ B_ C_ E_ P_ ss Rnrn', group: 'Marked', aliases: ['Agouti Dalmatian'] },
  { name: 'Californian (Black)', genotype: 'aa B_ chch ee P_ S_', group: 'Marked', aliases: ['Black Californian', 'Californian'] },

  // === ROAN / BRINDLE / TAN ===
  { name: 'Brindle (Black & Red)', genotype: 'aa B_ C_ epep P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Brindle', 'Black Brindle'] },
  { name: 'Brindle (Black & Cream)', genotype: 'aa B_ cdcd epep P_ S_', group: 'Roan / Brindle / Tan' },
  { name: 'Brindle (Chocolate & Red)', genotype: 'aa bb C_ epep P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Chocolate Brindle'] },
  { name: 'Magpie (Black & White)', genotype: 'aa B_ crcr epep P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Magpie'] },
  { name: 'Roan (Black)', genotype: 'aa B_ C_ E_ P_ S_ Rnrn', group: 'Roan / Brindle / Tan', aliases: ['Black Roan', 'Roan'] },
  { name: 'Roan (Red)', genotype: 'aa B_ C_ ee P_ S_ Rnrn', group: 'Roan / Brindle / Tan', aliases: ['Red Roan', 'Strawberry Roan'] },
  { name: 'Roan (Chocolate)', genotype: 'aa bb C_ E_ P_ S_ Rnrn', group: 'Roan / Brindle / Tan', aliases: ['Chocolate Roan'] },
  { name: 'Roan (Lilac)', genotype: 'aa B_ C_ E_ pp S_ Rnrn', group: 'Roan / Brindle / Tan', aliases: ['Lilac Roan'] },
  { name: 'Roan (Golden Agouti)', genotype: 'A_ B_ C_ E_ P_ S_ Rnrn', group: 'Roan / Brindle / Tan', aliases: ['Golden Agouti Roan'] },
  { name: 'Tan (Black)', genotype: 'at_ B_ C_ E_ P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Black Tan', 'Tan'] },
  { name: 'Tan (Chocolate)', genotype: 'at_ bb C_ E_ P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Chocolate Tan'] },
  { name: 'Tan (Lilac)', genotype: 'at_ B_ C_ E_ pp S_', group: 'Roan / Brindle / Tan', aliases: ['Lilac Tan'] },
  { name: 'Fox / Otter (Black)', genotype: 'at_ B_ crcr E_ P_ S_', group: 'Roan / Brindle / Tan', aliases: ['Black Fox', 'Black Otter', 'Fox', 'Otter'] },
];

function normCavyName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function lookupCavyVariety(input: string | null | undefined): CavyVarietyEntry | null {
  const norm = normCavyName(input || '');
  if (!norm) return null;
  for (const entry of CAVY_VARIETY_CATALOG) {
    if (normCavyName(entry.name) === norm) return entry;
    if (entry.aliases?.some((a) => normCavyName(a) === norm)) return entry;
  }
  return null;
}

export function searchCavyVarieties(query: string, limit = 80): CavyVarietyEntry[] {
  const q = normCavyName(query);
  if (!q) return CAVY_VARIETY_CATALOG.slice(0, limit);
  const scored: Array<{ entry: CavyVarietyEntry; score: number }> = [];
  for (const entry of CAVY_VARIETY_CATALOG) {
    const n = normCavyName(entry.name);
    const aliases = (entry.aliases || []).map(normCavyName);
    const g = entry.genotype.toLowerCase();
    let score = 0;
    if (n === q || aliases.includes(q)) score = 100;
    else if (n.startsWith(q)) score = 80;
    else if (aliases.some((a) => a.startsWith(q))) score = 70;
    else if (n.includes(q)) score = 50;
    else if (aliases.some((a) => a.includes(q)) || entry.group.toLowerCase().includes(q) || g.includes(q)) score = 30;
    if (score > 0) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name))
    .slice(0, limit)
    .map((s) => s.entry);
}

/**
 * Generate clear parent-pairing recipes for any ARBA Cavy variety
 */
export function getCavyBreedingRecipes(entry: CavyVarietyEntry): BreedingRecipeScenario[] {
  const g = parseCavyGenotype(entry.genotype);
  const scenarios: BreedingRecipeScenario[] = [];
  const isRoan = g.Rn[0] === 'Rn' || g.Rn[1] === 'Rn';
  const isSpotted = g.S[0] === 's' && g.S[1] === 's';
  const isPinkEye = g.P[0] === 'p' && g.P[1] === 'p';
  const isChoc = g.B[0] === 'b' && g.B[1] === 'b';
  const isNonExt = g.E[0] === 'e' && g.E[1] === 'e';
  const isPartial = g.E[0] === 'ep';
  const isHimi = g.C[0] === 'ch';
  const isAlbino = g.C[0] === 'ca';
  const isCream = g.C[0] === 'cd';
  const isSilver = g.C[0] === 'cr';
  const isBuff = g.C[0] === 'ck';

  // Roan / Dalmatian special lethal-safe rule!
  if (isRoan) {
    const solidCounterpart = entry.name.replace(/^(Roan|Dalmatian)\s*\((.+)\)$/i, '$2');
    const solidGeno = entry.genotype.replace(/\s*Rnrn\b/i, '').trim();
    scenarios.push({
      title: `Safe ${entry.name} × Solid ${solidCounterpart} (Required — Never Cross Two Roans/Dalmatians)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: solidCounterpart,
      parent2Genotype: solidGeno,
      chanceLabel: '50% Roan/Dalmatian • 50% Solid',
      notes: `Crossing a Roan or Dalmatian (Rnrn) to a solid-colored mate (rnrn) produces 50% ${entry.name} pups safely. NEVER breed two Roans or Dalmatians together — 25% of pups will inherit RnRn ("Lethal White") with severe health defects.`,
    });
    return scenarios;
  }

  // Scenario 1: Direct True-Breeding Match
  scenarios.push({
    title: `Like-to-Like (${entry.name} × ${entry.name})`,
    parent1Variety: entry.name,
    parent1Genotype: entry.genotype,
    parent2Variety: entry.name,
    parent2Genotype: entry.genotype,
    chanceLabel: 'Up to 100% match',
    notes: `Pairing two ${entry.name} cavies is the most reliable way to lock in ${entry.name} coat color and type.`,
  });

  // Scenario 2: Carrier / Recessive Crosses
  if (isPinkEye) {
    const darkPartner = isChoc ? 'Chocolate' : isNonExt ? 'Red' : 'Black';
    const darkGeno = entry.genotype.replace(/\bpp\b/, 'Pp');
    scenarios.push({
      title: `${entry.name} × ${darkPartner} Carrying Pink-Eye (Pp)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: `${darkPartner} (carries p)`,
      parent2Genotype: darkGeno,
      chanceLabel: '50% chance',
      notes: `Pink-eyed dilution (pp) is recessive. Pairing ${entry.name} (pp) with a dark-eyed ${darkPartner} that carries pink-eye (Pp) produces 50% ${entry.name} pups and improves coat density.`,
    });
  } else if (isChoc) {
    const blackCarrierGeno = entry.genotype.replace(/\bbb\b/, 'Bb');
    scenarios.push({
      title: `${entry.name} × Black-Based Carrier (Bb)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: 'Black-based (carries Chocolate b)',
      parent2Genotype: blackCarrierGeno,
      chanceLabel: '50% chance',
      notes: `Chocolate (bb) is recessive to Black (B). Crossing ${entry.name} with a Black-based cavy carrying chocolate (Bb) yields 50% ${entry.name} pups.`,
    });
  } else if (isHimi) {
    const carrierGeno = entry.genotype.replace(/\bchch\b/, 'Cch');
    scenarios.push({
      title: `${entry.name} × Full-Color Carrier (Cch)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: isChoc ? 'Chocolate (carries Himalayan)' : 'Black (carries Himalayan)',
      parent2Genotype: carrierGeno,
      chanceLabel: '50% chance',
      notes: `Himalayan (chch) is recessive to full color (C). Breeding ${entry.name} to a full-color carrier (Cch) produces 50% Himalayan pups and deepens point color.`,
    });
  } else if (isAlbino) {
    scenarios.push({
      title: 'Two Carriers of Albino (Cca × Cca)',
      parent1Variety: 'Any Color (carries PEW ca)',
      parent1Genotype: 'aa B_ Cca E_ P_ S_',
      parent2Variety: 'Any Color (carries PEW ca)',
      parent2Genotype: 'aa B_ Cca E_ P_ S_',
      chanceLabel: '25% chance',
      notes: `Pink-Eyed White (caca) is completely recessive at the C locus. Any two cavies carrying ca have a 25% chance of producing PEW pups.`,
    });
  } else if (isNonExt && !isCream && !isSilver && !isBuff) {
    scenarios.push({
      title: `${entry.name} × Tortoiseshell / Black Carrying Red (Ee)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: 'Black or Tortoiseshell (carries e)',
      parent2Genotype: 'aa B_ C_ Ee P_ S_',
      chanceLabel: '50% chance',
      notes: `Red/Golden (ee) is recessive at the E locus. Pairing ${entry.name} (ee) with a dark or tortoiseshell cavy carrying e (Ee or epe) yields 50% ${entry.name} pups.`,
    });
  } else if (isCream || isBuff || isSilver) {
    const diluteName = isCream ? 'Cream (cd)' : isBuff ? 'Buff (ck)' : 'Silver/White (cr)';
    const carrierGeno = entry.genotype.replace(/\b(cdcd|ckck|crcr)\b/, isCream ? 'Ccd' : isBuff ? 'Cck' : 'Ccr');
    scenarios.push({
      title: `${entry.name} × Full-Color Carrier of ${diluteName}`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: `Full Color (carries ${diluteName})`,
      parent2Genotype: carrierGeno,
      chanceLabel: '50% chance',
      notes: `${diluteName} is recessive to full color (C). Crossing ${entry.name} to a C-locus carrier yields 50% ${entry.name} pups.`,
    });
  } else if (isPartial) {
    scenarios.push({
      title: `${entry.name} × Solid Red (ee)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: 'Red',
      parent2Genotype: isSpotted ? 'aa B_ C_ ee P_ ss' : 'aa B_ C_ ee P_ S_',
      chanceLabel: '50%–100% Tort/Brindle',
      notes: `Partial extension (ep) is dominant over Red (e). Crossing ${entry.name} (epep) to Red (ee) produces Tortoiseshell/Brindle (epe) pups with brighter red patching.`,
    });
  } else if (g.A[0] === 'A' || g.A[0] === 'ar') {
    const selfGeno = entry.genotype.replace(/^(A_|arar)/, 'aa');
    scenarios.push({
      title: `${entry.name} × Matching Self`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: isChoc ? 'Chocolate' : 'Black',
      parent2Genotype: selfGeno,
      chanceLabel: '50%–100% Agouti',
      notes: `Agouti (A) and Solid Agouti (ar) are dominant over Self (aa). Outcrossing to a matching Self maintains rich ticking and type.`,
    });
  }

  // Scenario 3: White-spotting carrier cross if Marked/Dutch/TSW
  if (isSpotted && !isRoan) {
    const carrierGeno = entry.genotype.replace(/\bss\b/, 'Ss');
    scenarios.push({
      title: `${entry.name} × Self Carrying White Spotting (Ss)`,
      parent1Variety: entry.name,
      parent1Genotype: entry.genotype,
      parent2Variety: 'Self / Solid (carries spotting s)',
      parent2Genotype: carrierGeno,
      chanceLabel: '50% marked pups',
      notes: `White spotting (ss) is recessive. Breeding ${entry.name} (ss) to a solid carrying spotting (Ss) yields 50% marked pups and helps control excessive white.`,
    });
  }

  return scenarios;
}
