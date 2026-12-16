import { Link, router } from 'expo-router';
import { History, Lock, Mail, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Screen } from '@/components/Screen';
import { callFunction, emailTime, restingMessage, type PendingAction, type TriageRow } from '@/lib/api';
import { supabase } from '@/lib/supabase';

type ScanResult = { candidates: number; needs_reply_without_draft: number; drafted: number; ai_resting_until: string | null };

export default function Approve() {
  const [pending, setPending] = useState<PendingAction[] | null>(null);
  const [waiting, setWaiting] = useState<TriageRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null); // id of the row being worked on
  const [notice, setNotice] = useState<{ tone: 'info' | 'warn' | 'ok'; text: string } | null>(null);

  const load = useCallback(async () => {
    const [{ data: acts, error: e1 }, { data: tri, error: e2 }] = await Promise.all([
      supabase.from('actions').select('id, type, title, payload, model, origin, created_at')
        .eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('email_triage').select('thread_id, from_name, from_email, subject, snippet, reason, priority, received_at')
        .eq('status', 'open').eq('needs_reply', true).is('action_id', null)
        .order('priority', { ascending: true }).order('received_at', { ascending: false }).limit(20),
    ]);
    if (e1 || e2) setNotice({ tone: 'warn', text: `Couldn't load drafts: ${(e1 ?? e2)!.message}` });
    // Attach when each email arrived and why it was picked, then sort: important first, newest first.
    const list = (acts ?? []) as PendingAction[];
    if (list.length) {
      const { data: info } = await supabase.from('email_triage').select('action_id, received_at, reason, priority')
        .in('action_id', list.map((a) => a.id));
      const byAction = new Map((info ?? []).map((i) => [i.action_id as string, i]));
      for (const a of list) a.email = byAction.get(a.id);
      list.sort((x, y) =>
        (x.email?.priority ?? 2) - (y.email?.priority ?? 2) ||
        (y.email?.received_at ?? y.created_at).localeCompare(x.email?.received_at ?? x.created_at));
    }
    setPending(list);
    setWaiting((tri ?? []) as TriageRow[]);
  }, []);

  const scan = useCallback(async () => {
    setScanning(true);
    setNotice(null);
    const r = await callFunction<ScanResult>('inbox-scan');
    setScanning(false);
    if (r.error && !r.aiRestingUntil) setNotice({ tone: 'warn', text: `Couldn't check your inbox: ${r.error}` });
    else if (r.aiRestingUntil || r.data?.ai_resting_until) setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil ?? r.data!.ai_resting_until) });
    else if (r.data && r.data.drafted > 0) setNotice({ tone: 'ok', text: `Drafted ${r.data.drafted} new ${r.data.drafted === 1 ? 'reply' : 'replies'}.` });
    await load();
  }, [load]);

  useEffect(() => {
    load().then(scan);
  }, [load, scan]);

  const decide = async (a: PendingAction, decision: 'approve' | 'skip') => {
    setBusy(a.id);
    const r = await callFunction<{ status: string }>('actions-decide', { action_id: a.id, decision });
    setBusy(null);
    if (r.error) setNotice({ tone: 'warn', text: `Not done: ${r.error}` });
    else setNotice({ tone: 'ok', text: decision === 'approve' ? `Sent to ${a.payload.toName}.` : 'Skipped.' });
    await load();
  };

  const draftNow = async (t: TriageRow) => {
    setBusy(t.thread_id);
    const r = await callFunction<{ actionId: string }>('draft-reply', { thread_id: t.thread_id });
    setBusy(null);
    if (r.aiRestingUntil) return setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setNotice({ tone: 'warn', text: `Couldn't draft: ${r.error}` });
    router.push({ pathname: '/draft', params: { id: r.data!.actionId } });
  };

  return (
    <Screen title="Approve" subtitle="Drafts wait here until you say yes.">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={scan}
          disabled={scanning}
          className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink disabled:opacity-60"
        >
          <RefreshCw size={16} aria-hidden className={scanning ? 'animate-spin' : ''} />
          {scanning ? 'Checking inbox…' : 'Check inbox'}
        </button>
        <Link href="/history" className="ml-auto flex h-11 items-center gap-2 px-2 text-sm font-medium text-coral">
          <History size={16} aria-hidden /> History
        </Link>
      </div>

      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
          Ready for you {pending?.length ? `· ${pending.length}` : ''}
        </h2>
        {pending === null ? (
          <p className="text-sm text-ink-soft">Loading…</p>
        ) : pending.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-ink-soft">No drafts waiting.</p>
        ) : (
          pending.map((a) => (
            <article key={a.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between text-xs text-ink-soft">
                <span className="font-semibold uppercase tracking-wide text-sky-ink">
                  Reply{a.email?.priority === 1 ? ' · Important' : ''}
                </span>
                {a.email ? <span>Received {emailTime(a.email.received_at)}</span> : null}
              </div>
              <h3 className="text-base font-semibold text-ink">{a.title}</h3>
              <p className="text-sm text-ink-soft">{a.payload.subject}</p>
              {a.email?.reason ? <p className="text-xs italic text-ink-soft">Why: {a.email.reason}</p> : null}
              <p className="line-clamp-3 whitespace-pre-line text-sm text-ink">{a.payload.body}</p>
              {a.model ? <p className="text-xs text-ink-soft">Drafted by {a.model}</p> : null}
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  disabled={busy === a.id}
                  onClick={() => decide(a, 'approve')}
                  className="h-11 flex-1 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60"
                >
                  {busy === a.id ? 'Sending…' : 'Approve & send'}
                </button>
                <Link
                  href={{ pathname: '/draft', params: { id: a.id } }}
                  className="flex h-11 flex-1 items-center justify-center rounded-xl border border-line text-sm font-medium text-ink"
                >
                  Review
                </Link>
                <button
                  type="button"
                  disabled={busy === a.id}
                  onClick={() => decide(a, 'skip')}
                  className="h-11 px-3 text-sm font-medium text-ink-soft"
                >
                  Skip
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {waiting.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Needs a reply · {waiting.length}</h2>
          {waiting.map((t) => (
            <article key={t.thread_id} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose text-coral">
                <Mail size={18} aria-hidden />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-semibold text-ink">{t.from_name}</span>
                  <span className="shrink-0 text-xs text-ink-soft">{emailTime(t.received_at)}</span>
                </p>
                <p className="truncate text-sm text-ink">{t.subject}</p>
                {t.reason ? <p className="text-xs italic text-ink-soft">Why: {t.reason}</p> : null}
              </div>
              <button
                type="button"
                disabled={busy === t.thread_id}
                onClick={() => draftNow(t)}
                className="h-11 shrink-0 rounded-xl border border-line px-3 text-sm font-medium text-coral disabled:opacity-60"
              >
                {busy === t.thread_id ? 'Drafting…' : 'Draft reply'}
              </button>
            </article>
          ))}
        </section>
      ) : null}

      <p className="flex items-center justify-center gap-2 pt-2 text-xs text-ink-soft">
        <Lock size={14} aria-hidden /> Nothing is sent without your tap.
      </p>
    </Screen>
  );
}
