import { Card, Screen } from '@/components/Screen';

export default function Home() {
  return (
    <Screen title="Good morning" subtitle="Here's your day.">
      <Card tone="rose">
        <p className="text-xs font-semibold uppercase tracking-wide text-coral">Morning brief · 07:00</p>
        <p className="mt-2 text-sm text-ink">Your brief will appear here once Gmail and Calendar are connected.</p>
      </Card>
      <p className="text-center text-xs text-ink-soft">Nothing is sent without your tap.</p>
    </Screen>
  );
}
