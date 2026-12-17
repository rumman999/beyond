import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ChevronRight, ExternalLink, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { NavLink } from '@/components/NavLink';
import { Card, Screen } from '@/components/Screen';
import {
  callFunction, errorText, clockTime, emailTime, inDays, money, restingMessage, todayLocal, warmFunctions,
  type DailyBrief, type WeeklyReport,
} from '@/lib/api';
import { fmtAmount } from '@/lib/logbook';
import { supabase } from '@/lib/supabase';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';

type Tab = 'today' | 'week';
type Saved<T> = { content: T; model: string | null; created_at: string; day?: string; week_end?: string };

const H2 = 'text-xs font-semibold uppercase tracking-wide text-ink-soft';

export default function Brief() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'week' ? 'week' : 'today');
  const [daily, setDaily] = useState<Saved<DailyBrief> | null | undefined>(undefined);
  const [weekly, setWeekly] = useState<Saved<WeeklyReport> | null | undefined>(undefined);
  const [prepped, setPrepped] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const remakeTap = useTap(tab === 'today' ? 'brief_remake' : 'weekly_remake');
  const [notice, setNotice] = useState<string | null>(null);

  // Opening Brief from a link (Home card, a notification) shows the tab that link asks for, not the last one used.
  useFocusEffect(
    useCallback(() => {
      if (params.tab === 'week' || params.tab === 'today') setTab(params.tab);
    }, [params.tab]),
  );

  const load = useCallback(async () => {
    const [{ data: b }, { data: w }] = await Promise.all([
      supabase.from('briefs').select('content, model, created_at, day').eq('day', todayLocal()).maybeSingle(),
      supabase.from('weekly_reports').select('content, model, created_at, week_end').order('week_end', { ascending: false }).limit(1).maybeSingle(),
    ]);
    setDaily((b as Saved<DailyBrief>) ?? null);
    setWeekly((w as Saved<WeeklyReport>) ?? null);
    const ids = ((b?.content as DailyBrief | undefined)?.meetings ?? []).filter((m) => m.outside).map((m) => m.event_id);
    if (ids.length) {
      const { data: p } = await supabase.from('meeting_preps').select('event_id').in('event_id', ids);
      setPrepped(new Set((p ?? []).map((x) => x.event_id as string)));
    }
  }, []);

  useEffect(() => {
    load();
    warmFunctions('brief');
  }, [load]);

  const makeNow = async () => {
    setBusy(true);
    setNotice(null);
    const r = await callFunction('brief', { kind: tab === 'today' ? 'daily' : 'weekly' });
    setBusy(false);
    if (r.aiRestingUntil) setNotice(restingMessage(r.aiRestingUntil));
    else if (r.error) setNotice(errorText(r, 'Couldn’t make it'));
    await load();
  };

  const remake = (
    <button
      type="button"
      onClick={makeNow}
      disabled={busy || remakeTap.blocked}
      className="flex h-10 w-fit items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink disabled:opacity-60"
    >
      <RefreshCw size={15} aria-hidden className={busy ? 'animate-spin' : ''} />
      {busy ? 'Writing… (about 10 s)' : 'Make it again now'}
    </button>
  );
  const remakeNote = <TapNote tap={remakeTap} className="-mt-2" />;

  return (
    <Screen title="Brief">
      <div role="tablist" aria-label="Brief" className="grid grid-cols-2 gap-1 rounded-xl bg-line p-1">
        {(['today', 'week'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => { setTab(t); setNotice(null); }}
            className={`h-9 rounded-lg text-sm font-medium ${tab === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-soft'}`}
          >
            {t === 'today' ? 'Today' : 'This week'}
          </button>
        ))}
      </div>

      {notice ? <Banner tone="warn">{notice}</Banner> : null}

      {tab === 'today' ? (
        daily === undefined ? <p className="text-sm text-ink-soft">Loading…</p>
        : daily === null ? (
          <Empty text="Your brief arrives every morning at 7:00 AM." busy={busy} onMake={makeNow} />
        ) : (
          <TodayView brief={daily} prepped={prepped} footer={<>{remake}{remakeNote}</>} />
        )
      ) : weekly === undefined ? <p className="text-sm text-ink-soft">Loading…</p>
      : weekly === null ? (
        <Empty text="Your weekly flight report arrives on Sunday at 7:00 PM." busy={busy} onMake={makeNow} />
      ) : (
        <WeekView report={weekly} footer={<>{remake}{remakeNote}</>} />
      )}
    </Screen>
  );
}

function Empty({ text, busy, onMake }: { text: string; busy: boolean; onMake: () => void }) {
  return (
    <Card>
      <p className="text-sm text-ink">{text}</p>
      <button
        type="button"
        onClick={onMake}
        disabled={busy}
        className="mt-3 h-11 w-full rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60"
      >
        {busy ? 'Writing… (about 10 s)' : 'Make it now'}
      </button>
    </Card>
  );
}

function Summary({ text, model, made }: { text: string | null; model: string | null; made: string }) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-rose-line bg-rose p-4">
      <p className="whitespace-pre-line text-base leading-7 text-ink">{text ?? 'The AI summary is missing today (free daily limits). The facts below are complete.'}</p>
      <p className="flex items-center gap-1 text-xs text-ink-soft">
        {model ? <><Sparkles size={12} aria-hidden /> {model} · </> : null}made {emailTime(made)}
      </p>
    </section>
  );
}

