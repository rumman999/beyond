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

// Capitalised words that are ordinary in meeting titles and email subjects, so they don't count as private names.
const COMMON = new Set((
  'meeting meetings weekly daily monthly sync call check team review update updates project research plan planning demo interview '
  + 'lunch dinner breakfast coffee catch with about discussion session kickoff standup intro introduction follow notes report invoice '
  + 'receipt quick chat today tomorrow hello thanks question questions the and for from your our new next week month year quarter '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october '
  + 'november december product design sales marketing hiring board strategy budget offer contract proposal agenda launch workshop '
  + 'training onboarding feedback retro sprint office hours meet zoom google teams call reminder invitation updated accepted declined'
).split(' '));

const MAIL_HOSTS = new Set(['gmail', 'googlemail', 'outlook', 'hotmail', 'live', 'yahoo', 'icloud', 'me', 'proton', 'protonmail', 'aol', 'gmx', 'zoho', 'mail']);

/** Words that would expose private details: attendee names and emails, and unusual capitalised words from
 *  meeting titles and sent-email subjects (company or person names). Words he made public are excluded. */
export function privateWords(input: {
  people: { email?: string; displayName?: string }[];
  titles: string[];
  publicText: string;
}): string[] {
  const pub = input.publicText.toLowerCase();
  const out = new Set<string>();
  const add = (w: string) => {
    const k = w.toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, '');
    if (k.length >= 3 && !COMMON.has(k) && !new RegExp(`\\b${k}\\b`).test(pub)) out.add(k);
  };
  for (const p of input.people) {
    (p.displayName ?? '').split(/\s+/).forEach(add);
    const [local, domain = ''] = (p.email ?? '').toLowerCase().split('@');
    local.split(/[._\-+0-9]+/).forEach(add);
    const org = domain.split('.')[0];
    if (org && !MAIL_HOSTS.has(org)) org.split(/[-_]/).forEach(add); // company name from a work address
  }
  for (const t of input.titles) {
    const words = t.replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').split(/[\s/,:;()|&]+/).filter(Boolean);
    const isCap = (w: string) => /^[A-Z][\w'’-]*$/.test(w);
    const rest = words.slice(1);
    // In Title Case titles every word is capitalised, so capitals say nothing about names: skip those.
    if (rest.length && rest.filter(isCap).length / rest.length >= 0.6) continue;
    for (const w of words) if (isCap(w) && !/^[A-Z]{2,4}$/.test(w)) add(w.split(/[-'’]/)[0]);
  }
  return [...out];
}

/** True when the text mentions any of the private words (whole words, any case). */
export function mentionsPrivate(text: string, words: string[]): boolean {
  const t = text.toLowerCase();
  return words.some((w) => new RegExp(`(^|[^a-z0-9])${w}([^a-z0-9]|$)`).test(t));
}
