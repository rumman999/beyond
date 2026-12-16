import { Link } from 'expo-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Screen } from '@/components/Screen';
import { supabase } from '@/lib/supabase';

type Row = { id: string; type: string; status: string; title: string; model: string | null; decided_at: string | null; edited: boolean };

const STATUS_STYLE: Record<string, string> = {
  sent: 'text-ok',
  skipped: 'text-ink-soft',
  failed: 'text-coral',
};

export default function HistoryScreen() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    supabase.from('history').select('*').order('decided_at', { ascending: false }).limit(100)
      .then(({ data }) => setRows((data ?? []) as Row[]));
  }, []);

  return (
    <Screen title="History" subtitle="Everything you approved or skipped.">
      <Link href="/approve" className="-mt-2 flex items-center gap-1 text-sm font-medium text-coral">
        <ChevronLeft size={16} aria-hidden /> Approve
      </Link>
      {rows === null ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-ink-soft">Nothing yet.</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.id} className="flex gap-3 border-b border-line py-3">
              <span className={`w-16 shrink-0 pt-0.5 text-xs font-semibold uppercase ${STATUS_STYLE[r.status] ?? 'text-ink-soft'}`}>
                {r.status}
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-medium text-ink">{r.title}</span>
                <span className="text-xs text-ink-soft">
                  {r.decided_at ? new Date(r.decided_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''}
                  {r.edited ? ' · you edited it' : ''}
                  {r.model ? ` · drafted by ${r.model}` : ''}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
