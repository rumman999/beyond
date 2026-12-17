import { ArrowUp, Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { callFunction, restingMessage, warmFunctions, type PendingAction } from '@/lib/api';
import { useTap } from '@/lib/taps';
import { useRecorder } from '@/lib/useRecorder';
import { TapNote } from './TapNote';
import { VoiceStatus } from './VoiceStatus';
import { Banner } from './Banner';
import { EventCard } from './EventCard';

type CommandResult = { question?: string; actionId?: string; kind?: 'create' | 'move'; title?: string; payload?: PendingAction['payload'] };

/** Type or say a calendar command. The result is a card to approve; nothing changes until you tap. */
export function CommandBar({ onChanged }: { onChanged?: () => void }) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'idle' | 'transcribing' | 'thinking' | 'saving'>('idle');
  const [card, setCard] = useState<PendingAction | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'warn' | 'ok'; text: string; link?: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const commandTap = useTap('command');
  const voiceTap = useTap('voice');

  // Wake the functions this bar uses while the user is still typing or speaking.
  useEffect(() => {
    warmFunctions('command', 'actions-decide', 'transcribe');
  }, []);

  const recorder = useRecorder(async (clip) => {
    setPhase('transcribing');
    const r = await callFunction<{ text: string }>('transcribe', clip);
    setPhase('idle');
    if (r.aiRestingUntil) return setMessage({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setMessage({ tone: 'warn', text: r.error });
    // Show what was heard so it can be fixed before running it.
    setText(r.data!.text);
    input.current?.focus();
  });

  const run = async () => {
    const command = text.trim();
    if (!command || phase !== 'idle') return;
    setMessage(null);
    setCard(null);
    setPhase('thinking');
    const r = await callFunction<CommandResult>('command', { text: command });
    setPhase('idle');
    if (r.aiRestingUntil) return setMessage({ tone: 'warn', text: restingMessage(r.aiRestingUntil) });
    if (r.error) return setMessage({ tone: 'warn', text: r.error });
    if (r.data?.question) return setMessage({ tone: 'info', text: r.data.question });
    if (r.data?.actionId) {
      setText('');
      setCard({
        id: r.data.actionId,
        type: r.data.kind === 'move' ? 'event_move' : 'event_create',
        title: r.data.title ?? '',
        payload: r.data.payload!,
        model: null,
        origin: 'command',
        created_at: new Date().toISOString(),
      });
      onChanged?.();
    }
  };

  const decide = async (decision: 'approve' | 'skip') => {
    if (!card) return;
    setPhase('saving');
    const r = await callFunction<{ status: string; event_link?: string | null }>('actions-decide', { action_id: card.id, decision });
    setPhase('idle');
    if (r.error) return setMessage({ tone: 'warn', text: `Not done: ${r.error}` });
    setCard(null);
    setMessage(
      decision === 'skip'
        ? { tone: 'info', text: 'Skipped. Nothing changed.' }
        : { tone: 'ok', text: card.type === 'event_move' ? 'Moved in your calendar.' : 'Added to your calendar.', link: r.data?.event_link ?? undefined },
    );
    onChanged?.();
  };

  const busy = phase !== 'idle';
  const status =
    phase === 'transcribing' ? 'Turning your voice into text…' : phase === 'thinking' ? 'Working it out…' : null;

  return (
    <section className="flex flex-col gap-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 focus-within:border-coral"
      >
        {recorder.recording ? (
          <p className="flex h-11 flex-1 items-center gap-2 px-2 text-base text-ink" aria-live="polite">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-coral" aria-hidden />
            Listening… 0:{String(recorder.seconds).padStart(2, '0')}
          </p>
        ) : (
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
            placeholder={status ?? 'Add or move a meeting…'}
            aria-label="Calendar command"
            enterKeyHint="send"
            className="h-11 min-w-0 flex-1 bg-transparent px-2 text-base text-ink outline-none placeholder:text-ink-soft disabled:opacity-70"
          />
        )}
        {recorder.supported ? (
          <button
            type="button"
            onClick={recorder.recording ? recorder.stop : recorder.start}
            disabled={(busy || voiceTap.blocked) && !recorder.recording}
            aria-label={recorder.recording ? 'Stop recording' : 'Speak a command'}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-50 ${
              recorder.recording ? 'bg-coral text-white' : 'bg-rose text-coral'
            }`}
          >
            {recorder.recording ? <Square size={16} aria-hidden /> : <Mic size={18} aria-hidden />}
          </button>
        ) : null}
        {!recorder.recording ? (
          <button
            type="submit"
            disabled={busy || !text.trim() || commandTap.blocked}
            aria-label="Run command"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-coral text-white disabled:opacity-40"
          >
            <ArrowUp size={18} aria-hidden />
          </button>
        ) : null}
      </form>
      <VoiceStatus show={phase === 'transcribing'} />
      <TapNote tap={commandTap} what="Commands" />
      <TapNote tap={voiceTap} what="Voice" />

      {recorder.error ? <Banner tone="warn">{recorder.error}</Banner> : null}
      {message ? (
        <Banner tone={message.tone}>
          {message.text}
          {message.link ? (
            <>
              {' '}
              <a href={message.link} target="_blank" rel="noreferrer" className="font-medium underline">
                Open
              </a>
            </>
          ) : null}
        </Banner>
      ) : null}
      {card ? <EventCard action={card} busy={phase === 'saving'} onDecide={decide} /> : null}
      {!card && !message && !busy && !recorder.recording ? (
        <p className="px-1 text-xs text-ink-soft">Try “Lunch with Sami tomorrow at 1” or “Move Thursday’s sync to 4pm”.</p>
      ) : null}
    </section>
  );
}
