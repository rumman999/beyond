import { Card, Screen } from '@/components/Screen';

export default function Approve() {
  return (
    <Screen title="Approve" subtitle="Drafts waiting for your yes.">
      <Card><p className="text-sm text-ink-soft">No drafts yet.</p></Card>
    </Screen>
  );
}
