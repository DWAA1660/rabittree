export type ConflictValue = string | number | boolean | null;

type ConflictTarget = {
  id: string;
  readPath: string;
  recordPath?: string;
  container?: string;
  list?: boolean;
  fallback?: string;
};

type QueuedConflict = { path: string; method: string; body: string | null; baseline?: Record<string, ConflictValue> };
const collectionTargets = {
  tasks: { readPath: '/tasks', recordPath: '/tasks' },
  'breed-chains': { readPath: '/breed-chains', recordPath: '/tasks' },
  health: { readPath: '/health', recordPath: '/health' },
} as const;
const identifier = /^[a-z0-9_-]+$/i;

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function primitive(value: unknown): value is ConflictValue {
  return value === null || typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value));
}

export function offlineConflictTarget(write: QueuedConflict): ConflictTarget | undefined {
  if (write.method !== 'PUT' && write.method !== 'DELETE') return;
  const [group, id, child, childId, extra] = write.path.split('?')[0].split('/').slice(1);
  if (!id || [group, id, child, childId].some((part) => part !== undefined && !identifier.test(part)) || extra !== undefined) return;
  if (group === 'rabbits') {
    if (!child) return { id, readPath: `/rabbits/${id}`, recordPath: `/rabbits/${id}`, container: 'rabbit', fallback: '/rabbits' };
    if (childId && (child === 'weights' || child === 'pellets')) return { id: childId,
      readPath: `/rabbits/${id}`, recordPath: `/rabbits/${id}`, container: child === 'weights' ? 'weights' : 'pelletLogs', list: true };
  }
  if (group === 'litters' && !child) return { id, readPath: `/litters/${id}`, recordPath: `/litters/${id}`, container: 'litter', fallback: '/litters' };
  if (group === 'barn' && (id === 'cages' || id === 'inventory') && child && !childId) {
    return { id: child, readPath: `/barn/${id}`, recordPath: '/barn', list: true };
  }
  if (!child && Object.hasOwn(collectionTargets, group)) {
    return { ...collectionTargets[group as keyof typeof collectionTargets], id, list: true };
  }
}

export function isOfflineConflictRead(path: string) {
  return /^\/(?:rabbits(?:\/[a-z0-9_-]+)?|litters(?:\/[a-z0-9_-]+)?|tasks|breed-chains|health|barn\/(?:cages|inventory))$/i.test(path);
}

export function readConflictRecord(target: ConflictTarget, response: unknown, fallback = false) {
  const value = target.container && !fallback ? record(response)?.[target.container] : response;
  if (target.list || fallback) {
    if (!Array.isArray(value)) return;
    return record(value.find((row) => record(row)?.id === target.id));
  }
  const current = record(value);
  return current?.id === target.id ? current : undefined;
}

export function queuedConflictFields(write: QueuedConflict): Record<string, unknown> {
  try { return record(JSON.parse(write.body ?? 'null')) ?? {}; }
  catch { return {}; }
}

export function captureOfflineConflictBaseline(write: QueuedConflict, reads: ReadonlyMap<string, unknown>) {
  const target = offlineConflictTarget(write);
  if (!target) return;
  const previous = readConflictRecord(target, reads.get(target.readPath)) ??
    (target.fallback ? readConflictRecord(target, reads.get(target.fallback), true) : undefined);
  if (!previous) return;
  const baseline = Object.fromEntries(Object.keys(queuedConflictFields(write))
    .filter((key) => Object.hasOwn(previous, key) && primitive(previous[key]))
    .map((key) => [key, previous[key] as ConflictValue]));
  return Object.keys(baseline).length && JSON.stringify(baseline).length <= 16_384 ? baseline : undefined;
}

export function describeOfflineConflict(write: QueuedConflict, current?: Record<string, unknown>) {
  const wanted = queuedConflictFields(write);
  const fields = Object.entries(wanted).map(([key, intended]) => {
    const actual = current && Object.hasOwn(current, key) ? current[key] : undefined;
    const hasBaseline = Boolean(write.baseline && Object.hasOwn(write.baseline, key));
    return { key, intended, actual, serverChanged: hasBaseline && actual !== undefined && !Object.is(write.baseline?.[key], actual) };
  });
  const heading = current && [current.name, current.title, current.code, current.recordedAt]
    .find((value): value is string => typeof value === 'string' && Boolean(value.trim()));
  return { fields, heading };
}
