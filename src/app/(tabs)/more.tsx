import { Card, Screen } from '@/components/Screen';

export default function More() {
  return (
    <Screen title="More" subtitle="Socials and settings.">
      <Card><p className="text-sm text-ink-soft">Settings: connect Gmail, Calendar and Drive.</p></Card>
    </Screen>
  );
}
