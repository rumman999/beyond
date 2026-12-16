import { describe, expect, it } from 'vitest';
import { localDate, localDayStart, mondayOf, sundayOf } from './time';

describe('local day', () => {
  it('Dhaka (UTC+6): 01:30 local is still the new day', () => {
    const now = new Date('2026-12-17T19:30:00Z'); // 01:30 on 18 Dec in Dhaka
    expect(localDate('Asia/Dhaka', now)).toBe('2026-12-18');
    expect(localDayStart('Asia/Dhaka', now).toISOString()).toBe('2026-12-17T18:00:00.000Z');
  });
  it('works for negative offsets', () => {
    const now = new Date('2026-12-17T03:00:00Z'); // 22:00 on 16 Dec in New York
    expect(localDate('America/New_York', now)).toBe('2026-12-16');
    expect(localDayStart('America/New_York', now).toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });
});

describe('mondayOf', () => {
  it('finds the Monday', () => {
    expect(mondayOf('2026-12-17')).toBe('2026-12-14'); // Thursday
    expect(mondayOf('2026-12-14')).toBe('2026-12-14'); // Monday
    expect(mondayOf('2026-12-20')).toBe('2026-12-14'); // Sunday
  });
});

describe('sundayOf', () => {
  it('finds the Sunday on or before', () => {
    expect(sundayOf('2026-12-20')).toBe('2026-12-20'); // Sunday
    expect(sundayOf('2026-12-17')).toBe('2026-12-13'); // Thursday
  });
});
