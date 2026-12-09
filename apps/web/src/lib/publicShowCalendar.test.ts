import { describe, expect, it } from 'vitest';
import { publicShowCalendar } from './publicShowCalendar';

const show = { id: 'synthetic-show', title: 'Show, Club; Day', clubName: '', city: 'Fixture Town', venueName: 'Fixture Hall',
  address: '100 Main', startDate: '2028-02-28', startTime: '', endDate: '2028-02-29', endTime: '', entryDeadline: null, cancelled: false };
const url = 'https://example.test/shows/synthetic-show';

describe('public show calendar', () => {
  it('uses date-valued events and an exclusive finish even over leap day', () => {
    const ics = publicShowCalendar(show, url, new Date('2027-12-08T20:30:45Z'));
    expect(ics).toContain('DTSTAMP:20271208T203045Z\r\n');
    expect(ics).toContain('DTSTART;VALUE=DATE:20280228\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20280301\r\n');
    expect(ics).toContain('SUMMARY:Show\\, Club\\; Day\r\n');
    expect(ics).toContain('LOCATION:Fixture Hall\\, 100 Main\\, Fixture Town\r\n');
  });

  it('folds UTF-8 and keeps unzoned local times as notes rather than invented timestamps', () => {
    const long = '兔'.repeat(80);
    const ics = publicShowCalendar({ ...show, title: `${long}\nPrivate-looking text`, startTime: '09:30', endTime: '14:00' }, url);
    const lines = ics.split('\r\n');
    expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`SUMMARY:${long}\\nPrivate-looking text`);
    expect(unfolded).toContain('Published start time: 09:30');
    expect(unfolded).toContain('No venue time zone was published');
    expect(unfolded).not.toContain('TZID');
    expect(unfolded).not.toContain('DTSTART:');
  });
});
