import type { PedigreeAnalysis, PedigreeNode, Rabbit } from './types.js';

export function buildPedigreeTree(
  rootId: string,
  rabbitsById: Map<string, Rabbit>,
  maxGenerations = 4
): PedigreeNode | null {
  const clampedGen = Math.max(1, Math.min(8, maxGenerations));

  function buildNode(
    id: string | null,
    generation: number,
    position: string,
    visitedInLineage: Set<string>
  ): PedigreeNode | null {
    if (!id) return null;
    const rabbit = rabbitsById.get(id);
    if (!rabbit) return null;
    // Guard against cyclic bad data
    if (visitedInLineage.has(id)) return null;

    const nextVisited = new Set(visitedInLineage);
    nextVisited.add(id);

    const canRecurse = generation < clampedGen;
    return {
      id: rabbit.id,
      generation,
      position,
      prefix: rabbit.prefix,
      name: rabbit.name,
      species: rabbit.species || 'rabbit',
      breederName: rabbit.breederName || '',
      tattoo: rabbit.tattoo,
      registrationNumber: rabbit.registrationNumber,
      gcNumber: rabbit.gcNumber,
      sex: rabbit.sex,
      breed: rabbit.breed,
      variety: rabbit.variety,
      genotype: rabbit.genotype,
      dob: rabbit.dob,
      weightGrams: rabbit.weightGrams,
      legsCount: rabbit.legsCount,
      sire: canRecurse ? buildNode(rabbit.sireId, generation + 1, `${position === 'root' ? '' : position}S`, nextVisited) : null,
      dam: canRecurse ? buildNode(rabbit.damId, generation + 1, `${position === 'root' ? '' : position}D`, nextVisited) : null,
    };
  }

  return buildNode(rootId, 1, 'root', new Set());
}

export function buildVirtualOffspringPedigree(
  sireId: string,
  damId: string,
  rabbitsById: Map<string, Rabbit>,
  maxGenerations = 4
): PedigreeNode {
  const sire = rabbitsById.get(sireId);
  const dam = rabbitsById.get(damId);

  const sireTree = sire ? buildPedigreeTree(sire.id, rabbitsById, Math.max(1, maxGenerations - 1)) : null;
  const damTree = dam ? buildPedigreeTree(dam.id, rabbitsById, Math.max(1, maxGenerations - 1)) : null;

  function shiftGen(node: PedigreeNode | null, prefixPos: string): PedigreeNode | null {
    if (!node) return null;
    const pos = node.position === 'root' ? prefixPos : `${prefixPos}${node.position}`;
    return {
      ...node,
      generation: node.generation + 1,
      position: pos,
      sire: shiftGen(node.sire, prefixPos),
      dam: shiftGen(node.dam, prefixPos),
    };
  }

  return {
    id: null,
    generation: 1,
    position: 'root',
    prefix: '',
    name: 'Projected Offspring',
    species: sire?.species || dam?.species || 'rabbit',
    breederName: '',
    tattoo: 'TEST',
    registrationNumber: '',
    gcNumber: '',
    sex: 'unknown',
    breed: sire?.breed || dam?.breed || '',
    variety: '',
    genotype: '',
    dob: null,
    weightGrams: null,
    sire: shiftGen(sireTree, 'S'),
    dam: shiftGen(damTree, 'D'),
  };
}

/**
 * Wright's Coefficient of Inbreeding (COI) calculation across a pedigree map.
 * F_x = sum( (1/2)^(n1 + n2 + 1) * (1 + F_A) ) over all non-overlapping paths
 * from Sire -> Common Ancestor A and Dam -> Common Ancestor A.
 */
