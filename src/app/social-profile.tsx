import { Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const PLATFORMS = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
];

const box = 'w-full rounded-xl border border-line bg-bg p-3 text-sm text-ink outline-none focus:border-coral';
const label = 'text-sm font-semibold text-ink';
const hint = 'text-xs text-ink-soft';
const chip = (on: boolean) => `flex h-9 items-center gap-1 rounded-full px-3 text-sm font-medium ${on ? 'bg-ink text-bg' : 'border border-line text-ink'}`;

export default function SocialProfile() {
  const { session } = useAuth();
  const [loaded, setLoaded] = useState(false);
  const [about, setAbout] = useState('');
  const [voice, setVoice] = useState('');
  const [avoid, setAvoid] = useState('');
  const [pillars, setPillars] = useState<string[]>([]);
  const [newPillar, setNewPillar] = useState('');
  const [examples, setExamples] = useState<string[]>([]);
  const [platforms, setPlatforms] = useState<string[]>(['linkedin']);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  useEffect(() => {
    supabase.from('settings').select('social_voice, social_platforms, social_profile').maybeSingle().then(({ data }) => {
      const p = (data?.social_profile ?? {}) as { about?: string; pillars?: string[]; avoid?: string; examples?: string[] };
      setAbout(p.about ?? '');
      setPillars(p.pillars ?? []);
      setAvoid(p.avoid ?? '');
      setExamples(p.examples ?? []);
      setVoice((data?.social_voice as string) ?? '');
      setPlatforms((data?.social_platforms as string[]) ?? ['linkedin']);
      setLoaded(true);
    });
  }, []);

  const addPillar = () => {
    const v = newPillar.trim().slice(0, 60);
    if (v && pillars.length < 5 && !pillars.some((p) => p.toLowerCase() === v.toLowerCase())) setPillars([...pillars, v]);
    setNewPillar('');
  };

  const togglePlatform = (id: string) => {
    const next = platforms.includes(id) ? platforms.filter((p) => p !== id) : [...platforms, id];
    if (next.length) setPlatforms(next);
  };

  const save = async () => {
    setState('saving');
    const { error } = await supabase.from('settings').upsert({
      user_id: session!.user.id,
      social_voice: voice.trim().slice(0, 300),
      social_platforms: platforms,
      social_profile: {
        about: about.trim().slice(0, 500),
        pillars,
        avoid: avoid.trim().slice(0, 300),
        examples: examples.map((e) => e.trim().slice(0, 1500)).filter(Boolean).slice(0, 5),
      },
      updated_at: new Date().toISOString(),
    });
    setState(error ? 'error' : 'saved');
    if (!error) setTimeout(() => setState('idle'), 1800);
  };

  if (!loaded) {
    return <Screen title="About you" back={{ href: '/socials', label: 'Socials' }}><p className="text-sm text-ink-soft">Loading…</p></Screen>;
  }

  return (
    <Screen title="About you" subtitle="Used only to write your post ideas and replies." back={{ href: '/socials', label: 'Socials' }}>
      <section className="flex flex-col gap-1.5">
        <label htmlFor="about" className={label}>Who you are</label>
        <textarea id="about" value={about} onChange={(e) => setAbout(e.target.value)} rows={3} maxLength={500} className={box}
          placeholder="e.g. Founder of a fintech startup in Dhaka. I write for young founders and engineers. Goal: hire and build trust." />
      </section>

      <section className="flex flex-col gap-1.5">
        <span className={label}>Topics you post about</span>
        {pillars.length ? (
          <div className="flex flex-wrap gap-2">
            {pillars.map((p) => (
              <button key={p} type="button" onClick={() => setPillars(pillars.filter((x) => x !== p))} className={chip(true)} aria-label={`Remove ${p}`}>
                {p} <X size={14} aria-hidden />
              </button>
            ))}
          </div>
        ) : null}
        {pillars.length < 5 ? (
          <div className="flex gap-2">
            <input value={newPillar} onChange={(e) => setNewPillar(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPillar()}
              maxLength={60} placeholder="e.g. Hiring, Building in Bangladesh" aria-label="New topic" className={`${box} h-10 py-0`} />
            <button type="button" onClick={addPillar} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line text-ink" aria-label="Add topic">
              <Plus size={18} />
            </button>
          </div>
        ) : null}
        <p className={hint}>Up to 5. Each week covers different ones.</p>
      </section>

      <section className="flex flex-col gap-1.5">
        <label htmlFor="voice" className={label}>How you sound</label>
        <input id="voice" value={voice} onChange={(e) => setVoice(e.target.value)} maxLength={300} className={`${box} h-10 py-0`}
          placeholder="e.g. Friendly, direct, short sentences" />
      </section>

      <section className="flex flex-col gap-1.5">
        <label htmlFor="avoid" className={label}>Never suggest</label>
        <input id="avoid" value={avoid} onChange={(e) => setAvoid(e.target.value)} maxLength={300} className={`${box} h-10 py-0`}
          placeholder="e.g. politics, family, fundraising numbers" />
      </section>

      <section className="flex flex-col gap-1.5">
        <span className={label}>Where you post</span>
        <div className="flex flex-wrap gap-2">
          {PLATFORMS.map((p) => (
            <button key={p.id} type="button" aria-pressed={platforms.includes(p.id)} onClick={() => togglePlatform(p.id)} className={chip(platforms.includes(p.id))}>
              {p.label}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <span className={label}>Your best past posts</span>
        <p className={hint}>Paste up to 5. Ideas will match their style.</p>
        {examples.map((ex, i) => (
          <div key={i} className="relative">
            <textarea value={ex} onChange={(e) => setExamples(examples.map((x, j) => (j === i ? e.target.value : x)))} rows={4} maxLength={1500}
              aria-label={`Past post ${i + 1}`} className={`${box} pr-10`} placeholder="Paste a post" />
            <button type="button" onClick={() => setExamples(examples.filter((_, j) => j !== i))} aria-label={`Remove post ${i + 1}`}
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg text-ink-soft hover:text-ink">
              <X size={16} />
            </button>
          </div>
        ))}
        {examples.length < 5 ? (
          <button type="button" onClick={() => setExamples([...examples, ''])} className="flex h-10 w-fit items-center gap-1.5 text-sm font-medium text-coral">
            <Plus size={16} aria-hidden /> Add a post
          </button>
        ) : null}
      </section>

      {state === 'error' ? <Banner tone="warn">Couldn’t save. Try again.</Banner> : null}
      <button type="button" onClick={save} disabled={state === 'saving'}
        className={`h-12 rounded-xl text-sm font-semibold text-white disabled:opacity-60 ${state === 'saved' ? 'bg-ok' : 'bg-coral hover:bg-coral-press'}`}>
        {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Save'}
      </button>
    </Screen>
  );
}
