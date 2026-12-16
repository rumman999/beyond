import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card } from './Screen';
import { getTheme, setTheme, type Theme } from '@/lib/theme';

const OPTIONS: { id: Theme; label: string; Icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'dark', label: 'Dark', Icon: Moon },
];

export function AppearanceCard() {
  const [theme, setLocal] = useState<Theme>('light');
  useEffect(() => setLocal(getTheme()), []);

  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">Appearance</h2>
      <div role="radiogroup" aria-label="Appearance" className="mt-3 grid grid-cols-2 gap-2">
        {OPTIONS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={theme === id}
            onClick={() => {
              setTheme(id);
              setLocal(id);
            }}
            className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium ${
              theme === id ? 'bg-ink text-bg' : 'border border-line bg-surface text-ink'
            }`}
          >
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-ink-soft">Saved on this phone.</p>
    </Card>
  );
}
