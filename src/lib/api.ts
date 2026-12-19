import { readFunctionError } from './auth';
import { supabase } from './supabase';
import { refreshTaps } from './taps';

export type ApiResult<T> = { data: T | null; error: string | null; aiRestingUntil: string | null; limited?: boolean };

// Functions whose taps count against a daily allowance (see lib/taps.ts).
// Functions that add or remove items in the Approve queue: the tab badge recounts after them.
const QUEUE = new Set(['actions-decide', 'draft-reply', 'inbox-scan', 'command']);
export const PENDING_CHANGED = 'beyond:pending-changed';

const TAPPED = new Set(['socials', 'draft-reply', 'command', 'transcribe', 'log', 'brief', 'inbox-scan', 'money', 'push']);

/** Calls an Edge Function and normalises errors, including "AI is resting until …". */
export async function callFunction<T>(name: string, body: Record<string, unknown> | Blob = {}): Promise<ApiResult<T>> {
  const headers = body instanceof Blob ? { 'Content-Type': body.type || 'application/octet-stream' } : undefined;
  const { data, error } = await supabase.functions.invoke<T>(name, { body, headers });
  if (TAPPED.has(name)) refreshTaps();
  if (QUEUE.has(name)) window.dispatchEvent(new Event(PENDING_CHANGED));
  if (!error) return { data: data ?? null, error: null, aiRestingUntil: null };
  const ctx = (error as { context?: Response }).context;
  // A tap limit: the message is already written for him.
  if (ctx && ctx.status === 429) {
    try {
      const b = await ctx.clone().json();
      if (b?.tap) return { data: null, error: String(b.error), aiRestingUntil: null, limited: true };
    } catch {
      /* fall through */
    }
  }
  if (ctx && ctx.status === 503) {
    try {
      const b = await ctx.clone().json();
      if (b?.error === 'ai_resting') return { data: null, error: 'ai_resting', aiRestingUntil: b.until ?? 'unknown' };
    } catch {
      /* fall through */
    }
  }
  return { data: null, error: await readFunctionError(error), aiRestingUntil: null };
}

/** Error text for a banner: tap-limit messages as they are, other errors after a short prefix. */
export function errorText(r: { error: string | null; limited?: boolean }, prefix: string): string {
  return r.limited ? r.error ?? '' : `${prefix}: ${r.error}`;
}

export function restingMessage(until: string | null): string {
  if (!until || until === 'unknown') return 'AI is resting for a bit. You can still read, edit and send yourself.';
  const t = new Date(until);
  const time = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `AI is resting until ${time} (free daily limits). You can still read, edit and send yourself.`;
}

export type EmailPayload = {
  threadId: string;
  to: string;
  toName: string;
  subject: string;
  body: string;
};

/** Calendar proposals. Times are the user's wall clock: "2026-12-18T16:00", or "2026-12-18" all-day. */
export type EventCreatePayload = {
  summary: string; start: string; end: string; allDay: boolean; tz: string; location?: string; attendees: string[]; command?: string;
};
export type EventMovePayload = {
  eventId: string; summary: string; start: string; end: string; allDay: boolean; tz: string;
  from: { start: string; end: string }; guests: number; command?: string;
};

export type PendingAction = {
  id: string;
  type: string;
  title: string;
  /** EmailPayload for email_reply / email_nudge; event payloads for event_create / event_move. */
  payload: EmailPayload & Partial<EventCreatePayload> & Partial<EventMovePayload>;
  model: string | null;
  origin: string;
  created_at: string;
  /** From email_triage: when the email arrived and why the AI picked it. */
  email?: { received_at: string; reason: string | null; priority: number | null; gist?: string | null; snippet?: string | null };
  /** From followups (nudges only): when he sent the email that got no answer. */
  followup?: { sent_at: string };
};

/** A sent email still waiting for an answer, not nudged yet. */
export type FollowupRow = { thread_id: string; to_name: string; to_email: string; subject: string; sent_at: string };

export type PrepPerson = {
  name: string; email: string; last_at: string | null; last_subject: string | null; last_dir: 'from' | 'to' | null;
};
export type MeetingPrep = {
  event_id: string; summary: string; start_at: string; end_at: string; location: string | null; link: string | null;
  people: PrepPerson[]; about: string | null; goals: string[]; model: string | null;
};

/** "5 days" since an instant. */
export function daysSince(iso: string): string {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d === 1 ? '1 day' : `${d} days`;
}

