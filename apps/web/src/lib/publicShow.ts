import { localDateKey, type PublicShowDetail } from '@rabbittree/shared';

export function publicShowPath(showId: string): `/shows/${string}` {
  return `/shows/${encodeURIComponent(showId)}`;
}

export function showRsvpSignInPath(showId: string): string {
  return `/auth?mode=login&next=${encodeURIComponent(publicShowPath(showId))}`;
}

export function publicShowStatus(
  show: Pick<PublicShowDetail, 'startDate' | 'endDate' | 'cancelled'>,
  today = localDateKey(),
): 'Cancelled' | 'Past show' | 'Scheduled' | 'Scheduled for today' {
  if (show.cancelled) return 'Cancelled';
  const end = show.endDate || show.startDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(end) && end < today) return 'Past show';
  if (/^\d{4}-\d{2}-\d{2}$/.test(show.startDate) && show.startDate <= today &&
    /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= today) return 'Scheduled for today';
  return 'Scheduled';
}
