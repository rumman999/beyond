import { NavLink } from '@/components/NavLink';
import { ChevronRight, Settings as SettingsIcon } from 'lucide-react';
import { Screen } from '@/components/Screen';

export default function More() {
  return (
    <Screen title="More" subtitle="Socials and settings.">
      <NavLink
        href="/settings"
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-ink"
      >
        <SettingsIcon size={20} aria-hidden />
        <span className="flex-1 text-base font-medium">Settings</span>
        <ChevronRight size={18} aria-hidden />
      </NavLink>
    </Screen>
  );
}
