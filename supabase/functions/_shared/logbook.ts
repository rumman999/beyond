// Pure Logbook helpers (no imports, unit-tested): "walked 30 min, read 20 pages" → entries.
// Rules handle the usual sentences for free; the AI is only asked when the rules find nothing.

export type Goal = { id: string; name: string; unit: string; keywords: string[] };
export type Parsed = { goal_id: string; amount: number };

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  half: 0.5, 'এক': 1, 'একটা': 1, 'একটি': 1, 'দুই': 2, 'দুটো': 2, 'দুইটা': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5,
};

// Unit words. "hours" is converted to minutes for minute goals.
const UNIT_WORDS: Record<string, string[]> = {
  minutes: ['min', 'mins', 'minute', 'minutes', 'm', 'মিনিট'],
  hours: ['h', 'hr', 'hrs', 'hour', 'hours', 'ঘণ্টা', 'ঘন্টা'],
  pages: ['page', 'pages', 'pg', 'pgs', 'পৃষ্ঠা', 'পাতা', 'পেজ'],
  words: ['word', 'words', 'শব্দ'],
  movies: ['movie', 'movies', 'film', 'films', 'সিনেমা', 'মুভি', 'ছবি'],
  km: ['km', 'kms', 'kilometer', 'kilometers', 'কিমি'],
  steps: ['step', 'steps', 'স্টেপ'],
  times: ['time', 'times', 'বার'],
};

// Words that usually mean a goal, by its unit (extra to the goal's name and its own keywords).
const UNIT_HINTS: Record<string, string[]> = {
  pages: ['read', 'reading', 'book', 'পড়', 'বই'],
  words: ['wrote', 'write', 'writing', 'লিখ'],
  movies: ['watched', 'watch', 'দেখ'],
};

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/(\d),(\d{3})/g, '$1$2'); // 1,500 → 1500
}

const unitOf = (word: string): string | null => {
  for (const [unit, words] of Object.entries(UNIT_WORDS)) if (words.includes(word)) return unit;
  return null;
};

const goalUnit = (g: Goal) => unitOf(g.unit.toLowerCase()) ?? g.unit.toLowerCase();

function goalWords(g: Goal): string[] {
  const name = g.name.toLowerCase();
  const stems = name.split(/\s+/).filter((w) => w.length >= 3).map((w) => w.replace(/(ing|ed|s)$/, ''));
  return [...new Set([name, ...stems, ...g.keywords.map((k) => k.toLowerCase()), ...(UNIT_HINTS[goalUnit(g)] ?? [])])].filter(Boolean);
}

/** Splits a sentence into parts that each describe one activity. */
export function clauses(text: string): string[] {
  return normalise(text).split(/[,;।\n]|\band\b|\bthen\b|\balso\b|এবং|আর\s|তারপর/).map((c) => c.trim()).filter(Boolean);
}

/** Rule-based parse. Returns one entry per recognised clause (amounts in each goal's own unit). */
export function parseLog(text: string, goals: Goal[]): Parsed[] {
  const out: Parsed[] = [];
  for (const clause of clauses(text)) {
    // Number + optional unit word: "30 min", "1.5 hours", "২০ পৃষ্ঠা", "a movie"
    const m = clause.match(/(\d+(?:\.\d+)?)\s*([a-zঀ-৿]+)?/);
    let amount: number | null = m ? Number(m[1]) : null;
    let unit = m?.[2] ? unitOf(m[2]) : null;
    let fromWord = false;
    if (amount === null) {
      for (const [w, n] of Object.entries(WORD_NUMBERS)) {
        const r = clause.match(new RegExp(`(^|\\s)${w}\\s+([a-z\\u0980-\\u09ff]+)`));
        if (r && unitOf(r[2])) { amount = n; unit = unitOf(r[2]); fromWord = true; break; }
      }
    }

    // Which goal: by name/keywords first, then by unit.
    let goal = goals.find((g) => goalWords(g).some((w) => clause.includes(w)));
    if (!goal && unit) goal = goals.find((g) => goalUnit(g) === unit || (unit === 'hours' && goalUnit(g) === 'minutes'));
    if (!goal) continue;

    const gu = goalUnit(goal);
    if (amount === null) {
      if (gu === 'movies' || gu === 'times') amount = 1; // "watched a film", "went to the gym"
      else continue;
    }
    if (unit === 'hours' && gu === 'minutes') amount *= 60;
    else if (unit && unit !== gu) continue; // "walked 2 km" for a minutes goal: unsure, ask the AI
    if (fromWord && !unit) continue;
    if (amount <= 0 || amount > 100000) continue;

    const same = out.find((p) => p.goal_id === goal!.id);
    if (same) same.amount += amount;
    else out.push({ goal_id: goal.id, amount: Math.round(amount * 100) / 100 });
  }
  return out;
}

/** Checks an AI answer against the user's goals. */
export function validateParsed(v: unknown, goals: Goal[]): Parsed[] {
  const items = (v as { entries?: unknown })?.entries;
  if (!Array.isArray(items)) throw new Error('entries missing');
  const ids = new Set(goals.map((g) => g.id));
  return items
    .map((i) => ({ goal_id: String((i as Parsed).goal_id ?? ''), amount: Number((i as Parsed).amount) }))
    .filter((i) => ids.has(i.goal_id) && Number.isFinite(i.amount) && i.amount > 0 && i.amount <= 100000);
}

/** Saturday that starts the week containing `date` ("YYYY-MM-DD"). Weeks run Saturday to Friday. */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 1) % 7; // Sat → 0, Sun → 1, … Fri → 6
  return new Date(d.getTime() - back * 86_400_000).toISOString().slice(0, 10);
}
