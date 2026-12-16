import { readFunctionError } from './auth';
import { supabase } from './supabase';

export type ApiResult<T> = { data: T | null; error: string | null; aiRestingUntil: string | null };

/** Calls an Edge Function and normalises errors, including "AI is resting until …". */
export async function callFunction<T>(name: string, body: Record<string, unknown> = {}): Promise<ApiResult<T>> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (!error) return { data: data ?? null, error: null, aiRestingUntil: null };
  const ctx = (error as { context?: Response }).context;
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

export type PendingAction = {
  id: string;
  type: string;
  title: string;
  payload: EmailPayload;
  model: string | null;
  origin: string;
  created_at: string;
  /** From email_triage: when the email arrived and why the AI picked it. */
  email?: { received_at: string; reason: string | null; priority: number | null };
};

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
