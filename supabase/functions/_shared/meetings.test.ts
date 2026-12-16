import { describe, expect, it } from 'vitest';
import { needsPrep, outsidePeople } from './meetings';

const at = { dateTime: '2026-12-18T10:00:00+06:00' };
const ev = (attendees: object[], start: object = at) => ({ start, attendees } as Parameters<typeof needsPrep>[0]);

describe('meeting prep rules', () => {
  it('counts other companies as outside, colleagues as inside', () => {
    const e = ev([
      { email: 'me@beyond.co', self: true },
      { email: 'sami@beyond.co', displayName: 'Sami' },
      { email: 'karim@acme.com', displayName: 'Karim Rahman' },
      { email: 'room-1@resource.calendar.google.com', resource: true },
    ]);
    expect(outsidePeople(e, 'me@beyond.co')).toEqual([{ name: 'Karim Rahman', email: 'karim@acme.com' }]);
    expect(needsPrep(e, 'me@beyond.co')).toBe(true);
  });
  it('with a personal address, everyone else is outside', () => {
    const e = ev([{ email: 'me@gmail.com', self: true }, { email: 'friend@gmail.com' }]);
    expect(outsidePeople(e, 'me@gmail.com')).toEqual([{ name: 'friend', email: 'friend@gmail.com' }]);
  });
  it('skips internal-only, all-day, declined and solo events', () => {
    expect(needsPrep(ev([{ email: 'me@beyond.co', self: true }, { email: 'sami@beyond.co' }]), 'me@beyond.co')).toBe(false);
    expect(needsPrep(ev([{ email: 'x@acme.com' }], { date: '2026-12-18' }), 'me@beyond.co')).toBe(false);
    expect(needsPrep(ev([{ email: 'me@beyond.co', self: true, responseStatus: 'declined' }, { email: 'x@acme.com' }]), 'me@beyond.co')).toBe(false);
    expect(needsPrep(ev([]), 'me@beyond.co')).toBe(false);
  });
  it('ignores guests who declined', () => {
    const e = ev([{ email: 'x@acme.com', responseStatus: 'declined' }]);
    expect(needsPrep(e, 'me@beyond.co')).toBe(false);
  });
});
