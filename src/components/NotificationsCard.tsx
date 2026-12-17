import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card } from './Screen';
import { disablePush, enablePush, pushState, testPush, type PushState } from '@/lib/push';
import { useTap } from '@/lib/taps';
import { TapNote } from './TapNote';

const HELP: Partial<Record<PushState, string>> = {
  'needs-install': 'On iPhone, notifications work only in the installed app: in Safari tap Share → Add to Home Screen, then open Beyond from the Home Screen and turn them on here.',
  denied: 'Notifications are blocked for Beyond. Allow them in the phone settings (iPhone: Settings → Notifications → Beyond; Android: long-press the app icon → App info → Notifications).',
  unsupported: 'This browser can\'t show notifications. Open the installed Beyond app.',
};

export function NotificationsCard() {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const testTap = useTap('push_test');

  useEffect(() => {
    pushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setNote(null);
    try {
      if (state === 'on') await disablePush();
      else {
        const err = await enablePush();
        if (err) setNote(err === 'denied' ? HELP.denied! : `Couldn't turn on: ${err}`);
        else setNote('Done. A test notification is on its way.');
      }
    } catch (e) {
      setNote(`Couldn't change it: ${(e as Error).message}`);
    }
    setState(await pushState().catch(() => 'unsupported' as const));
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    const err = await testPush();
    setNote(err ?? 'Sent. It should arrive in a few seconds.');
    setBusy(false);
  };

  const canToggle = state === 'on' || state === 'off';
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Bell size={16} aria-hidden /> Notifications
      </h2>
      <p className="mt-1 text-sm text-ink-soft">The 7:00 AM brief, the Sunday report, a heads-up before meetings with outside people, and subscription renewals 3 days ahead.</p>
      {state === 'loading' ? <p className="mt-3 text-sm text-ink-soft">Checking…</p> : null}
      {HELP[state] ? <p className="mt-3 text-sm text-ink">{HELP[state]}</p> : null}
      {canToggle ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={toggle}
            disabled={busy}
            className={`h-11 flex-1 rounded-xl text-sm font-semibold disabled:opacity-60 ${
              state === 'on' ? 'border border-line text-ink' : 'bg-coral text-white hover:bg-coral-press'
            }`}
          >
            {busy ? 'Working…' : state === 'on' ? 'Turn off on this phone' : 'Turn on'}
          </button>
          {state === 'on' ? (
            <button type="button" onClick={test} disabled={busy || testTap.blocked} className="h-11 rounded-xl border border-line px-4 text-sm font-medium text-coral disabled:opacity-60">
              Test
            </button>
          ) : null}
        </div>
      ) : null}
      {state === 'on' ? (
        <TapNote tap={testTap} what="Test notifications" className="mt-2" />
      ) : null}
      {note ? <p className="mt-2 text-xs text-ink-soft">{note}</p> : null}
    </Card>
  );
}
