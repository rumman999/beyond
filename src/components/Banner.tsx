import type { ReactNode } from 'react';

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'ok'; children: ReactNode }) {
  const cls =
    tone === 'warn'
      ? 'border-rose-line bg-rose text-ink'
      : tone === 'ok'
        ? 'border-line bg-surface text-ok'
        : 'border-line bg-surface text-ink-soft';
  return (
    <p role="status" className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>
      {children}
    </p>
  );
}
