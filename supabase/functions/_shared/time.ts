// Pure time helpers (no imports, unit-tested). "Local naive" = the user's wall clock without an
// offset, e.g. "2026-12-18T16:00"; Google Calendar applies the timezone we send with it.

/** Event time as the user's wall clock: "YYYY-MM-DDTHH:MM", or "YYYY-MM-DD" for all-day events. */
export function toLocal(t: { dateTime?: string; date?: string }, tz: string): string {
  if (t.date) return t.date;
  const d = new Date(t.dateTime!);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

/** "Now" as the user's wall clock plus the weekday, for the AI prompt. */
export function localNow(tz: string, now = new Date()): { stamp: string; weekday: string } {
  return {
    stamp: toLocal({ dateTime: now.toISOString() }, tz),
    weekday: new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long' }).format(now),
  };
}

const LOCAL_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const LOCAL_D = /^\d{4}-\d{2}-\d{2}$/;
export const isLocalDateTime = (s: unknown): s is string => typeof s === 'string' && LOCAL_DT.test(s) && !isNaN(Date.parse(`${s}:00Z`));
export const isLocalDate = (s: unknown): s is string => typeof s === 'string' && LOCAL_D.test(s) && !isNaN(Date.parse(`${s}T00:00:00Z`));

/** Adds minutes to a local naive date-time string (pure calendar math, no timezone). */
export function addMinutes(local: string, minutes: number): string {
  const d = new Date(Date.parse(`${local}:00Z`) + minutes * 60_000);
  return d.toISOString().slice(0, 16);
}
/** Adds days to a local date string. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
/** Minutes between two local naive date-times. */
export function minutesBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60_000);
}

/** Local date "YYYY-MM-DD" in the user's timezone. */
export const localDate = (tz: string, now = new Date()) => toLocal({ dateTime: now.toISOString() }, tz).slice(0, 10);

/** The instant when the user's local day containing `now` began (for "today" in their timezone). */
export function localDayStart(tz: string, now = new Date()): Date {
  const wall = Date.parse(`${toLocal({ dateTime: now.toISOString() }, tz)}:00Z`);
  const offset = wall - Math.floor(now.getTime() / 60_000) * 60_000; // tz offset in ms
  return new Date(Date.parse(`${localDate(tz, now)}T00:00:00Z`) - offset);
}

/** Monday of the week containing a local date "YYYY-MM-DD". */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

/** Sunday on or before a local date: the start of a Bangladesh work week (Sunday to Thursday). */
export function sundayOf(date: string): string {
  return addDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay());
}
