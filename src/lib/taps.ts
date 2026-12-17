// Today's tap allowance per button, shared by every screen. Refreshed after each limited call.
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabase';

export type TapFeature =
  | 'ideas' | 'comment_reply' | 'draft' | 'command' | 'voice' | 'log_ai'
  | 'brief_remake' | 'weekly_remake' | 'inbox_check' | 'money_check' | 'push_test';

type Status = { reserve_reached: boolean; features: Record<string, { limit: number; used: number; strong: boolean }> };

let status: Status | null = null;
let loading = false;
const listeners = new Set<() => void>();

const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function refreshTaps() {
  if (loading) return;
  loading = true;
  const { data } = await supabase.rpc('tap_status', { p_day: ymd() });
  loading = false;
  if (data) {
    status = data as Status;
    listeners.forEach((l) => l());
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** left: taps left today (null while loading); blocked: no taps now (used up, or the AI reserve). */
export function useTap(feature: TapFeature) {
  const s = useSyncExternalStore(subscribe, () => status, () => null);
  useEffect(() => {
    if (!status) refreshTaps();
  }, []);
  const f = s?.features?.[feature];
  const left = f ? Math.max(0, f.limit - f.used) : null;
  const reserve = !!(f?.strong && s?.reserve_reached);
  return { left, limit: f?.limit ?? null, reserve, blocked: left === 0 || reserve };
}

/** Small note under a button: only shows near the limit, so most days he sees nothing. */
export function tapHint(t: ReturnType<typeof useTap>): string | null {
  if (t.left === null) return null;
  if (t.left === 0) return 'None left today. More tomorrow.';
  if (t.reserve) return 'Paused: the last AI is kept for your brief and meeting prep.';
  if (t.left <= 3) return `${t.left} left today`;
  return null;
}
