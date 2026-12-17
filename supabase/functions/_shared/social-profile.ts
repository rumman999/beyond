// Pure helpers for personalised content ideas: his profile, topic rotation, notable dates, platform formats.
import { addDays } from './time.ts';

export type SocialProfile = { about: string; pillars: string[]; avoid: string; examples: string[] };

export const FEEDBACK_LABEL: Record<string, string> = {
  too_personal: 'too personal',
  off_topic: 'off-topic',
  too_salesy: 'too salesy',
  not_my_voice: 'not my voice',
};

/** Whatever is stored, returns a safe, size-capped profile. */
export function cleanProfile(v: unknown): SocialProfile {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const list = (x: unknown, n: number, max: number) =>
    (Array.isArray(x) ? x : []).map((s) => str(s, max)).filter(Boolean).slice(0, n);
  return {
    about: str(o.about, 500),
    pillars: list(o.pillars, 5, 60),
    avoid: str(o.avoid, 300),
    examples: list(o.examples, 5, 1500),
  };
}

/** The topics to cover this week: the ones used least in recent weeks come first (ties keep his order). */
export function pickPillars(pillars: string[], recent: (string | null)[], n = 3): string[] {
  const used = (p: string) => recent.filter((r) => r?.toLowerCase() === p.toLowerCase()).length;
  return pillars.map((p, i) => ({ p, i, u: used(p) })).sort((a, b) => a.u - b.u || a.i - b.i).slice(0, n).map((x) => x.p);
}

// Fixed-date days worth a post in Bangladesh and in business. Lunar holidays (Eid) move each year and are left out.
const DATES: [string, string][] = [
  ['01-01', 'New Year’s Day'],
  ['02-21', 'International Mother Language Day (Ekushey February)'],
  ['03-08', 'International Women’s Day'],
  ['03-26', 'Bangladesh Independence Day'],
  ['04-14', 'Pohela Boishakh (Bangla New Year)'],
  ['05-01', 'May Day / Labour Day'],
  ['06-27', 'Micro, Small and Medium Enterprises Day'],
  ['08-12', 'International Youth Day'],
  ['10-10', 'World Mental Health Day'],
  ['11-19', 'Global Entrepreneurship Week (around this date)'],
  ['12-16', 'Victory Day (Bangladesh)'],
  ['12-31', 'End of the year'],
];

/** Notable days in the 7 days from weekStart (YYYY-MM-DD). */
export function notableDates(weekStart: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    for (const [md, name] of DATES) if (d.slice(5) === md) out.push(`${d}: ${name}`);
  }
  return out;
}

export const PLATFORM_FORMAT: Record<string, string> = {
  linkedin: 'LinkedIn: a hook line, then short 1–2 sentence paragraphs, a lesson or question at the end, at most 3 hashtags.',
  x: 'X: one sharp post under 280 characters, or a thread of 3–5 short posts.',
  facebook: 'Facebook: a personal, story-like post, conversational.',
  instagram: 'Instagram: a caption for a photo or carousel; say what the picture or slides should show.',
};

/** Indices of the best ideas, from the judge's answer; falls back to the first n. */
export function bestIndices(v: unknown, total: number, n = 3): number[] {
  const raw = (v as { best?: unknown })?.best;
  const picked = (Array.isArray(raw) ? raw : [])
    .map((x) => Number(x))
    .filter((x) => Number.isInteger(x) && x >= 0 && x < total);
  const unique = [...new Set(picked)].slice(0, n);
  for (let i = 0; unique.length < Math.min(n, total) && i < total; i++) if (!unique.includes(i)) unique.push(i);
  return unique;
}
