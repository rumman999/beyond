import type { ReactNode } from 'react';

// Web-only app: screens are plain DOM styled with Tailwind.
export function Screen({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  // Expo's web shell locks <body> scrolling (like a native app), so each screen scrolls itself.
  return (
    <div className="h-full min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <main className="safe-top mx-auto flex w-full max-w-xl flex-col gap-4 px-5 pb-8 pt-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-3xl font-bold tracking-tight text-ink">{title}</h1>
          {subtitle ? <p className="text-sm text-ink-soft">{subtitle}</p> : null}
        </header>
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
