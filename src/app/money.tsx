import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Card, Screen } from '@/components/Screen';
import {
  callFunction, errorText, inDays, money, restingMessage, shortDate, todayLocal, totals, warmFunctions,
  type Receipt, type Subscription,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';

const H2 = 'text-xs font-semibold uppercase tracking-wide text-ink-soft';
const FIELD = 'h-11 min-w-0 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-coral';

type RunResult = { looked_at: number; filed: number; more_waiting: boolean; subscriptions: number };

function monthKey(offset: number): { key: string; label: string } {
  const d = new Date();
  const m = new Date(d.getFullYear(), d.getMonth() - offset, 1);
  return {
    key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`,
    label: m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
  };
}

export default function MoneyScreen() {
  const { session } = useAuth();
  const [month, setMonth] = useState(0); // 0 = this month
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checkTap = useTap('money_check');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ vendor: '', amount: '', currency: 'BDT', next_due: '', cadence: 'monthly' as 'monthly' | 'yearly' });
  const m = monthKey(month);

  const load = useCallback(async () => {
    const start = `${m.key}-01`;
    const [y, mo] = m.key.split('-').map(Number);
    const end = `${new Date(y, mo, 1).getFullYear()}-${String(new Date(y, mo, 1).getMonth() + 1).padStart(2, '0')}-01`;
    const [{ data: r }, { data: s }, { data: st }] = await Promise.all([
      supabase.from('receipts').select('message_id, status, vendor, amount, currency, paid_on, subject, drive_link, renews_on')
        .in('status', ['filed', 'recorded']).gte('paid_on', start).lt('paid_on', end).order('paid_on', { ascending: false }),
      supabase.from('subscriptions').select('*').eq('status', 'active').order('next_due'),
      supabase.from('settings').select('receipts_checked_at').maybeSingle(),
    ]);
    setReceipts((r ?? []) as Receipt[]);
    setSubs((s ?? []) as Subscription[]);
    setCheckedAt(st?.receipts_checked_at ?? null);
  }, [m.key]);

  useEffect(() => {
    load();
    warmFunctions('money');
  }, [load]);

  const check = async () => {
    setBusy(true);
    setNotice(null);
    const r = await callFunction<RunResult>('money');
    setBusy(false);
    if (r.aiRestingUntil) setNotice({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    else if (r.error) setNotice({ tone: 'warn', text: errorText(r, 'Couldn’t check') });
    else if (r.data) {
      const more = r.data.more_waiting ? ' More are waiting: tap again, or they file on their own within a few hours.' : '';
      setNotice({ tone: 'ok', text: `Looked at ${r.data.looked_at} emails, filed ${r.data.filed} receipts.${more}` });
    }
    await load();
  };

  const hide = async (r: Receipt) => {
    await supabase.from('receipts').update({ status: 'ignored' }).eq('message_id', r.message_id);
    await load();
  };

  const dismiss = async (s: Subscription) => {
    await supabase.from('subscriptions').update({ status: 'dismissed' }).eq('id', s.id);
    await load();
  };

  const addSub = async () => {
    const amount = Number(form.amount);
    if (!form.vendor.trim() || !form.next_due) return setNotice({ tone: 'warn', text: 'Add a name and the next renewal date.' });
    const key = `manual:${form.vendor.trim().toLowerCase()}`;
    const { error } = await supabase.from('subscriptions').upsert({
      user_id: session!.user.id, vendor_key: key, vendor: form.vendor.trim().slice(0, 60),
      amount: amount > 0 ? amount : null, currency: form.currency, cadence: form.cadence,
      next_due: form.next_due, source: 'manual', status: 'active', updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,vendor_key' });
    if (error) return setNotice({ tone: 'warn', text: `Couldn't add: ${error.message}` });
    setAdding(false);
    setForm({ vendor: '', amount: '', currency: 'BDT', next_due: '', cadence: 'monthly' });
    await load();
  };

  const sums = totals(receipts ?? []);
  const byVendor = new Map<string, number>();
  for (const r of receipts ?? []) if (r.amount !== null && r.currency === sums[0]?.currency) byVendor.set(r.vendor ?? '?', (byVendor.get(r.vendor ?? '?') ?? 0) + Number(r.amount));
  const top = [...byVendor].sort((a, b) => b[1] - a[1]).slice(0, 3);

  return (
    <Screen title="Money" subtitle="Receipts are filed to Drive → Beyond/Receipts." back={{ href: '/track', label: 'Track' }}>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <section className="flex flex-col gap-3 rounded-2xl border border-rose-line bg-rose p-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setMonth(month + 1)} className="h-9 rounded-lg px-2 text-sm text-coral" aria-label="Previous month">‹</button>
          <h2 className="flex-1 text-center text-sm font-semibold text-ink">{m.label}</h2>
          <button type="button" onClick={() => setMonth(Math.max(0, month - 1))} disabled={month === 0} className="h-9 rounded-lg px-2 text-sm text-coral disabled:opacity-30" aria-label="Next month">›</button>
        </div>
        {sums.length ? (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {sums.map((t) => <p key={t.currency} className="text-3xl font-bold text-ink">{money(t.total, t.currency)}</p>)}
          </div>
        ) : (
          <p className="text-sm text-ink-soft">{receipts === null ? 'Loading…' : 'No receipts this month yet.'}</p>
        )}
        {top.length ? <p className="text-sm text-ink-soft">Most: {top.map(([v, a]) => `${v} ${money(a, sums[0].currency)}`).join(' · ')}</p> : null}
      </section>

      <button
        type="button"
        onClick={check}
        disabled={busy || checkTap.blocked}
        className="flex h-10 w-fit items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink disabled:opacity-60"
      >
        <RefreshCw size={15} aria-hidden className={busy ? 'animate-spin' : ''} />
        {busy ? 'Checking Gmail… (up to a minute)' : 'Check receipts now'}
      </button>
      <TapNote tap={checkTap} className="-mt-2" />
      {checkedAt && !busy ? <p className="-mt-2 text-xs text-ink-soft">Checked {inDays(checkedAt.slice(0, 10)) === 'today' ? 'today' : shortDate(checkedAt.slice(0, 10))}. Checks every day at 9:00 AM.</p> : null}

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Renewals · {subs.length}</h2>
        {subs.length === 0 ? (
          <p className="text-sm text-ink-soft">None found yet. Beyond spots a renewal after two similar payments about a month or a year apart, or when an email says when it renews.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {subs.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3 pl-4 pr-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold text-ink">{s.vendor}</span>
                  <span className="text-xs text-ink-soft">
                    {money(s.amount, s.currency)}{s.cadence !== 'other' ? ` · ${s.cadence}` : ''}
                    {s.next_due ? ` · renews ${shortDate(s.next_due)} (${inDays(s.next_due)})` : ''}
                  </span>
                </span>
                <button type="button" onClick={() => dismiss(s)} className="h-10 shrink-0 rounded-lg px-2 text-xs font-medium text-ink-soft">
                  Not a subscription
                </button>
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <Card>
            <div className="flex flex-col gap-2">
              <input value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="Name, e.g. Canva" aria-label="Name" className={FIELD} />
              <div className="flex gap-2">
                <input value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="Amount" aria-label="Amount" className={`${FIELD} flex-1`} />
                <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} aria-label="Currency" className={`${FIELD} w-24`}>
                  {['BDT', 'USD', 'EUR', 'GBP', 'INR'].map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div className="flex gap-2">
                <input type="date" value={form.next_due} min={todayLocal()} onChange={(e) => setForm({ ...form, next_due: e.target.value })} aria-label="Next renewal date" className={`${FIELD} flex-1`} />
                <select value={form.cadence} onChange={(e) => setForm({ ...form, cadence: e.target.value as 'monthly' | 'yearly' })} aria-label="How often" className={`${FIELD} w-28`}>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setAdding(false)} className="h-11 flex-1 rounded-xl border border-line text-sm font-medium text-ink">Cancel</button>
                <button type="button" onClick={addSub} className="h-11 flex-1 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press">Add</button>
              </div>
            </div>
          </Card>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex h-10 w-fit items-center gap-1.5 px-1 text-sm font-medium text-coral">
            <Plus size={15} aria-hidden /> Add a renewal
          </button>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className={H2}>Receipts · {receipts?.length ?? 0}</h2>
        {receipts?.length ? (
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
            {receipts.map((r) => (
              <li key={r.message_id} className="flex items-center gap-3 py-3 pl-4 pr-2">
                <span className="w-12 shrink-0 text-xs text-ink-soft">{r.paid_on ? shortDate(r.paid_on) : ''}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-medium text-ink">{r.vendor}</span>
                    <span className="ml-auto shrink-0 text-sm font-semibold text-ink">{money(r.amount, r.currency)}</span>
                  </span>
                  <span className="truncate text-xs text-ink-soft">{r.subject}</span>
                </span>
                {r.drive_link?.startsWith('https://') ? (
                  <a href={r.drive_link} target="_blank" rel="noreferrer" aria-label="Open in Drive" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-coral">
                    <ExternalLink size={16} aria-hidden />
                  </a>
                ) : null}
                <button type="button" onClick={() => hide(r)} className="h-10 shrink-0 rounded-lg px-1 text-xs text-ink-soft" aria-label={`Not a receipt: ${r.vendor}`}>
                  Hide
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-xs text-ink-soft">Totals are per currency, without conversion. Hide anything that isn’t a real payment.</p>
      </section>
    </Screen>
  );
}
