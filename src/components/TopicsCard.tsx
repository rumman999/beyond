import { Newspaper, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card } from './Screen';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const MAX = 3; // free-tier friendly: up to 3 topics × 4 headlines in one AI call

export function TopicsCard() {
  const { session } = useAuth();
  const [topics, setTopics] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase.from('settings').select('field_topics').maybeSingle().then(({ data }) => setTopics((data?.field_topics as string[]) ?? []));
  }, []);

  const save = async (next: string[]) => {
    setTopics(next);
    setSaving(true);
    await supabase.from('settings').upsert({ user_id: session!.user.id, field_topics: next, updated_at: new Date().toISOString() });
    setSaving(false);
  };

  const add = () => {
    const t = draft.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!t || topics.length >= MAX || topics.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    setDraft('');
    save([...topics, t]);
  };

  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Newspaper size={16} aria-hidden /> News topics
      </h2>
      <p className="mt-1 text-sm text-ink-soft">Headlines for the morning brief, up to {MAX} topics.</p>
      {topics.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {topics.map((t) => (
            <li key={t} className="flex h-9 items-center gap-1 rounded-full border border-line bg-bg pl-3 pr-1 text-sm text-ink">
              {t}
              <button
                type="button"
                aria-label={`Remove ${t}`}
                onClick={() => save(topics.filter((x) => x !== t))}
                className="flex h-7 w-7 items-center justify-center rounded-full text-ink-soft"
              >
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {topics.length < MAX ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. fintech Bangladesh"
            aria-label="New topic"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-coral"
          />
          <button type="submit" disabled={!draft.trim()} className="h-11 rounded-xl border border-line px-4 text-sm font-medium text-coral disabled:opacity-50">
            Add
          </button>
        </form>
      ) : null}
      <p className="mt-2 text-xs text-ink-soft">{saving ? 'Saving…' : 'Used from the next brief.'}</p>
    </Card>
  );
}
