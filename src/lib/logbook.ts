// Logbook helpers for the app (pure). Weeks run Saturday to Friday, like the Friday report.

export type Goal = { id: string; name: string; unit: string; target: number; keywords: string[]; position: number; active: boolean };
export type Entry = { id: string; goal_id: string; amount: number; logged_on: string; note: string | null; created_at: string };

/** Starting goals (PDF: walks, pages, words, movies). He can change them all. */
export const DEFAULT_GOALS: Omit<Goal, 'id' | 'active'>[] = [
  { name: 'Walk', unit: 'minutes', target: 150, keywords: ['walk', 'হাঁট', 'হেঁট'], position: 0 },
  { name: 'Read', unit: 'pages', target: 140, keywords: ['read', 'বই', 'পড়'], position: 1 },
  { name: 'Write', unit: 'words', target: 3500, keywords: ['wrote', 'লিখ'], position: 2 },
  { name: 'Movies', unit: 'movies', target: 2, keywords: ['watched', 'সিনেমা', 'মুভি'], position: 3 },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Days since Saturday: Sat 0 … Fri 6. */
export const dayOfWeek = (d = new Date()) => (d.getDay() + 1) % 7;

/** The week containing `d`, as local dates: { start: Saturday, end: Friday }. */
export function thisWeek(d = new Date()): { start: string; end: string; label: string } {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dayOfWeek(d));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const f = (x: Date, month: boolean) => x.toLocaleDateString('en-GB', month ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' });
  return { start: ymd(start), end: ymd(end), label: `${f(start, start.getMonth() !== end.getMonth())} – ${f(end, true)}` };
}

export function fmtAmount(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

const unitFor = (unit: string, n: number) => (n === 1 ? unit.replace(/s$/, '') : unit);

/** A kind, specific nudge from progress and the day of the week (no AI). */
export function nudge(done: number, target: number, unit: string, day = dayOfWeek()): string {
  if (done >= target) return 'Done for the week. Promise kept.';
  const left = target - done;
  const daysLeft = 7 - day; // including today
  if (day === 6) return `Last day: ${fmtAmount(left)} ${unitFor(unit, left)} to go. Any of it counts.`;
  if (done === 0 && day <= 1) return 'Fresh week. A little today is a good start.';
  if (done / target >= (day + 1) / 7) return 'Ahead of pace. Keep it easy and steady.';
  const perDay = Math.ceil(left / daysLeft);
  return `About ${fmtAmount(perDay)} ${unitFor(unit, perDay)} a day gets you there by Friday.`;
}
