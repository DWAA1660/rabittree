import type { PublicShowDetail } from '@rabbittree/shared';

function dateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('This show does not have a usable date.');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error('This show does not have a usable date.');
  }
  return parsed;
}

const dateText = (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '');
const text = (value: string) => value.replaceAll('\\', '\\\\').replace(/\r\n|\r|\n/g, '\\n')
  .replaceAll(';', '\\;').replaceAll(',', '\\,');

function fold(line: string): string {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let part = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).byteLength;
    if (bytes + size > 75) { lines.push(part); part = ' '; bytes = 1; }
    part += char;
    bytes += size;
  }
  lines.push(part);
  return lines.join('\r\n');
}

export function publicShowCalendar(show: PublicShowDetail, canonicalUrl: string, now = new Date()): string {
  const start = dateOnly(show.startDate);
  const end = dateOnly(show.endDate || show.startDate);
  if (end < start) throw new Error('This show has an invalid date range.');
  end.setUTCDate(end.getUTCDate() + 1); // DATE-valued DTEND is exclusive.
  const url = new URL(canonicalUrl);
  const location = [show.venueName, show.address, show.city].filter(Boolean).join(', ');
  const timing = [
    show.startTime ? `Published start time: ${show.startTime}` : '',
    show.endTime ? `Published end time: ${show.endTime}` : '',
  ].filter(Boolean).join('. ');
  const description = [
    timing && `${timing}. These times are local to the venue. No venue time zone was published, so the calendar copy is all-day.`,
    `Public show details: ${url.href}`,
  ].filter(Boolean).join('\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RabbitTree//Public Show Calendar//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${text(encodeURIComponent(show.id))}@${url.hostname}`,
    `DTSTAMP:${now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
    `DTSTART;VALUE=DATE:${dateText(start)}`, `DTEND;VALUE=DATE:${dateText(end)}`,
    `SUMMARY:${text(show.title)}`, ...(location ? [`LOCATION:${text(location)}`] : []),
    `DESCRIPTION:${text(description)}`, `URL:${url.href}`,
    ...(show.cancelled ? ['STATUS:CANCELLED'] : []), 'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