function TodayView({ brief, prepped, footer }: { brief: Saved<DailyBrief>; prepped: Set<string>; footer: React.ReactNode }) {
  const b = brief.content;
  const ready = b.emails.drafts_ready + b.emails.nudges_ready;
  return (
    <>
      <Summary text={b.summary} model={brief.model} made={brief.created_at} />

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Meetings today · {b.meetings.length}</h2>
        {b.meetings.length === 0 ? (
          <p className="text-sm text-ink-soft">No meetings today.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {b.meetings.map((m) => {
              const row = (
                <>
                  <span className="w-16 shrink-0 text-sm font-semibold text-sky-ink">{clockTime(m.start, m.all_day)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-ink">{m.title}</span>
                    {m.with.length ? <span className="truncate text-xs text-ink-soft">with {m.with.join(', ')}</span> : null}
                  </span>
                </>
              );
              return (
                <li key={m.event_id}>
                  {prepped.has(m.event_id) ? (
                    <NavLink href={`/meeting?id=${encodeURIComponent(m.event_id)}`} className="flex items-center gap-3 px-4 py-3">
                      {row}
                      <span className="shrink-0 text-xs font-medium text-coral">Prep</span>
                      <ChevronRight size={16} aria-hidden className="shrink-0 text-ink-soft" />
                    </NavLink>
                  ) : (
                    <div className="flex items-center gap-3 px-4 py-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Emails</h2>
        <NavLink href="/approve" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
          <span className="flex items-center gap-2 text-sm text-ink">
            <span className="flex-1">
              <b>{ready}</b> ready to approve · <b>{b.emails.needs_reply}</b> more need a reply
            </span>
            <ChevronRight size={16} aria-hidden className="text-ink-soft" />
          </span>
          {b.emails.top.map((e, i) => (
            <span key={i} className="truncate text-sm text-ink-soft">
              <span className="font-medium text-ink">{e.from}</span> · {e.subject}
            </span>
          ))}
        </NavLink>
      </section>

      {b.renewals?.length ? (
        <section className="flex flex-col gap-2">
          <h2 className={H2}>Renewing soon</h2>
          <NavLink href="/money" className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
            {b.renewals.map((r) => (
              <span key={r.vendor + r.due} className="flex text-sm text-ink">
                <span className="flex-1">{r.vendor} · {inDays(r.due)}</span>
                <span className="font-semibold">{money(r.amount, r.currency)}</span>
              </span>
            ))}
          </NavLink>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className={H2}>News</h2>
        {b.topics_missing ? (
          <p className="text-sm text-ink-soft">
            Pick up to 3 topics in <NavLink href="/settings" className="font-medium text-coral">Settings</NavLink> to get headlines here.
          </p>
        ) : b.news.every((n) => n.items.length === 0) ? (
          <p className="text-sm text-ink-soft">No fresh headlines for your topics today.</p>
        ) : (
          b.news.filter((n) => n.items.length).map((n) => (
            <div key={n.topic} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold capitalize text-ink">{n.topic}</h3>
              <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
                {n.items.map((it) => (
                  <li key={it.link}>
                    <a href={it.link} target="_blank" rel="noreferrer" className="flex gap-2 px-4 py-3">
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="line-clamp-2 text-sm font-medium text-ink">{it.title}</span>
                        {it.takeaway ? <span className="text-sm text-ink-soft">{it.takeaway}</span> : null}
                        <span className="text-xs text-ink-soft">{it.source}</span>
                      </span>
                      <ExternalLink size={14} aria-hidden className="mt-1 shrink-0 text-ink-soft" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
      {footer}
    </>
  );
}

function WeekView({ report, footer }: { report: Saved<WeeklyReport>; footer: React.ReactNode }) {
  const r = report.content;
  const n = r.numbers;
  const tiles: [string, number][] = [
    ['Emails sent', n.replies_sent + n.nudges_sent],
    ['Meetings', n.meetings],
    ['With outside people', n.outside_meetings],
    ['Answered after a nudge', n.followups_answered],
  ];
  return (
    <>
      <Summary text={r.summary} model={report.model} made={report.created_at} />
      <div className="grid grid-cols-2 gap-2">
        {tiles.map(([label, v]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-3">
            <p className="text-2xl font-bold text-ink">{v}</p>
            <p className="text-xs text-ink-soft">{label}</p>
          </div>
        ))}
      </div>
      {r.goals?.length ? (
        <section className="flex flex-col gap-2">
          <h2 className={H2}>Promises</h2>
          <ul className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            {r.goals.map((g) => {
              const pct = Math.min(100, Math.round((g.done / g.target) * 100));
              return (
                <li key={g.name} className="flex flex-col gap-1">
                  <span className="flex text-sm text-ink">
                    <span className="flex-1">{g.name}</span>
                    <span className="text-ink-soft">{fmtAmount(g.done)} / {fmtAmount(g.target)} {g.unit}</span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-line">
                    <span className={`block h-full rounded-full ${pct >= 100 ? 'bg-ok' : 'bg-coral'}`} style={{ width: `${pct}%` }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {r.spent?.length ? (
        <p className="-mt-2 text-sm text-ink">
          Spent this week: <b>{r.spent.map((x) => money(x.total, x.currency)).join(' · ')}</b>
        </p>
      ) : null}
      {r.wins.length ? (
        <section className="flex flex-col gap-2">
          <h2 className={H2}>Wins</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-6 text-ink">{r.wins.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      ) : null}
      {r.next.length ? (
        <section className="flex flex-col gap-2">
          <h2 className={H2}>What’s next</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-6 text-ink">{r.next.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      ) : null}
      {r.upcoming.length ? (
        <section className="flex flex-col gap-2">
          <h2 className={H2}>Coming up · {r.upcoming.length}</h2>
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {r.upcoming.map((u, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-28 shrink-0 text-sky-ink">
                  {new Date(u.start).toLocaleDateString([], { weekday: 'short', day: 'numeric' })}, {clockTime(u.start)}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink">{u.title}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {footer}
    </>
  );
}
