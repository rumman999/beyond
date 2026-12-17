import { Bookmark, Check, CheckCheck, Copy, RefreshCw, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { NavLink } from '@/components/NavLink';
import { Card, Screen } from '@/components/Screen';
import { callFunction, errorText, restingMessage, warmFunctions } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';

type Idea = { id: string; title: string; hook: string; outline: string[]; status: string };

const TONES = ['Warm', 'Short', 'Professional', 'Grateful'];
const REASONS = [
  { id: 'too_personal', label: 'Too personal' },
  { id: 'off_topic', label: 'Off-topic' },
  { id: 'too_salesy', label: 'Too salesy' },
  { id: 'not_my_voice', label: 'Not my voice' },
];

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
      className={`flex h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white ${done ? 'bg-ok' : 'bg-coral hover:bg-coral-press'}`}
    >
      {done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

const iconBtn = 'flex h-10 w-10 items-center justify-center rounded-xl border border-line text-ink-soft hover:text-ink';

function IdeaCard({ idea, onChange }: { idea: Idea; onChange: () => void }) {
  const [asking, setAsking] = useState(false);
  const set = async (status: string, feedback?: string) => {
    await supabase.from('content_ideas').update(feedback ? { status, feedback } : { status }).eq('id', idea.id);
    onChange();
  };
  const text = [idea.hook, '', ...idea.outline.map((o) => `• ${o}`)].join('\n');

  return (
    <article className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
      <h3 className="text-base font-semibold text-ink">{idea.title}</h3>
      <p className="text-sm leading-6 text-ink-soft">{idea.hook}</p>
      {asking ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink">Why not? It helps next week’s ideas.</p>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button key={r.id} type="button" onClick={() => set('dismissed', r.id)} className="h-9 rounded-full border border-line px-3 text-sm text-ink">
                {r.label}
              </button>
            ))}
            <button type="button" onClick={() => set('dismissed')} className="h-9 px-2 text-sm text-ink-soft">Skip</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <CopyButton text={text} />
          <span className="flex-1" />
          {idea.status !== 'saved' ? (
            <button type="button" onClick={() => set('saved')} className={iconBtn} aria-label="Save" title="Save"><Bookmark size={17} /></button>
          ) : (
            <span className="text-xs text-ink-soft">Saved</span>
          )}
          <button type="button" onClick={() => set('used')} className={iconBtn} aria-label="I posted it" title="I posted it"><CheckCheck size={17} /></button>
          <button type="button" onClick={() => setAsking(true)} className={iconBtn} aria-label="Not for me" title="Not for me"><X size={17} /></button>
        </div>
      )}
    </article>
  );
}

function Ideas({ onNotice }: { onNotice: (n: { tone: 'warn' | 'info'; text: string } | null) => void }) {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasProfile, setHasProfile] = useState(true);
  const tap = useTap('ideas');

  const load = useCallback(async () => {
    const { data } = await supabase.from('content_ideas').select('id, week_start, title, hook, outline, status').in('status', ['new', 'saved'])
      .order('created_at', { ascending: false }).limit(12);
    const rows = ((data ?? []) as (Idea & { week_start: string })[]).reverse();
    // Only the newest batch of fresh ideas, plus anything he saved.
    const latest = rows.findLast((r) => r.status === 'new')?.week_start;
    setIdeas(rows.filter((r) => r.status === 'saved' || r.week_start === latest));
  }, []);

  useEffect(() => {
    load();
    supabase.from('settings').select('social_profile').maybeSingle().then(({ data }) => {
      const p = (data?.social_profile ?? {}) as { about?: string; examples?: string[] };
      setHasProfile(!!p.about || !!p.examples?.length);
    });
  }, [load]);

  const generate = async () => {
    setBusy(true);
    onNotice(null);
    const r = await callFunction('socials', { op: 'ideas' });
    setBusy(false);
    if (r.aiRestingUntil) onNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    else if (r.error) onNotice({ tone: 'warn', text: errorText(r, 'Couldn’t get ideas') });
    await load();
  };

  return (
    <>
      {!hasProfile ? (
        <NavLink href="/social-profile" className="flex items-center gap-3 rounded-2xl border border-rose-line bg-rose p-4">
          <UserRound size={20} className="shrink-0 text-coral" aria-hidden />
          <span className="flex-1 text-sm text-ink">Tell Beyond about you for ideas that sound like you.</span>
        </NavLink>
      ) : null}
      {ideas === null ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : ideas.length === 0 ? (
        <Card>
          <p className="text-sm text-ink">3 ideas arrive every Sunday at 8:00 AM.</p>
          <button type="button" onClick={generate} disabled={busy || tap.blocked} className="mt-3 h-11 w-full rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60">
            {busy ? 'Thinking… (about 15 s)' : 'Get ideas now'}
          </button>
          <TapNote tap={tap} className="mt-2 text-center" />
        </Card>
      ) : (
        <>
          {ideas.map((i) => <IdeaCard key={i.id} idea={i} onChange={load} />)}
          <button type="button" onClick={generate} disabled={busy || tap.blocked} className="flex h-10 items-center justify-center gap-1.5 text-sm font-medium text-coral disabled:opacity-60">
            <RefreshCw size={14} aria-hidden className={busy ? 'animate-spin' : ''} /> {busy ? 'Thinking…' : 'New ideas'}
          </button>
          <TapNote tap={tap} className="-mt-2 text-center" />
        </>
      )}
    </>
  );
}

