import { Check, Copy, Lightbulb, MessageCircle, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Card, Screen } from '@/components/Screen';
import { callFunction, restingMessage, shortDate, warmFunctions } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Idea = {
  id: string; week_start: string; title: string; hook: string; outline: string[];
  platform: string | null; based_on: string | null; status: string;
};

const H2 = 'flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-soft';
const PLATFORMS = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
];
const TONES = [
  { id: 'warm', label: 'Warm' },
  { id: 'short', label: 'Short' },
  { id: 'professional', label: 'Professional' },
  { id: 'grateful', label: 'Grateful' },
];

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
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
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
  };
  return { copied, copy };
}

function CopyButton({ id, text, copied, copy }: { id: string; text: string } & ReturnType<typeof useCopy>) {
  const done = copied === id;
  return (
    <button
      type="button"
      onClick={() => copy(id, text)}
      className={`flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold ${done ? 'bg-ok text-white' : 'bg-coral text-white hover:bg-coral-press'}`}
    >
      {done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      {done ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function Socials() {
  const { session } = useAuth();
  const clip = useCopy();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [busy, setBusy] = useState<'ideas' | 'reply' | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string } | null>(null);
  const [comment, setComment] = useState('');
  const [post, setPost] = useState('');
  const [tone, setTone] = useState('warm');
  const [replies, setReplies] = useState<string[]>([]);
  const [voice, setVoice] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['linkedin']);
  const [savedVoice, setSavedVoice] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from('content_ideas').select('*').in('status', ['new', 'saved'])
      .order('week_start', { ascending: false }).order('created_at').limit(12);
    setIdeas((data ?? []) as Idea[]);
  }, []);

  useEffect(() => {
    load();
    warmFunctions('socials');
    supabase.from('settings').select('social_voice, social_platforms').maybeSingle().then(({ data }) => {
      setVoice((data?.social_voice as string) ?? '');
      setPlatforms((data?.social_platforms as string[]) ?? ['linkedin']);
    });
  }, [load]);

  const newIdeas = async () => {
    setBusy('ideas');
    setNotice(null);
    const r = await callFunction<{ ideas?: number; limited?: boolean }>('socials', { op: 'ideas' });
    setBusy(null);
    if (r.aiRestingUntil) setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    else if (r.error) setNotice({ tone: 'warn', text: `Couldn't get ideas: ${r.error}` });
    else if (r.data?.limited) setNotice({ tone: 'info', text: 'That\'s 3 rounds of ideas today (free AI limits). More tomorrow.' });
    await load();
  };

  const setStatus = async (i: Idea, status: 'saved' | 'used' | 'dismissed') => {
    await supabase.from('content_ideas').update({ status }).eq('id', i.id);
    await load();
  };

  const draftReplies = async () => {
    if (!comment.trim()) return;
    setBusy('reply');
    setNotice(null);
    setReplies([]);
    const r = await callFunction<{ replies: string[] }>('socials', { op: 'reply', comment, post: post || undefined, tone, platform: platforms[0] });
    setBusy(null);
    if (r.aiRestingUntil) return setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setNotice({ tone: 'warn', text: `Couldn't draft: ${r.error}` });
    setReplies(r.data?.replies ?? []);
  };

  const saveVoice = async (nextPlatforms = platforms) => {
    await supabase.from('settings').upsert({
      user_id: session!.user.id, social_voice: voice.trim().slice(0, 300), social_platforms: nextPlatforms, updated_at: new Date().toISOString(),
    });
    setSavedVoice(true);
    setTimeout(() => setSavedVoice(false), 1500);
  };

  const togglePlatform = (id: string) => {
    const next = platforms.includes(id) ? platforms.filter((p) => p !== id) : [...platforms, id];
    if (!next.length) return;
    setPlatforms(next);
    saveVoice(next);
  };

  const ideaText = (i: Idea) => [i.hook, '', ...i.outline.map((o) => `• ${o}`)].join('\n');

  return (
    <Screen title="Socials" subtitle="Ideas and replies to copy. Beyond never posts for you." back={{ href: '/more', label: 'More' }}>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <section className="flex flex-col gap-2">
        <div className="flex items-center">
          <h2 className={`${H2} flex-1`}><Lightbulb size={14} aria-hidden /> Post ideas</h2>
          {ideas?.length ? (
            <button type="button" onClick={newIdeas} disabled={busy !== null} className="flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-coral disabled:opacity-60">
              <RefreshCw size={14} aria-hidden className={busy === 'ideas' ? 'animate-spin' : ''} /> {busy === 'ideas' ? 'Thinking…' : 'New ideas'}
            </button>
          ) : null}
        </div>
        {ideas === null ? (
          <p className="text-sm text-ink-soft">Loading…</p>
        ) : ideas.length === 0 ? (
          <Card>
            <p className="text-sm text-ink">3 ideas arrive every Monday at 8:00 AM, based on your week.</p>
            <button type="button" onClick={newIdeas} disabled={busy !== null} className="mt-3 h-11 w-full rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60">
              {busy === 'ideas' ? 'Thinking… (about 10 s)' : 'Get ideas now'}
            </button>
          </Card>
        ) : (
          ideas.map((i) => (
            <article key={i.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start gap-2">
                <h3 className="flex-1 text-base font-semibold text-ink">{i.title}</h3>
                {i.platform ? <span className="shrink-0 rounded-full bg-sky px-2 py-0.5 text-[11px] font-semibold text-sky-ink">{i.platform}</span> : null}
              </div>
              <p className="text-sm leading-6 text-ink">“{i.hook}”</p>
              {i.outline.length ? (
                <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink-soft">{i.outline.map((o) => <li key={o}>{o}</li>)}</ul>
              ) : null}
              <p className="text-xs text-ink-soft">
                {i.based_on ? `From your week: ${i.based_on} · ` : ''}week of {shortDate(i.week_start)}{i.status === 'saved' ? ' · saved' : ''}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton id={i.id} text={ideaText(i)} {...clip} />
                {i.status !== 'saved' ? (
                  <button type="button" onClick={() => setStatus(i, 'saved')} className="h-10 rounded-xl border border-line px-3 text-sm font-medium text-ink">Save</button>
                ) : null}
                <button type="button" onClick={() => setStatus(i, 'used')} className="h-10 rounded-xl border border-line px-3 text-sm font-medium text-ink">Posted it</button>
                <button type="button" onClick={() => setStatus(i, 'dismissed')} className="h-10 px-2 text-sm text-ink-soft">Not for me</button>
              </div>
            </article>
          ))
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}><MessageCircle size={14} aria-hidden /> Reply to a comment</h2>
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Paste the comment here"
            aria-label="The comment"
            className="w-full rounded-xl border border-line bg-bg p-3 text-sm text-ink outline-none focus:border-coral"
          />
          <details>
            <summary className="cursor-pointer text-sm text-ink-soft">Add your post for context (optional)</summary>
            <textarea
              value={post}
              onChange={(e) => setPost(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Paste your post"
              aria-label="Your post"
              className="mt-2 w-full rounded-xl border border-line bg-bg p-3 text-sm text-ink outline-none focus:border-coral"
            />
          </details>
          <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-2">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tone === t.id}
                onClick={() => setTone(t.id)}
                className={`h-9 rounded-full px-3 text-sm font-medium ${tone === t.id ? 'bg-ink text-bg' : 'border border-line text-ink'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={draftReplies}
            disabled={busy !== null || !comment.trim()}
            className="h-11 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-50"
          >
            {busy === 'reply' ? 'Writing…' : 'Draft 3 replies'}
          </button>
        </div>
        {replies.map((r, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <p className="whitespace-pre-wrap text-sm leading-6 text-ink">{r}</p>
            <div><CopyButton id={`r${i}`} text={r} {...clip} /></div>
          </div>
        ))}
        {replies.length ? <p className="text-xs text-ink-soft">Copy one, then paste it under the comment yourself.</p> : null}
      </section>

      <Card>
        <h2 className="text-base font-semibold text-ink">Your voice</h2>
        <p className="mt-1 text-sm text-ink-soft">Where you post and how you sound. Used for ideas and replies.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={platforms.includes(p.id)}
              onClick={() => togglePlatform(p.id)}
              className={`h-9 rounded-full px-3 text-sm font-medium ${platforms.includes(p.id) ? 'bg-ink text-bg' : 'border border-line text-ink'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <textarea
          value={voice}
          onChange={(e) => setVoice(e.target.value)}
          onBlur={() => saveVoice()}
          rows={2}
          maxLength={300}
          placeholder="e.g. Friendly and direct, short sentences, shares lessons from building in Bangladesh"
          aria-label="Your voice"
          className="mt-3 w-full rounded-xl border border-line bg-bg p-3 text-sm text-ink outline-none focus:border-coral"
        />
        <p className="mt-1 text-xs text-ink-soft">{savedVoice ? 'Saved.' : 'Saved when you leave the box.'}</p>
      </Card>
    </Screen>
  );
}
