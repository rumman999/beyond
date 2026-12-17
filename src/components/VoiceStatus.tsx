import { LoaderCircle } from 'lucide-react';

/** Shown from the moment he stops talking until the words appear, so he knows it was heard. */
export function VoiceStatus({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm font-medium text-coral">
      <LoaderCircle size={15} className="animate-spin" aria-hidden />
      Got it. Turning your voice into text…
    </p>
  );
}