function Reply({ onNotice }: { onNotice: (n: { tone: 'warn'; text: string } | null) => void }) {
  const [comment, setComment] = useState('');
  const [tone, setTone] = useState('Warm');
  const [busy, setBusy] = useState(false);
  const [replies, setReplies] = useState<string[]>([]);
  const tap = useTap('comment_reply');

  const draft = async () => {
    if (!comment.trim()) return;
    setBusy(true);
    onNotice(null);
    setReplies([]);
    const r = await callFunction<{ replies: string[] }>('socials', { op: 'reply', comment, tone: tone.toLowerCase() });
    setBusy(false);
    if (r.aiRestingUntil) return onNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return onNotice({ tone: 'warn', text: errorText(r, 'Couldn’t draft') });
    setReplies(r.data?.replies ?? []);
  };

  return (
    <>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Paste a comment"
          aria-label="The comment"
          className="w-full rounded-xl border border-line bg-bg p-3 text-sm text-ink outline-none focus:border-coral"
        />
        <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-2">
          {TONES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tone === t}
              onClick={() => setTone(t)}
              className={`h-9 rounded-full px-3 text-sm font-medium ${tone === t ? 'bg-ink text-bg' : 'border border-line text-ink'}`}
            >
              {t}
            </button>
          ))}
        </div>
        <button type="button" onClick={draft} disabled={busy || !comment.trim() || tap.blocked} className="h-11 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-50">
          {busy ? 'Writing…' : 'Draft replies'}
        </button>
        <TapNote tap={tap} className="text-center" />
      </div>
      {replies.map((r, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <p className="whitespace-pre-wrap text-sm leading-6 text-ink">{r}</p>
          <div><CopyButton text={r} /></div>
        </div>
      ))}
    </>
  );
}

export default function Socials() {
  const [tab, setTab] = useState<'ideas' | 'reply'>('ideas');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string } | null>(null);

  useEffect(() => {
    warmFunctions('socials');
  }, []);

  const tabBtn = (id: 'ideas' | 'reply', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => {
        setTab(id);
        setNotice(null);
      }}
      className={`h-9 flex-1 rounded-lg text-sm font-semibold ${tab === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-soft'}`}
    >
      {label}
    </button>
  );

  return (
    <Screen
      title="Socials"
      subtitle="Beyond never posts for you."
      back={{ href: '/more', label: 'More' }}
      action={
        <NavLink href="/social-profile" className="flex h-10 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-coral">
          <UserRound size={16} aria-hidden /> About you
        </NavLink>
      }
    >
      <div role="tablist" className="flex gap-1 rounded-xl bg-line p-1">
        {tabBtn('ideas', 'Post ideas')}
        {tabBtn('reply', 'Reply to a comment')}
      </div>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      {tab === 'ideas' ? <Ideas onNotice={setNotice} /> : <Reply onNotice={setNotice} />}
    </Screen>
  );
}
