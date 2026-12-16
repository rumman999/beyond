import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from './NavLink';
import { OfflineBanner } from './OfflineBanner';

type Props = {
  title: string;
  subtitle?: string;
  /** Back button above the title, e.g. { href: '/approve', label: 'Approve' }. */
  back?: { href: string; label: string };
  /** Small action on the right of the title row, e.g. a History link. */
  action?: ReactNode;
  children?: ReactNode;
};

// Web-only app: screens are plain DOM styled with Tailwind.
// Expo's web shell locks <body> scrolling (like a native app), so each screen scrolls itself.
export function Screen({ title, subtitle, back, action, children }: Props) {
  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto overscroll-contain bg-bg">
      <main className="safe-top mx-auto flex w-full max-w-xl flex-col gap-4 px-5 pb-8 pt-4">
        {back ? (
          <NavLink
            href={back.href}
            className="-ml-2 flex h-10 w-fit items-center gap-0.5 rounded-lg pr-3 text-base font-medium text-coral"
          >
            <ChevronLeft size={22} aria-hidden />
            <span>{back.label}</span>
          </NavLink>
        ) : null}
        <header className={`flex items-end justify-between gap-3 ${back ? '' : 'pt-2'}`}>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight text-ink">{title}</h1>
            {subtitle ? <p className="text-sm text-ink-soft">{subtitle}</p> : null}
          </div>
          {action}
        </header>
        <OfflineBanner />
        {children}
      </main>
    </div>
  );
}

export function Card({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'rose' }) {
  const base = 'rounded-2xl border p-4';
  const t = tone === 'rose' ? 'border-rose-line bg-rose' : 'border-line bg-surface';
  return <section className={`${base} ${t}`}>{children}</section>;
}
