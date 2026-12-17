import { tapHint, type useTap } from '@/lib/taps';

/** "2 left today" under a button, only near the daily limit (or while the AI reserve holds taps back). */
export function TapNote({ tap, what, className = '' }: { tap: ReturnType<typeof useTap>; what?: string; className?: string }) {
  const hint = tapHint(tap);
  return hint ? <p className={`text-xs text-ink-soft ${className}`}>{what ? `${what}: ${hint}` : hint}</p> : null;
}
