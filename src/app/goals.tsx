import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/lib/auth';
import { type Goal } from '@/lib/logbook';
import { supabase } from '@/lib/supabase';

const UNITS = ['minutes', 'pages', 'words', 'movies', 'km', 'steps', 'times'];
const FIELD = 'h-11 min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-coral';

type Row = { id?: string; name: string; unit: string; target: string; keywords: string[] };

export default function Goals() {
  const { session } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase.from('goals').select('*').eq('active', true).order('position');
    setRows(((data ?? []) as Goal[]).map((g) => ({ id: g.id, name: g.name, unit: g.unit, target: String(Number(g.target)), keywords: g.keywords })));
  };

  useEffect(() => {
    load();
  }, []);

  const update = (i: number, patch: Partial<Row>) => setRows((r) => r!.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    if (!rows) return;
    const bad = rows.find((r) => !r.name.trim() || !r.unit.trim() || !(Number(r.target) > 0));
    if (bad) return setNotice('Each goal needs a name, a unit and a weekly target above 0.');
    setSaving(true);
    setNotice(null);
    for (const [i, r] of rows.entries()) {
      const values = { name: r.name.trim().slice(0, 40), unit: r.unit.trim().toLowerCase().slice(0, 20), target: Number(r.target), keywords: r.keywords, position: i };
      const { error } = r.id
        ? await supabase.from('goals').update(values).eq('id', r.id)
        : await supabase.from('goals').insert({ ...values, user_id: session!.user.id });
      if (error) {
        setSaving(false);
        return setNotice(`Couldn't save ${r.name}: ${error.message}`);
      }
    }
    setSaving(false);
    setNotice('Saved.');
    await load();
  };

  // Removing hides the goal (its past entries stay in old reports).
  const remove = async (i: number) => {
    const r = rows![i];
    if (r.id) await supabase.from('goals').update({ active: false }).eq('id', r.id);
    setRows((x) => x!.filter((_, j) => j !== i));
  };

  return (
    <Screen title="Weekly goals" subtitle="Weeks run Saturday to Friday." back={{ href: '/track', label: 'Track' }}>
      {notice ? <Banner tone={notice === 'Saved.' ? 'ok' : 'warn'}>{notice}</Banner> : null}
      {rows === null ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : (
        <>
          {rows.map((r, i) => (
            <fieldset key={r.id ?? `new-${i}`} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
              <legend className="sr-only">{r.name || 'New goal'}</legend>
              <div className="flex gap-2">
                <input
                  value={r.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  placeholder="Name, e.g. Walk"
                  aria-label="Goal name"
                  maxLength={40}
                  className={`${FIELD} flex-1 font-semibold`}
                />
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Remove ${r.name || 'goal'}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-soft"
                >
                  <Trash2 size={17} aria-hidden />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={r.target}
                  onChange={(e) => update(i, { target: e.target.value.replace(/[^\d.]/g, '') })}
                  inputMode="decimal"
                  aria-label="Weekly target"
                  className={`${FIELD} w-20 shrink-0`}
                />
                <input
                  value={r.unit}
                  onChange={(e) => update(i, { unit: e.target.value })}
                  list="units"
                  aria-label="Unit"
                  placeholder="unit"
                  maxLength={20}
                  className={`${FIELD} flex-1`}
                />
                <span className="shrink-0 text-sm text-ink-soft">/ week</span>
              </div>
            </fieldset>
          ))}
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>

          {rows.length < 8 ? (
            <button
              type="button"
              onClick={() => setRows((x) => [...x!, { name: '', unit: 'minutes', target: '60', keywords: [] }])}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-medium text-coral"
            >
              <Plus size={16} aria-hidden /> Add a goal
            </button>
          ) : null}

          <div className="sticky bottom-0 -mx-5 border-t border-line bg-bg px-5 pb-4 pt-3">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="h-12 w-full rounded-xl bg-coral text-base font-semibold text-white hover:bg-coral-press disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save goals'}
            </button>
          </div>
          <p className="text-xs text-ink-soft">
            Log in plain words on the Track tab: “walked 30 min, read 20 pages”. The goal’s name and unit are what Beyond listens for.
          </p>
        </>
      )}
    </Screen>
  );
}