/** Meeting time in the phone's local time: "Today, 3:00 – 4:00 PM", "Tomorrow, 9:30 – 10:00 AM". */
export function meetingTime(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const t = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(s) - day(new Date())) / 86_400_000);
  const label = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : s.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${label}, ${t(s)} – ${t(e)}`;
}

/** When an email arrived, in the phone's local time: "10:42 AM", "Yesterday, 4:10 PM", "Mon 14 Dec, 9:00 AM". */
export function emailTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(d)) / 86400000);
  if (diffDays === 0) return time;
  if (diffDays === 1) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

export const PRIORITY_LABEL: Record<number, string> = { 1: 'Important', 2: 'Normal', 3: 'Low' };

export type TriageRow = {
  thread_id: string;
  from_name: string;
  from_email: string;
  subject: string;
  snippet: string;
  reason: string | null;
  priority: number | null;
  received_at: string;
};

export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/**
 * "Thu 18 Dec, 4:00 – 5:00 PM" from wall-clock strings (no timezone maths: they are already local).
 * All-day: "Sat 20 Dec" or "Sat 20 – Mon 22 Dec" (end is exclusive, as in Google Calendar).
 */
export function formatWhen(start: string, end: string, allDay: boolean): string {
  const asUtc = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00Z` : `${s}:00Z`);
  const day = (d: Date) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
  const time = (d: Date) => d.toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
  const s = asUtc(start);
  const e = asUtc(end);
  if (allDay) {
    const last = new Date(e.getTime() - 86_400_000);
    return last.getTime() > s.getTime() ? `${day(s)} – ${day(last)}` : day(s);
  }
  if (start.slice(0, 10) === end.slice(0, 10)) return `${day(s)}, ${time(s)} – ${time(e)}`;
  return `${day(s)}, ${time(s)} – ${day(e)}, ${time(e)}`;
}

export const isEventAction = (type: string) => type === 'event_create' || type === 'event_move';

/**
 * Wakes Edge Functions in the background. Supabase puts idle functions to sleep and the first
 * call then takes ~2 s longer; warming them when a screen opens hides that delay. No data is sent.
 */
export function warmFunctions(...names: string[]) {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (!base) return;
  for (const n of names) fetch(`${base}/functions/v1/${n}?warm=1`, { method: 'POST' }).catch(() => {});
}

// ---- briefings (shapes match supabase/functions/_shared/brief.ts) ----

export type BriefMeeting = { event_id: string; title: string; start: string; end: string; all_day: boolean; with: string[]; outside: boolean };
export type DailyBrief = {
  summary: string | null;
  meetings: BriefMeeting[];
  emails: { drafts_ready: number; nudges_ready: number; needs_reply: number; top: { from: string; subject: string }[] };
  news: { topic: string; items: { title: string; source: string; link: string; takeaway: string | null }[] }[];
  topics_missing: boolean;
  renewals?: { vendor: string; amount: number | null; currency: string | null; due: string }[];
};
export type WeeklyReport = {
  summary: string | null;
  numbers: {
    replies_sent: number; nudges_sent: number; calendar_changes: number;
    meetings: number; outside_meetings: number; followups_answered: number; waiting_now: number;
  };
  wins: string[];
  next: string[];
  upcoming: { title: string; start: string; outside: boolean }[];
  goals?: { name: string; unit: string; done: number; target: number }[];
  spent?: { currency: string; total: number }[];
};

/** The phone's local date as "YYYY-MM-DD" (the brief is stored per local day). */
export function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "9:30 AM" for timed events, "All day" otherwise. */
export function clockTime(iso: string, allDay = false): string {
  return allDay ? 'All day' : new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// ---- money ----

export type Receipt = {
  message_id: string; status: string; vendor: string | null; amount: number | null; currency: string | null;
  paid_on: string | null; subject: string | null; drive_link: string | null; renews_on: string | null;
};
export type Subscription = {
  id: string; vendor: string; vendor_key: string; amount: number | null; currency: string | null;
  cadence: 'monthly' | 'yearly' | 'other'; last_paid: string | null; next_due: string | null; source: string; status: string;
};

const SYMBOLS: Record<string, string> = { BDT: '৳', USD: '$', EUR: '€', GBP: '£', INR: '₹' };

/** "৳1,100" / "$15.49" */
export function money(amount: number | null, currency: string | null): string {
  if (amount === null || amount === undefined) return '—';
  const n = Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return currency ? `${SYMBOLS[currency] ?? `${currency} `}${n}` : n;
}

/** Totals per currency (no conversion: rates would need a paid or unreliable source). */
export function totals(rows: { amount: number | null; currency: string | null }[]): { currency: string; total: number }[] {
  const by = new Map<string, number>();
  for (const r of rows) if (r.amount !== null && r.currency) by.set(r.currency, (by.get(r.currency) ?? 0) + Number(r.amount));
  return [...by].map(([currency, total]) => ({ currency, total })).sort((a, b) => b.total - a.total);
}

/** "in 3 days", "tomorrow", "today" for a local date. */
export function inDays(date: string): string {
  const n = Math.round((Date.parse(`${date}T00:00:00`) - Date.parse(`${todayLocal()}T00:00:00`)) / 86_400_000);
  if (n < 0) return `${-n} days ago`;
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}

export const shortDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// ---- reading an email in the app ----

export type EmailViewMessage = {
  from_name: string; from_email: string; mine: boolean; date: string;
  text: string; html: string | null; hidden_images: number; attachments: { name: string; size: number }[];
};
export type EmailView = { thread_id: string; subject: string; total: number; gmail_url: string; messages: EmailViewMessage[] };

const emailCache = new Map<string, Promise<ApiResult<EmailView>>>();

/** One thread for reading (cached for the session, so reopening a card is instant). */
export function getEmailView(threadId: string): Promise<ApiResult<EmailView>> {
  let p = emailCache.get(threadId);
  if (!p) {
    p = callFunction<EmailView>('email-view', { thread_id: threadId }).then((r) => {
      if (r.error) emailCache.delete(threadId); // try again next time
      return r;
    });
    emailCache.set(threadId, p);
  }
  return p;
}
