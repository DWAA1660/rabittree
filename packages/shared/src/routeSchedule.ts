// Route ETA values are wall times at the stop, not instants in the viewer's zone.
export function isRouteTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100 || !/^(?:[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+|UTC)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function stopEtaOutsideRoute(eta: string, start?: string | null, end?: string | null): boolean {
  const date = /^\d{4}-\d{2}-\d{2}(?=T)/.exec(eta)?.[0];
  return Boolean(date && ((start && date < start) || (end && date > end)));
}

export function formatRouteEta(eta: string, timeZone?: string | null): string {
  if (!eta) return '';
  const timestamp = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i.exec(eta);
  // Use UTC purely as a display coordinate to keep the original wall-time components.
  const wallDate = timestamp && new Date(`${timestamp[1]}Z`);
  const display = wallDate && Number.isFinite(wallDate.getTime())
    ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }).format(wallDate)
    : eta;
  const suffix = timestamp?.[2];
  return `${display} (${suffix ? `UTC${suffix.toUpperCase() === 'Z' ? '' : suffix}` : timeZone || 'time zone not specified'})`;
}
