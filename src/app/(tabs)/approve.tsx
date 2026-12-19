import { router } from 'expo-router';
import { History, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { NavLink } from '@/components/NavLink';
import { Screen } from '@/components/Screen';
import { EventCard } from '@/components/EventCard';
import {
  callFunction, errorText, daysSince, emailTime, isEventAction, restingMessage, warmFunctions,
  type FollowupRow, type PendingAction, type TriageRow,
} from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';
import { EmailPeek } from '@/components/EmailPeek';

type ScanResult = {
  candidates: number; needs_reply_without_draft: number; drafted: number; nudged?: number; prepared?: number;
  ai_resting_until: string | null; busy?: boolean;
};

// Calendar cards first (you asked for them), then replies, then follow-up nudges.
const ORDER: Record<string, number> = { event_create: 0, event_move: 0, email_reply: 1, email_nudge: 2 };

export default function Approve() {
  const [pending, setPending] = useState<PendingAction[] | null>(null);
  const [waiting, setWaiting] = useState<TriageRow[]>([]);
  const [unanswered, setUnanswered] = useState<FollowupRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // id of the row being worked on
  const checkTap = useTap('inbox_check');
  const draftTap = useTap('draft');
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn' | 'ok'; text: string } | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); // the one card showing its email

  const load = useCallback(async () => {
    const [{ data: acts, error: e1 }, { data: tri, error: e2 }, { data: st }, { data: fol }] = await Promise.all([
      supabase.from('actions').select('id, type, title, payload, model, origin, created_at')
        .eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('email_triage').select('thread_id, from_name, from_email, subject, snippet, reason, priority, received_at')
        .eq('status', 'open').eq('needs_reply', true).is('action_id', null)
        .order('priority', { ascending: true }).order('received_at', { ascending: false }).limit(20),
      supabase.from('settings').select('inbox_checked_at').maybeSingle(),
      supabase.from('followups').select('thread_id, to_name, to_email, subject, sent_at')
        .eq('status', 'open').eq('expects_reply', true).is('action_id', null)
        .order('sent_at', { ascending: true }).limit(10),
    ]);
    setCheckedAt(st?.inbox_checked_at ?? null);
    if (e1 || e2) setNotice({ tone: 'warn', text: `Couldn't load drafts: ${(e1 ?? e2)!.message}` });
    // Attach when each email arrived and why it was picked, then sort: important first, newest first.
    const list = (acts ?? []) as PendingAction[];
    if (list.length) {
      const ids = list.map((a) => a.id);
      const [{ data: info }, { data: fu }] = await Promise.all([
        supabase.from('email_triage').select('action_id, received_at, reason, priority, gist, snippet').in('action_id', ids),
        supabase.from('followups').select('action_id, sent_at').in('action_id', ids),
      ]);
      const byAction = new Map((info ?? []).map((i) => [i.action_id as string, i]));
      const fuByAction = new Map((fu ?? []).map((f) => [f.action_id as string, f]));
      for (const a of list) {
        a.email = byAction.get(a.id);
        a.followup = fuByAction.get(a.id);
      }
      // Within each group: important first, newest first.
      list.sort((x, y) =>
        (ORDER[x.type] ?? 3) - (ORDER[y.type] ?? 3) ||
        (x.email?.priority ?? 2) - (y.email?.priority ?? 2) ||
        (y.email?.received_at ?? y.created_at).localeCompare(x.email?.received_at ?? x.created_at));
    }
    setPending(list);
    setWaiting((tri ?? []) as TriageRow[]);
    setUnanswered((fol ?? []) as FollowupRow[]);
  }, []);

  const scan = useCallback(async () => {
    setScanning(true);
    setNotice(null);
    const r = await callFunction<ScanResult>('inbox-scan');
    setScanning(false);
    if (r.data?.busy) setNotice({ tone: 'info', text: 'A check is already running. New drafts will show here in a minute.' });
    else if (r.error && !r.aiRestingUntil) setNotice({ tone: 'warn', text: errorText(r, 'Couldn’t check your inbox') });
    else if (r.aiRestingUntil || r.data?.ai_resting_until) setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil ?? r.data!.ai_resting_until) });
    else if (r.data && r.data.drafted + (r.data.nudged ?? 0) > 0) {
      const n = r.data.drafted + (r.data.nudged ?? 0);
      setNotice({ tone: 'ok', text: `Drafted ${n} new ${n === 1 ? 'email' : 'emails'}.` });
    }
    else if (r.data) setNotice({ tone: 'ok', text: 'Inbox checked. Nothing new.' });
    await load();
  }, [load]);

  // Opening the screen only reads what's ready (no AI). The inbox is checked every 30 minutes
  // from 6:30 AM to midnight by the server, or right away with the Check inbox button.
  useEffect(() => {
    load();
    warmFunctions('actions-decide', 'draft-reply', 'inbox-scan');
  }, [load]);

  const decide = async (a: PendingAction, decision: 'approve' | 'skip') => {
    setBusy(a.id);
    const r = await callFunction<{ status: string }>('actions-decide', { action_id: a.id, decision });
    setBusy(null);
    if (r.error) setNotice({ tone: 'warn', text: `Not done: ${r.error}` });
    else setNotice({ tone: 'ok', text: decision === 'skip' ? 'Skipped.' : isEventAction(a.type) ? 'Saved to your calendar.' : `Sent to ${a.payload.toName}.` });
    await load();
  };

  const draftNow = async (threadId: string, kind: 'reply' | 'nudge') => {
    setBusy(threadId);
    const r = await callFunction<{ actionId: string }>('draft-reply', kind === 'reply' ? { thread_id: threadId } : { nudge_thread_id: threadId });
    setBusy(null);
    if (r.aiRestingUntil) return setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setNotice({ tone: 'warn', text: errorText(r, 'Couldn’t draft') });
    router.push({ pathname: '/draft', params: { id: r.data!.actionId } });
  };

  return (
    <Screen
      title="Approve"
      action={
        <NavLink href="/history" className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-coral">
          <History size={16} aria-hidden />
          <span>History</span>
        </NavLink>
      }
    >
      <button
        type="button"
        onClick={scan}
        disabled={scanning || checkTap.blocked}
        className="flex h-10 w-fit items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink disabled:opacity-60"
      >
        <RefreshCw size={15} aria-hidden className={scanning ? 'animate-spin' : ''} />
        <span>{scanning ? 'Checking inbox…' : 'Check inbox'}</span>
      </button>
      <TapNote tap={checkTap} what="Inbox checks" className="-mt-2" />
      <TapNote tap={draftTap} what="Drafts on tap" className="-mt-2" />
      {checkedAt && !scanning ? (
        <p className="-mt-2 text-xs text-ink-soft">Last checked {emailTime(checkedAt)}. Checks every 30 min, 6:30 AM–12 AM.</p>
      ) : null}

      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
          Ready for you{pending?.length ? ` · ${pending.length}` : ''}
        </h2>
        {pending === null ? (
          <p className="text-sm text-ink-soft">Loading…</p>
        ) : pending.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-ink-soft">No drafts waiting.</p>
        ) : (
          pending.map((a) => isEventAction(a.type) ? (
            <EventCard key={a.id} action={a} busy={busy === a.id} onDecide={(d) => decide(a, d)} />
          ) : (
            <article key={a.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
              <div className="flex min-w-0 cursor-pointer flex-col gap-1" onClick={() => setOpenId(openId === a.id ? null : a.id)}>
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{a.payload.toName}</h3>
                  {a.type === 'email_nudge' ? (
                    <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-[11px] font-semibold text-ink">Follow-up</span>
                  ) : a.email?.priority === 1 ? (
                    <span className="shrink-0 rounded-full bg-rose px-2 py-0.5 text-[11px] font-semibold text-coral">Important</span>
                  ) : null}
                  {a.followup ? (
                    <span className="shrink-0 text-xs text-ink-soft">No reply · {daysSince(a.followup.sent_at)}</span>
                  ) : a.email ? (
                    <span className="shrink-0 text-xs text-ink-soft">{emailTime(a.email.received_at)}</span>
                  ) : null}
                </div>
                <p className="truncate text-sm text-ink-soft">{a.payload.subject}</p>
                {a.type !== 'email_nudge' && (a.email?.gist || a.email?.snippet) ? (
                  <p className="line-clamp-2 text-sm text-ink"><span className="font-medium text-ink-soft">They wrote: </span>{a.email.gist || a.email.snippet}</p>
                ) : null}
              </div>
              {a.payload.threadId ? (
                <div className="-my-1">
                  <EmailPeek
                    threadId={a.payload.threadId}
                    open={openId === a.id}
                    onToggle={() => setOpenId(openId === a.id ? null : a.id)}
                    label={openId === a.id ? 'Hide' : a.type === 'email_nudge' ? 'Read your email' : 'Read email'}
                  />
                </div>
              ) : null}
              <div className="flex flex-col gap-1 rounded-xl bg-bg p-3">
                <p className="text-xs font-semibold text-ink-soft">Your reply</p>
                <p className="line-clamp-2 text-sm leading-6 text-ink">{a.payload.body.replace(/\s+/g, ' ')}</p>
              </div>
              <div className="grid grid-cols-[auto_1fr_1.4fr] items-center gap-2">
                <button
                  type="button"
                  disabled={busy === a.id}
                  onClick={() => decide(a, 'skip')}
                  className="h-11 rounded-xl px-3 text-sm font-medium text-ink-soft disabled:opacity-60"
                >
                  Skip
                </button>
                <NavLink
                  href={`/draft?id=${a.id}`}
                  className="flex h-11 items-center justify-center rounded-xl border border-line text-sm font-medium text-ink"
                >
                  Review
                </NavLink>
                <button
                  type="button"
                  disabled={busy === a.id}
                  onClick={() => decide(a, 'approve')}
                  className="h-11 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60"
                >
                  {busy === a.id ? 'Sending…' : 'Send'}
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {waiting.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Needs a reply · {waiting.length}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {waiting.map((t) => (
              <li key={t.thread_id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="flex items-baseline gap-2 text-sm">
                    <span className="truncate font-semibold text-ink">{t.from_name}</span>
                    <span className="shrink-0 text-xs text-ink-soft">{emailTime(t.received_at)}</span>
                  </p>
                  <p className="truncate text-sm text-ink-soft">{t.subject}</p>
                </div>
                <button
                  type="button"
                  disabled={busy !== null || draftTap.blocked}
                  onClick={() => draftNow(t.thread_id, 'reply')}
                  className="h-10 shrink-0 rounded-xl border border-line px-3 text-sm font-medium text-coral disabled:opacity-60"
                >
                  {busy === t.thread_id ? 'Drafting…' : 'Draft'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {unanswered.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">No answer yet · {unanswered.length}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {unanswered.map((f) => (
              <li key={f.thread_id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="flex items-baseline gap-2 text-sm">
                    <span className="truncate font-semibold text-ink">{f.to_name}</span>
                    <span className="shrink-0 text-xs text-ink-soft">{daysSince(f.sent_at)}</span>
                  </p>
                  <p className="truncate text-sm text-ink-soft">{f.subject}</p>
                </div>
                <button
                  type="button"
                  disabled={busy !== null || draftTap.blocked}
                  onClick={() => draftNow(f.thread_id, 'nudge')}
                  className="h-10 shrink-0 rounded-xl border border-line px-3 text-sm font-medium text-coral disabled:opacity-60"
                >
                  {busy === f.thread_id ? 'Drafting…' : 'Nudge'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="flex items-center justify-center gap-2 pt-2 text-xs text-ink-soft">
        <Lock size={14} aria-hidden /> Nothing is sent without your tap.
      </p>
    </Screen>
  );
}