export function analyzePedigree(
  sireId: string | null,
  damId: string | null,
  rabbitsById: Map<string, Rabbit>,
  maxDepth = 6
): PedigreeAnalysis {
  const coiMemo = new Map<string, number>();

  function getPaths(startId: string | null, depth: number): Map<string, string[][]> {
    const result = new Map<string, string[][]>();
    if (!startId) return result;

    function dfs(id: string, path: string[], currentDepth: number) {
      if (currentDepth > depth) return;
      const list = result.get(id) ?? [];
      list.push(path);
      result.set(id, list);

      const r = rabbitsById.get(id);
      if (!r) return;
      if (r.sireId && !path.includes(r.sireId)) {
        dfs(r.sireId, [...path, r.sireId], currentDepth + 1);
      }
      if (r.damId && !path.includes(r.damId)) {
        dfs(r.damId, [...path, r.damId], currentDepth + 1);
      }
    }

    dfs(startId, [startId], 0);
    return result;
  }

  function computeCOIForParents(sId: string | null, dId: string | null, depth: number): {
    coi: number;
    contributions: Map<string, number>;
  } {
    const contributions = new Map<string, number>();
    if (!sId || !dId) return { coi: 0, contributions };

    const sirePaths = getPaths(sId, depth);
    const damPaths = getPaths(dId, depth);

    let totalCoi = 0;

    for (const [ancestorId, sPaths] of sirePaths.entries()) {
      const dPaths = damPaths.get(ancestorId);
      if (!dPaths) continue;

      const ancestorCoi = computeCOIForIndividual(ancestorId, Math.max(1, depth - 1));

      for (const sp of sPaths) {
        // Intermediate nodes excluding the common ancestor itself
        const spIntermediates = new Set(sp.slice(0, -1));
        for (const dp of dPaths) {
          const dpIntermediates = dp.slice(0, -1);
          // Paths must not share any intermediate node (only meet at ancestorId)
          const overlaps = dpIntermediates.some((node) => spIntermediates.has(node));
          if (overlaps) continue;

          const n1 = sp.length - 1;
          const n2 = dp.length - 1;
          const contrib = Math.pow(0.5, n1 + n2 + 1) * (1 + ancestorCoi);
          totalCoi += contrib;
          contributions.set(ancestorId, (contributions.get(ancestorId) ?? 0) + contrib);
        }
      }
    }

    return { coi: Math.min(1, totalCoi), contributions };
  }

  function computeCOIForIndividual(id: string, depth: number): number {
    if (coiMemo.has(id)) return coiMemo.get(id)!;
    const r = rabbitsById.get(id);
    if (!r || !r.sireId || !r.damId || depth <= 0) {
      coiMemo.set(id, 0);
      return 0;
    }
    // Guard against recursion cycle
    coiMemo.set(id, 0);
    const { coi } = computeCOIForParents(r.sireId, r.damId, depth);
    coiMemo.set(id, coi);
    return coi;
  }

  const { coi, contributions } = computeCOIForParents(sireId, damId, maxDepth);

  // Completeness for a 4-generation pedigree (14 ancestor slots: 2 + 4 + 8)
  let filledSlots = 0;
  let maxGenPresent = 1;
  const targetDepth = 3; // 3 ancestor generations beyond root = 4-gen pedigree

  function countSlots(id: string | null, gen: number, visited: Set<string>) {
    if (!id || gen > targetDepth || visited.has(id)) return;
    const r = rabbitsById.get(id);
    if (!r) return;
    filledSlots += 1;
    if (gen + 1 > maxGenPresent) maxGenPresent = gen + 1;
    const nextVisited = new Set(visited);
    nextVisited.add(id);
    countSlots(r.sireId, gen + 1, nextVisited);
    countSlots(r.damId, gen + 1, nextVisited);
  }

  countSlots(sireId, 1, new Set());
  countSlots(damId, 1, new Set());

  const commonAncestors = Array.from(contributions.entries())
    .map(([id, contrib]) => {
      const r = rabbitsById.get(id);
      return {
        id,
        name: r ? `${r.prefix ? `${r.prefix} ` : ''}${r.name}` : 'Unknown',
        tattoo: r?.tattoo ?? '',
        contributionPercent: Math.round(contrib * 10000) / 100,
      };
    })
    .sort((a, b) => b.contributionPercent - a.contributionPercent);

  return {
    coiPercent: Math.round(coi * 10000) / 100,
    completenessPercent: Math.round((filledSlots / 14) * 100),
    generationsPresent: maxGenPresent,
    commonAncestors,
  };
}
