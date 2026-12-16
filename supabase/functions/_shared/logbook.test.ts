import { describe, expect, it } from 'vitest';
import { parseLog, validateParsed, weekStart, type Goal } from './logbook';

const G: Goal[] = [
  { id: 'walk', name: 'Walk', unit: 'minutes', keywords: ['হাঁট', 'হেঁট'] },
  { id: 'read', name: 'Read', unit: 'pages', keywords: [] },
  { id: 'write', name: 'Write', unit: 'words', keywords: [] },
  { id: 'movies', name: 'Movies', unit: 'movies', keywords: [] },
];

describe('log sentences', () => {
  it('reads the classic sentence', () => {
    expect(parseLog('walked 30 min, read 20 pages', G)).toEqual([
      { goal_id: 'walk', amount: 30 }, { goal_id: 'read', amount: 20 },
    ]);
  });
  it('converts hours and understands "and"', () => {
    expect(parseLog('Walked 1.5 hours and wrote 1,200 words', G)).toEqual([
      { goal_id: 'walk', amount: 90 }, { goal_id: 'write', amount: 1200 },
    ]);
  });
  it('counts a movie without a number', () => {
    expect(parseLog('watched a movie', G)).toEqual([{ goal_id: 'movies', amount: 1 }]);
    expect(parseLog('saw two films', G)).toEqual([{ goal_id: 'movies', amount: 2 }]);
  });
  it('finds the goal by unit alone', () => {
    expect(parseLog('20 pages before bed', G)).toEqual([{ goal_id: 'read', amount: 20 }]);
  });
  it('reads Bangla', () => {
    expect(parseLog('৩০ মিনিট হেঁটেছি, ১৫ পৃষ্ঠা পড়েছি', G)).toEqual([
      { goal_id: 'walk', amount: 30 }, { goal_id: 'read', amount: 15 },
    ]);
  });
  it('leaves unclear sentences to the AI', () => {
    expect(parseLog('walked a lot today', G)).toEqual([]);
    expect(parseLog('walked 2 km', G)).toEqual([]);
    expect(parseLog('great day at work', G)).toEqual([]);
  });
});

describe('AI answers', () => {
  it('keeps only known goals and sane amounts', () => {
    expect(validateParsed({ entries: [{ goal_id: 'walk', amount: 40 }, { goal_id: 'x', amount: 1 }, { goal_id: 'read', amount: -3 }] }, G))
      .toEqual([{ goal_id: 'walk', amount: 40 }]);
  });
});

describe('weeks run Saturday to Friday', () => {
  it('finds the Saturday', () => {
    expect(weekStart('2026-12-19')).toBe('2026-12-19'); // Saturday
    expect(weekStart('2026-12-17')).toBe('2026-12-12'); // Thursday
    expect(weekStart('2026-12-18')).toBe('2026-12-12'); // Friday closes the week
  });
});
