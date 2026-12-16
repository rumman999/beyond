import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';

// "You're offline": saved screens still open, but nothing new loads and nothing can be sent.
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!offline) return null;
  return (
    <p role="status" className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink-soft">
      <WifiOff size={15} aria-hidden /> You’re offline. Nothing new will load until you’re back.
    </p>
  );
}
