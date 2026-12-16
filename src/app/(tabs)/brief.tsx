import { Card, Screen } from '@/components/Screen';

export default function Brief() {
  return (
    <Screen title="Brief" subtitle="Meetings, replies and news from your field.">
      <Card><p className="text-sm text-ink-soft">Your first brief arrives at 07:00.</p></Card>
    </Screen>
  );
}
