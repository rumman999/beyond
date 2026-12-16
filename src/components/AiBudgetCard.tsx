import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Card } from './Screen';

type ModelRow = { label: string; strong: boolean; used: number; usable: number; resting_until: string | null; resets_at: string };
type Budget = {
  reserve: number;
  strong_left: number;
  strong_usable: number;
  next_strong_reset: string | null;
  drafts_today: number;
  auto_drafts_today: number;
  models: ModelRow[];
};

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Today's free AI budget: how many strong-model requests are left, the reserve, and per-model detail. */
export function AiBudgetCard() {
  const [b, setB] = useState<Budget | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    supabase.rpc('ai_budget', { p_day_start: dayStart }).then(({ data, error }) => {
      if (error || !data) setFailed(true);
      else setB(data as Budget);
    });
  }, []);

  if (failed) {
    return (
      <Card>
        <h2 className="text-base font-semibold text-ink">AI today</h2>
        <p className="mt-1 text-sm text-ink-soft">Couldn't load the AI budget.</p>
      </Card>
    );
  }
  if (!b) {
    return (
      <Card>
        <h2 className="text-base font-semibold text-ink">AI today</h2>
        <p className="mt-1 text-sm text-ink-soft">Loading…</p>
      </Card>
    );
  }

  const total = Math.max(b.strong_usable, 1);
  const usedPct = ((b.strong_usable - b.strong_left) / total) * 100;
  const reservePct = (Math.min(b.reserve, b.strong_usable) / total) * 100;
  const autoOn = b.strong_left > b.reserve;
  const forAuto = Math.max(0, b.strong_left - b.reserve);

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <Sparkles size={16} aria-hidden /> AI today
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${autoOn ? 'bg-surface text-ok ring-1 ring-line' : 'bg-rose text-coral'}`}
        >
          {autoOn ? 'Auto-drafting on' : 'Auto-drafting paused'}
        </span>
      </div>

      <p className="mt-3 text-sm text-ink">
        <span className="text-2xl font-bold tracking-tight">{b.strong_left}</span>
        <span className="text-ink-soft"> of {b.strong_usable} strong requests left</span>
      </p>

      {/* Bar: used (dark) · free for auto-drafts (coral) · reserve (rose, at the end). */}
      <div
        className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-coral"
        role="img"
        aria-label={`${b.strong_left} of ${b.strong_usable} left, ${b.reserve} kept in reserve`}
      >
        <div className="absolute inset-y-0 left-0 bg-ink-soft/50" style={{ width: `${usedPct}%` }} />
        <div className="absolute inset-y-0 right-0 border-l-2 border-surface bg-rose-line" style={{ width: `${reservePct}%` }} />
      </div>
      <p className="mt-2 text-xs text-ink-soft">
        {autoOn
          ? `${forAuto} for automatic drafts · ${b.reserve} kept for briefs and meeting prep`
          : `Only the reserve is left. Automatic drafts resume ${b.next_strong_reset ? `at ${clock(b.next_strong_reset)}` : 'tomorrow'}. You can still tap Draft.`}
      </p>

      <p className="mt-3 text-sm text-ink">
        Drafts today: <span className="font-semibold">{b.drafts_today}</span>
        <span className="text-ink-soft"> · {b.auto_drafts_today} automatic</span>
      </p>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink-soft">All models</summary>
        <ul className="mt-2 flex flex-col divide-y divide-line">
          {b.models.map((m) => (
            <li key={m.label} className="flex items-center justify-between gap-3 py-2">
              <span className="text-ink">
                {m.label}
                {m.strong ? <span className="ml-1 text-xs text-ink-soft">· strong</span> : null}
              </span>
              <span className="shrink-0 text-right text-xs text-ink-soft">
                {m.used}/{m.usable}
                {' · '}
                {m.resting_until ? `resting till ${clock(m.resting_until)}` : `resets ${clock(m.resets_at)}`}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}
