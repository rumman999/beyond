import { router, useLocalSearchParams } from 'expo-router';
import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Screen } from '@/components/Screen';
import { callFunction, errorText, daysSince, emailTime, restingMessage, type PendingAction } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { TapNote } from '@/components/TapNote';
import { useTap } from '@/lib/taps';
import { EmailPeek } from '@/components/EmailPeek';

// Static export: the draft id comes in as ?id=… rather than a dynamic route segment.
export default function Draft() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [action, setAction] = useState<PendingAction | null>(null);
  const [missing, setMissing] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [change, setChange] = useState('');
  const [busy, setBusy] = useState<'send' | 'skip' | 'redraft' | null>(null);
  const redraftTap = useTap('draft');
  const [notice, setNotice] = useState<string | null>(null);
  const [why, setWhy] = useState<{ reason: string | null; received_at: string } | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(null); // follow-ups: when his unanswered email went out

  const load = async () => {
    const { data } = await supabase.from('actions').select('id, type, title, payload, model, origin, created_at, status')
      .eq('id', id).maybeSingle();
    if (!data || data.status !== 'pending') return setMissing(true);
    const a = data as PendingAction;
    setAction(a);
    setSubject(a.payload.subject);
    setBody(a.payload.body);
    if (a.type === 'email_nudge') {
      const { data: f } = await supabase.from('followups').select('sent_at').eq('action_id', a.id).maybeSingle();
      setSentAt(f?.sent_at ?? null);
    } else {
      const { data: t } = await supabase.from('email_triage').select('reason, received_at').eq('action_id', a.id).maybeSingle();
      setWhy(t);
    }
  };

  useEffect(() => {
    if (id) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the id changes
  }, [id]);

  const decide = async (decision: 'approve' | 'skip') => {
    if (!action) return;
    setBusy(decision === 'approve' ? 'send' : 'skip');
    const r = await callFunction('actions-decide', { action_id: action.id, decision, edits: { subject, body } });
    setBusy(null);
    if (r.error) return setNotice(`Not done: ${r.error}`);
    router.replace('/approve');
  };

  const redraft = async () => {
    if (!action || !change.trim()) return;
    setBusy('redraft');
    setNotice(null);
    const r = await callFunction('draft-reply', { action_id: action.id, instruction: change });
    setBusy(null);
    if (r.aiRestingUntil) return setNotice(restingMessage(r.aiRestingUntil));
    if (r.error) return setNotice(errorText(r, 'Couldn’t redraft'));
    setChange('');
    await load();
  };

  const edited = action ? subject !== action.payload.subject || body !== action.payload.body : false;

  return (
    <Screen title={action?.title ?? 'Draft'} back={{ href: '/approve', label: 'Approve' }}>

      {missing ? (
        <Banner>This draft was already sent, skipped or replaced.</Banner>
      ) : !action ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : (
        <>
          {notice ? <Banner tone="warn">{notice}</Banner> : null}

          <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <p className="text-sm">
              <span className="inline-block w-20 text-ink-soft">To</span>
              <span className="text-ink">{action.payload.toName}</span>
            </p>
            {why ? (
              <p className="text-sm">
                <span className="inline-block w-20 text-ink-soft">Received</span>
                <span className="text-ink">{emailTime(why.received_at)}</span>
              </p>
            ) : null}
            {sentAt ? (
              <p className="text-sm">
                <span className="inline-block w-20 text-ink-soft">You wrote</span>
                <span className="text-ink">{emailTime(sentAt)}</span>
              </p>
            ) : null}
            <label className="flex items-center text-sm">
              <span className="w-20 shrink-0 text-ink-soft">Subject</span>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 text-ink outline-none focus:border-coral"
              />
            </label>
          </div>

          {action.payload.threadId ? (
            <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
                {action.type === 'email_nudge' ? 'Your email' : 'Their email'}
              </h2>
              <EmailPeek threadId={action.payload.threadId} open clamp />
            </section>
          ) : null}

          <label className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Your reply · tap to edit</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={12}
              className="w-full rounded-2xl border border-line bg-surface p-4 text-base leading-7 text-ink outline-none focus:border-coral"
            />
          </label>
          {action.model ? (
            <p className="flex items-center gap-1 text-xs text-ink-soft">
              <Sparkles size={12} aria-hidden /> Drafted by {action.model}
              {edited ? ' · edited by you' : ''}
            </p>
          ) : null}

          {why?.reason ? <p className="text-sm text-ink-soft">Why it needs a reply: {why.reason}</p> : null}
          {sentAt ? <p className="text-sm text-ink-soft">No answer for {daysSince(sentAt)}. This nudge goes in the same thread.</p> : null}

          <div className="flex flex-col gap-2">
            <label htmlFor="change" className="text-sm text-ink-soft">
              Ask for a change
            </label>
            <div className="flex gap-2">
              <input
                id="change"
                value={change}
                onChange={(e) => setChange(e.target.value)}
                placeholder="e.g. shorter, more formal, suggest Tuesday"
                className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-coral"
              />
              <button
                type="button"
                onClick={redraft}
                disabled={!change.trim() || busy !== null || redraftTap.blocked}
                className="h-11 rounded-xl border border-line px-4 text-sm font-medium text-coral disabled:opacity-50"
              >
                {busy === 'redraft' ? 'Rewriting…' : 'Rewrite'}
              </button>
            </div>
            <TapNote tap={redraftTap} />
          </div>

          <div className="sticky bottom-0 -mx-5 flex flex-col gap-2 border-t border-line bg-bg px-5 pb-4 pt-3">
            <button
              type="button"
              onClick={() => decide('approve')}
              disabled={busy !== null || !body.trim()}
              className="h-12 rounded-xl bg-coral text-base font-semibold text-white hover:bg-coral-press disabled:opacity-60"
            >
              {busy === 'send' ? 'Sending…' : 'Approve & send'}
            </button>
            <button
              type="button"
              onClick={() => decide('skip')}
              disabled={busy !== null}
              className="h-11 text-sm font-medium text-ink-soft"
            >
              Skip
            </button>
          </div>
        </>
      )}
    </Screen>
  );
}
