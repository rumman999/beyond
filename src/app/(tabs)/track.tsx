import { Card, Screen } from '@/components/Screen';

export default function Track() {
  return (
    <Screen title="Track" subtitle="Your weekly promises and money.">
      <Card><p className="text-sm text-ink-soft">Logbook and spending will show here.</p></Card>
    </Screen>
  );
}
