import { NavLink } from '@/components/NavLink';
import { ChevronRight, Megaphone, Settings as SettingsIcon, Smartphone } from 'lucide-react';
import { Screen } from '@/components/Screen';

export default function More() {
  return (
    <Screen title="More" subtitle="Socials and settings.">
      <NavLink
        href="/socials"
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-ink"
      >
        <Megaphone size={20} aria-hidden />
        <span className="flex flex-1 flex-col">
          <span className="text-base font-medium">Socials</span>
          <span className="text-sm text-ink-soft">Post ideas and comment replies</span>
        </span>
        <ChevronRight size={18} aria-hidden />
      </NavLink>
      <NavLink
        href="/settings"
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-ink"
      >
        <SettingsIcon size={20} aria-hidden />
        <span className="flex-1 text-base font-medium">Settings</span>
        <ChevronRight size={18} aria-hidden />
      </NavLink>
      <NavLink
        href="/install"
        className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-ink"
      >
        <Smartphone size={20} aria-hidden />
        <span className="flex-1 text-base font-medium">Install on your phone</span>
        <ChevronRight size={18} aria-hidden />
      </NavLink>
    </Screen>
  );
}
