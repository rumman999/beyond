import { useEffect, useState } from 'react';
import { Banner } from '@/components/Banner';
import { Card, Screen } from '@/components/Screen';
import { isAndroid, isInstalled, isIOS } from '@/lib/install';

function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm leading-6 text-ink">
        {steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
    </Card>
  );
}

const IPHONE = [
  'Open Beyond in Safari (other iPhone browsers can\'t install it).',
  'Tap the Share button: the square with an arrow, at the bottom of the screen.',
  'Scroll down and tap "Add to Home Screen", then "Add".',
  'Open Beyond from the new icon on your Home Screen.',
  'In Beyond, go to More → Settings → Notifications and tap Turn on.',
];
const ANDROID = [
  'Open Beyond in Chrome.',
  'Tap the ⋮ menu at the top right.',
  'Tap "Install app" (or "Add to Home screen"), then "Install".',
  'Open Beyond from its icon.',
  'Go to More → Settings → Notifications and tap Turn on.',
];

export default function Install() {
  const [device, setDevice] = useState<'ios' | 'android' | 'other'>('other');
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setDevice(isIOS() ? 'ios' : isAndroid() ? 'android' : 'other');
    setInstalled(isInstalled());
  }, []);

  return (
    <Screen title="Install Beyond" subtitle="No app store needed. It takes 20 seconds." back={{ href: '/more', label: 'More' }}>
      {installed ? <Banner tone="ok">You’re using the installed app. All set.</Banner> : null}
      {device !== 'android' ? <Steps title="iPhone or iPad" steps={IPHONE} /> : null}
      {device !== 'ios' ? <Steps title="Android" steps={ANDROID} /> : null}
      <p className="text-xs text-ink-soft">
        On iPhone, notifications only work in the installed app (iOS 16.4 or newer). If iOS clears its storage after a few weeks
        without use, just sign in again.
      </p>
    </Screen>
  );
}
