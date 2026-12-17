import { useEffect, useState } from 'react';

/** A progress bar that grows smoothly: from empty when the screen opens, and from the old value after a log. */
export function ProgressBar({ pct, done, label }: { pct: number; done: boolean; label: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    // Wait one frame so the browser paints the old width first; the CSS transition then animates to the new one.
    const id = requestAnimationFrame(() => setShown(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={`h-full rounded-full transition-[width,background-color] duration-700 ease-out motion-reduce:transition-none ${done ? 'bg-ok' : 'bg-coral'}`}
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}
