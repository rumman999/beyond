import { describe, expect, it } from 'vitest';
import { dayOfWeek, nudge, thisWeek } from './logbook';

describe('logbook nudges', () => {
  it('celebrates a kept promise', () => expect(nudge(150, 150, 'minutes', 3)).toBe('Done for the week. Promise kept.'));
  it('starts gently', () => expect(nudge(0, 140, 'pages', 0)).toBe('Fresh week. A little today is a good start.'));
  it('says when ahead', () => expect(nudge(100, 140, 'pages', 2)).toBe('Ahead of pace. Keep it easy and steady.'));
  it('gives a daily amount when behind', () => expect(nudge(20, 140, 'pages', 3)).toBe('About 30 pages a day gets you there by Friday.'));
  it('uses the singular', () => expect(nudge(0, 2, 'movies', 5)).toBe('About 1 movie a day gets you there by Friday.'));
  it('is kind on Friday', () => expect(nudge(100, 150, 'minutes', 6)).toBe('Last day: 50 minutes to go. Any of it counts.'));
});

describe('weeks', () => {
  it('Saturday starts the week', () => {
    expect(dayOfWeek(new Date(2026, 11, 19))).toBe(0); // Sat
    expect(dayOfWeek(new Date(2026, 11, 18))).toBe(6); // Fri
    expect(thisWeek(new Date(2026, 11, 17))).toMatchObject({ start: '2026-12-12', end: '2026-12-18' });
  });
});
