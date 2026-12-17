import { ArrowUp, ChevronRight, Mic, Pencil, Square, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { NavLink } from '@/components/NavLink';
import { Card, Screen } from '@/components/Screen';
import { callFunction, errorText, inDays, money, restingMessage, todayLocal, totals, warmFunctions, type Subscription } from '@/lib/api';
import { DEFAULT_GOALS, fmtAmount, nudge, thisWeek, type Entry, type Goal } from '@/lib/logbook';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useRecorder } from '@/lib/useRecorder';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';

const H2 = 'text-xs font-semibold uppercase tracking-wide text-ink-soft';

export default function Track() {
  const { session } = useAuth();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [spent, setSpent] = useState<{ currency: string; total: number }[]>([]);
  const [nextRenewal, setNextRenewal] = useState<Subscription | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const voiceTap = useTap('voice');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string; undo?: string[] } | null>(null);
  const week = thisWeek();

  const load = useCallback(async () => {
    const [{ data: g }, { data: e }] = await Promise.all([
      supabase.from('goals').select('*').eq('active', true).order('position'),
      supabase.from('log_entries').select('id, goal_id, amount, logged_on, note, created_at')
        .gte('logged_on', week.start).lte('logged_on', week.end).order('created_at', { ascending: false }),
    ]);
    const monthStart = `${todayLocal().slice(0, 7)}-01`;
    const [{ data: r }, { data: s }] = await Promise.all([
      supabase.from('receipts').select('amount, currency').in('status', ['filed', 'recorded']).gte('paid_on', monthStart),
      supabase.from('subscriptions').select('*').eq('status', 'active').gte('next_due', todayLocal()).order('next_due').limit(1),
    ]);
    setSpent(totals((r ?? []) as { amount: number | null; currency: string | null }[]));
    setNextRenewal(((s ?? [])[0] as Subscription) ?? null);
    setGoals((g ?? []) as Goal[]);
    setEntries(((e ?? []) as Entry[]).map((x) => ({ ...x, amount: Number(x.amount) })));
  }, [week.start, week.end]);

  useEffect(() => {
    load();
    warmFunctions('log', 'transcribe');
  }, [load]);

  const recorder = useRecorder(async (clip) => {
    setBusy(true);
    const r = await callFunction<{ text: string }>('transcribe', clip);
    setBusy(false);
    if (r.data?.text) setText(r.data.text.trim());
    else setNotice({ tone: 'warn', text: r.aiRestingUntil ? restingMessage(r.aiRestingUntil) : errorText(r, 'Couldn’t hear that') });
  });

  const nameOf = (id: string) => goals?.find((g) => g.id === id);

  const log = async () => {
    const sentence = text.trim();
    if (!sentence) return;
    setBusy(true);
    setNotice(null);
    const r = await callFunction<{ entries: { id: string; goal_id: string; amount: number }[] }>('log', { text: sentence, date: todayLocal() });
    setBusy(false);
    if (r.aiRestingUntil) return setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setNotice({ tone: 'warn', text: errorText(r, 'Not logged') });
    const got = r.data?.entries ?? [];
    if (!got.length) {
      return setNotice({ tone: 'info', text: 'I couldn\'t match that to a goal. Try something like "read 20 pages".' });
    }
    setText('');
    const parts = got.map((e) => {
      const g = nameOf(e.goal_id);
      return `${g?.name ?? 'Goal'} +${fmtAmount(Number(e.amount))} ${g?.unit ?? ''}`.trim();
    });
    setNotice({ tone: 'ok', text: `Logged: ${parts.join(', ')}`, undo: got.map((e) => e.id) });
    await load();
  };

  const remove = async (ids: string[]) => {
    await supabase.from('log_entries').delete().in('id', ids);
    setNotice(null);
    await load();
  };

  const startWithDefaults = async () => {
    setBusy(true);
    await supabase.from('goals').insert(DEFAULT_GOALS.map((g) => ({ ...g, user_id: session!.user.id })));
    setBusy(false);
    await load();
  };

  return (
    <Screen
      title="Track"
      subtitle={`Your promises this week · ${week.label}`}
      action={
        <NavLink href="/goals" className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-coral">
          <Pencil size={15} aria-hidden />
          <span>Goals</span>
        </NavLink>
      }
    >
      {goals === null ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : goals.length === 0 ? (
        <Card>
          <p className="text-base font-semibold text-ink">Set your weekly promises</p>
          <p className="mt-1 text-sm text-ink-soft">Start with walking, reading, writing and movies. You can change the names and targets anytime.</p>
          <button
            type="button"
            onClick={startWithDefaults}
            disabled={busy}
            className="mt-3 h-11 w-full rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60"
          >
            Start with these four
          </button>
          <NavLink href="/goals" className="mt-2 flex h-11 items-center justify-center text-sm font-medium text-coral">
            Make my own
          </NavLink>
        </Card>
      ) : (
        <>
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              log();
            }}
          >
            <label htmlFor="log" className={H2}>What did you do today?</label>
            <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 focus-within:border-coral">
              <input
                id="log"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={recorder.recording ? `Listening… ${recorder.seconds}s` : 'walked 30 min, read 20 pages'}
                disabled={recorder.recording}
                maxLength={300}
                className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base text-ink outline-none"
              />
              {recorder.supported ? (
                <button
                  type="button"
                  onClick={recorder.recording ? recorder.stop : recorder.start}
                  disabled={(busy || voiceTap.blocked) && !recorder.recording}
                  aria-label={recorder.recording ? 'Stop recording' : 'Say what you did'}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${recorder.recording ? 'bg-coral text-white' : 'bg-rose text-coral'}`}
                >
                  {recorder.recording ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}
                </button>
              ) : null}
              <button
                type="submit"
                disabled={busy || !text.trim()}
                aria-label="Log it"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-coral text-white disabled:opacity-40"
              >
                <ArrowUp size={18} aria-hidden />
              </button>
            </div>
            {recorder.error ? <p className="text-xs text-coral">{recorder.error}</p> : null}
            <TapNote tap={voiceTap} what="Voice" />
          </form>

          {notice ? (
            <Banner tone={notice.tone}>
              <span className="flex items-center gap-3">
                <span className="flex-1">{notice.text}</span>
                {notice.undo ? (
                  <button type="button" onClick={() => remove(notice.undo!)} className="shrink-0 font-semibold text-coral">
                    Undo
                  </button>
                ) : null}
              </span>
            </Banner>
          ) : null}

          <section className="flex flex-col gap-2">
            {goals.map((g) => {
              const done = entries.filter((e) => e.goal_id === g.id).reduce((a, e) => a + e.amount, 0);
              const target = Number(g.target);
              const pct = Math.min(100, Math.round((done / target) * 100));
              const kept = done >= target;
              return (
                <article key={g.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
                  <div className="flex items-baseline gap-2">
                    <h3 className="flex-1 text-base font-semibold text-ink">{g.name}</h3>
                    <span className="text-sm text-ink">
                      <b>{fmtAmount(done)}</b> <span className="text-ink-soft">/ {fmtAmount(target)} {g.unit}</span>
                    </span>
                  </div>
                  <div
                    className="h-2.5 overflow-hidden rounded-full bg-line"
                    role="progressbar"
                    aria-label={`${g.name} progress`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className={`h-full rounded-full ${kept ? 'bg-ok' : 'bg-coral'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-sm text-ink-soft">{nudge(done, target, g.unit)}</p>
                </article>
              );
            })}
          </section>

          {entries.length ? (
            <section className="flex flex-col gap-2">
              <h2 className={H2}>This week’s log</h2>
              <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
                {entries.slice(0, 30).map((e) => {
                  const g = nameOf(e.goal_id);
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-2 pl-4 pr-1">
                      <span className="w-12 shrink-0 text-xs text-ink-soft">
                        {new Date(`${e.logged_on}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' })}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm text-ink">
                          {g?.name ?? 'Goal'} <b>+{fmtAmount(e.amount)}</b> {g?.unit}
                        </span>
                        {e.note ? <span className="truncate text-xs text-ink-soft">{e.note}</span> : null}
                      </span>
                      <button
                        type="button"
                        onClick={() => remove([e.id])}
                        aria-label="Delete this entry"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <NavLink href="/money" className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
        <span className="flex items-center text-xs font-semibold uppercase tracking-wide text-ink-soft">
          <span className="flex-1">Money · {new Date().toLocaleDateString('en-GB', { month: 'long' })}</span>
          <ChevronRight size={16} aria-hidden />
        </span>
        <span className="text-2xl font-bold text-ink">
          {spent.length ? spent.map((t) => money(t.total, t.currency)).join(' · ') : 'No receipts yet'}
        </span>
        <span className="text-sm text-ink-soft">
          {nextRenewal?.next_due
            ? `${nextRenewal.vendor} renews ${inDays(nextRenewal.next_due)} · ${money(nextRenewal.amount, nextRenewal.currency)}`
            : 'Receipts from Gmail are filed to Drive every morning.'}
        </span>
      </NavLink>
    </Screen>
  );
}
