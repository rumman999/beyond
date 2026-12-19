import { Check, Copy, Share2, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Card } from './Screen';
import { callFunction, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { appUrl } from '@/lib/config';
import { supabase } from '@/lib/supabase';

type Person = { email: string; role: 'owner' | 'member'; added_at: string };
type Invite = { id: string; created_at: string; expires_at: string };

const canShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const until = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** Owner only: who can use Beyond, and one-time invite links (48 h). Each person's data stays their own. */
export function PeopleCard() {
  const { session } = useAuth();
  const [owner, setOwner] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await callFunction<{ people: Person[]; invites: Invite[] }>('people', { op: 'list' });
    if (r.data) {
      setPeople(r.data.people);
      setInvites(r.data.invites);
    }
  }, []);

  useEffect(() => {
    const email = session?.user.email?.toLowerCase();
    if (!email) return;
    supabase.from('allowed_users').select('role').eq('email', email).maybeSingle().then(({ data }) => {
      if (data?.role === 'owner') {
        setOwner(true);
        load();
      }
    });
  }, [session, load]);

  if (!owner) return null;

  const invite = async () => {
    setBusy(true);
    setNote(null);
    const r = await callFunction<{ code: string; expires_at: string }>('people', { op: 'invite' });
    setBusy(false);
    if (r.error || !r.data) return setNote(errorText(r, 'Couldn’t make a link'));
    setLink(appUrl(`/?invite=${encodeURIComponent(r.data.code)}`));
    setCopied(false);
    load();
  };

  const share = async () => {
    if (!link) return;
    const text = 'Here is your invite to Beyond. Open it on your iPhone in Safari, then tap Continue with Google:';
    if (canShare()) {
      try {
        await navigator.share({ title: 'Beyond invite', text, url: link });
        return;
      } catch {
        /* cancelled: fall back to copy */
      }
    }
    await navigator.clipboard.writeText(link).catch(() => undefined);
    setCopied(true);
  };

  const remove = async (email: string) => {
    await callFunction('people', { op: 'remove', email });
    load();
  };
  const cancel = async (id: string) => {
    await callFunction('people', { op: 'cancel_invite', id });
    load();
  };

  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">People</h2>
      <p className="mt-1 text-sm text-ink-soft">Each person uses their own Google account. Nobody sees anyone else’s mail or data.</p>

      <ul className="mt-3 flex flex-col divide-y divide-line">
        {people.map((p) => (
          <li key={p.email} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate text-sm text-ink">{p.email}</span>
            {p.role === 'owner' ? (
              <span className="text-xs text-ink-soft">You · owner</span>
            ) : (
              <button type="button" onClick={() => remove(p.email)} className="h-9 rounded-lg px-2 text-sm text-coral">Remove</button>
            )}
          </li>
        ))}
      </ul>

      {link ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-rose-line bg-rose p-3">
          <p className="text-sm text-ink">Send this link to him only. It works once, for 48 hours.</p>
          <p className="break-all rounded-lg bg-surface p-2 text-xs text-ink-soft">{link}</p>
          <button type="button" onClick={share} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-coral text-sm font-semibold text-white">
            {copied ? <Check size={16} aria-hidden /> : canShare() ? <Share2 size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            {copied ? 'Copied' : canShare() ? 'Share link' : 'Copy link'}
          </button>
        </div>
      ) : (
        <button type="button" onClick={invite} disabled={busy} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-coral disabled:opacity-60">
          <UserPlus size={16} aria-hidden /> {busy ? 'Making a link…' : 'Invite someone'}
        </button>
      )}

      {invites.length ? (
        <ul className="mt-3 flex flex-col gap-1">
          {invites.map((i) => (
            <li key={i.id} className="flex items-center gap-2 text-xs text-ink-soft">
              <span className="flex-1">Open invite · works until {until(i.expires_at)}</span>
              <button type="button" onClick={() => cancel(i.id)} aria-label="Cancel invite" className="flex h-8 w-8 items-center justify-center rounded-lg">
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <p className="mt-2 text-sm text-coral">{note}</p> : null}
    </Card>
  );
}
