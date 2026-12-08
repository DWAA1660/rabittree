// Only synchronous database writes whose acknowledgement can be stored atomically.
export function offlineWriteLabel(method: string, path: string): string | undefined {
  const verb = method === 'POST' ? 'Add' : method === 'PUT' ? 'Update' : method === 'DELETE' ? 'Remove' : undefined;
  if (!verb) return;
  const [route] = path.split('?');
  const parts = route.split('/').slice(1);
  if (parts.some((part) => !/^[a-z0-9_-]+$/i.test(part))) return;
  const [group, id, child, childId] = parts;
  const collection = method === 'POST';
  if (parts.length === (collection ? 1 : 2)) {
    const label = ({ rabbits: 'rabbit', litters: 'litter', tasks: 'task', 'breed-chains': 'breed chain', health: 'health record' } as Record<string, string>)[group];
    if (typeof label === 'string') return verb + ' ' + label;
  }
  if (collection && group === 'barn' && id === 'cages' && child === 'sanitize' && parts.length === 3) {
    return 'Record cage cleaning';
  }
  if (collection && group === 'litters' && child === 'batch-weights' && parts.length === 3) return 'Log batch kit weights';
  if (group === 'barn' && (id === 'cages' || id === 'inventory') && parts.length === (collection ? 2 : 3)) {
    return verb + (id === 'cages' ? ' cage' : ' inventory item');
  }
  if (group === 'rabbits' && (child === 'weights' || child === 'pellets') &&
      parts.length === (collection ? 3 : 4) && (collection || !!childId)) {
    return verb + (child === 'weights' ? ' weight' : ' pellet record');
  }
}
