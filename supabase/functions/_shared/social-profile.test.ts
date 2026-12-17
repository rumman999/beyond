import { describe, expect, it } from 'vitest';
import { bestIndices, cleanProfile, mentionsPrivate, notableDates, pickPillars, privateWords } from './social-profile';

describe('social profile', () => {
  it('cleans and caps whatever is stored', () => {
    const p = cleanProfile({ about: '  Founder  ', pillars: ['a', '', 'b', 1, 'c', 'd', 'e', 'f'], examples: 'x' });
    expect(p).toEqual({ about: 'Founder', pillars: ['a', 'b', 'c', 'd', 'e'], avoid: '', examples: [] });
    expect(cleanProfile(null).pillars).toEqual([]);
  });
  it('rotates topics: least used first, his order on ties', () => {
    expect(pickPillars(['Hiring', 'Product', 'Bangladesh', 'Leadership'], ['Hiring', 'hiring', 'Product'])).toEqual(['Bangladesh', 'Leadership', 'Product']);
    expect(pickPillars(['A'], [])).toEqual(['A']);
  });
  it('finds notable days in the week', () => {
    expect(notableDates('2026-12-13')).toEqual(['2026-12-16: Victory Day (Bangladesh)']);
    expect(notableDates('2026-12-27')).toEqual(['2026-12-31: End of the year', '2027-01-01: New Year’s Day']);
    expect(notableDates('2026-07-05')).toEqual([]);
  });
  it('keeps valid judge picks and fills the rest', () => {
    expect(bestIndices({ best: [4, 1, 4, 9] }, 6)).toEqual([4, 1, 0]);
    expect(bestIndices('junk', 2)).toEqual([0, 1]);
  });
});

describe('private words', () => {
  const words = privateWords({
    people: [{ email: 'azneef.k@chalkpad.io', displayName: 'Azneef Khan' }, { email: 'x@studio-nine.com' }, { email: 'rumman.rk17@gmail.com' }],
    titles: ['Kickoff for Orbit', 'Chalkpad check-in', 'Weekly Sync', 'Re: AI Research Papers', 'Lunch with Tanvir'],
    publicText: 'Founder. Topics: AI, Research',
  });
  it('collects names and unusual capitalised words, not common or public ones', () => {
    expect(words).toEqual(expect.arrayContaining(['azneef', 'khan', 'rumman', 'chalkpad', 'tanvir', 'studio', 'orbit']));
    for (const w of ['weekly', 'sync', 'research', 'papers', 'lunch', 'gmail']) expect(words).not.toContain(w);
  });
  it('spots them in an idea', () => {
    expect(mentionsPrivate('Our Chalkpad check-in with Azneef', words)).toBe(true);
    expect(mentionsPrivate('What a simple reply taught me', words)).toBe(false);
  });
});
