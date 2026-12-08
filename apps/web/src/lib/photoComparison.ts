import type { RabbitPhoto } from '@rabbittree/shared';

type ComparablePhoto = Pick<RabbitPhoto, 'id' | 'takenDate'>;
export type PhotoPair<T> = [T, T];

export function resolvePhotoPair<T extends ComparablePhoto>(photos: T[], selected?: PhotoPair<string>): PhotoPair<T> | null {
  if (photos.length < 2) return null;
  const sorted = [...photos].sort((a, b) => a.takenDate.localeCompare(b.takenDate) || a.id.localeCompare(b.id));
  const first = photos.find((photo) => photo.id === selected?.[0]) || sorted[0];
  const second = photos.find((photo) => photo.id === selected?.[1] && photo.id !== first.id)
    || [...sorted].reverse().find((photo) => photo.id !== first.id);
  return second ? [first, second] : null;
}

export function selectComparisonPhoto(pair: PhotoPair<string>, slot: 0 | 1, id: string): PhotoPair<string> {
  if (id === pair[1 - slot]) return [pair[1], pair[0]];
  return slot === 0 ? [id, pair[1]] : [pair[0], id];
}

export const MIN_COMPARE_ZOOM = 100;
export const MAX_COMPARE_ZOOM = 250;
export const COMPARE_ZOOM_STEP = 25;

export function adjustComparisonZoom(percent: number, steps: number): number {
  return Math.min(MAX_COMPARE_ZOOM, Math.max(MIN_COMPARE_ZOOM, percent + steps * COMPARE_ZOOM_STEP));
}
