import { CalendarClock, CalendarPlus } from 'lucide-react';
import { formatWhen, type PendingAction } from '@/lib/api';

/** Approval card for a calendar proposal (event_create / event_move). */
export function EventCard({
  action,
  busy,
  onDecide,
}: {
  action: PendingAction;
  busy: boolean;
  onDecide: (decision: 'approve' | 'skip') => void;
}) {
  const p = action.payload;
  const isMove = action.type === 'event_move';
  const when = p.start && p.end ? formatWhen(p.start, p.end, !!p.allDay) : '';
  const was = isMove && p.from ? formatWhen(p.from.start, p.from.end, !!p.allDay) : '';
  const guests = isMove ? p.guests ?? 0 : p.attendees?.length ?? 0;
  const Icon = isMove ? CalendarClock : CalendarPlus;

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky text-sky-ink">
          <Icon size={18} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-ink">{isMove ? 'Move event' : 'New event'}</p>
          <h3 className="truncate text-base font-semibold text-ink">{p.summary}</h3>
          <p className="text-sm text-ink">{when}</p>
          {was ? <p className="text-xs text-ink-soft line-through">{was}</p> : null}
          {p.location ? <p className="truncate text-xs text-ink-soft">{p.location}</p> : null}
          {guests > 0 ? (
            <p className="text-xs text-ink-soft">
              {isMove ? `${guests} guest${guests === 1 ? '' : 's'} will be told` : `Invites: ${p.attendees!.join(', ')}`}
            </p>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-[auto_1fr] items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide('skip')}
          className="h-11 rounded-xl px-3 text-sm font-medium text-ink-soft disabled:opacity-60"
        >
          Skip
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide('approve')}
          className="h-11 rounded-xl bg-coral text-sm font-semibold text-white hover:bg-coral-press disabled:opacity-60"
        >
          {busy ? 'Saving…' : isMove ? 'Move it' : 'Add to calendar'}
        </button>
      </div>
    </article>
  );
}
