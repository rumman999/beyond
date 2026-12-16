import { ChevronRight, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink } from './NavLink';
import { isAndroid, isInstalled, isIOS } from '@/lib/install';

const KEY = 'beyond-install-dismissed';

// A one-time nudge on phones that opened Beyond in the browser instead of the installed app.
export function InstallCard() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(KEY) === '1'; } catch { /* ignore */ }
    setShow((isIOS() || isAndroid()) && !isInstalled() && !dismissed);
  }, []);
  if (!show) return null;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4">
      <NavLink href="/install" className="flex min-w-0 flex-1 items-center gap-3 text-ink">
        <Smartphone size={20} aria-hidden className="shrink-0 text-coral" />
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">Add Beyond to your Home Screen</span>
          <span className="text-xs text-ink-soft">Opens full screen, and notifications work.</span>
        </span>
        <ChevronRight size={16} aria-hidden className="ml-auto shrink-0 text-ink-soft" />
      </NavLink>
      <button
        type="button"
        aria-label="Hide this"
        onClick={() => { try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ } setShow(false); }}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
