import { describe, expect, it } from 'vitest';
import { buildProposal, commandPrompt, dateTable, type CalEvent } from './command.ts';
import { addMinutes, localNow, toLocal } from './time.ts';

const TZ = 'Asia/Dhaka';
// Wed 2026-12-16 10:00 in Dhaka = 04:00 UTC
const NOW = new Date('2026-12-16T04:00:00Z');

const sync: CalEvent = {
  id: 'ev1',
  summary: 'Team sync',
  start: { dateTime: '2026-12-17T09:00:00Z' }, // 15:00 Dhaka
  end: { dateTime: '2026-12-17T09:30:00Z' },
  attendees: [{ email: 'me@x.com', self: true }, { email: 'a@x.com' }],
  organizer: { self: true },
};
const notMine: CalEvent = { ...sync, id: 'ev2', summary: 'Board call', organizer: { self: false } };
const holiday: CalEvent = { id: 'ev3', summary: 'Trip', start: { date: '2026-12-20' }, end: { date: '2026-12-22' } };

describe('time helpers', () => {
  it('converts to the local wall clock', () => {
    expect(toLocal({ dateTime: '2026-12-17T09:00:00Z' }, TZ)).toBe('2026-12-17T15:00');
    expect(toLocal({ date: '2026-12-20' }, TZ)).toBe('2026-12-20');
    expect(localNow(TZ, NOW)).toEqual({ stamp: '2026-12-16T10:00', weekday: 'Wednesday' });
  });
  it('adds minutes across midnight', () => {
    expect(addMinutes('2026-12-31T23:30', 60)).toBe('2027-01-01T00:30');
  });
});

describe('dateTable', () => {
  it('lists weekdays in English and Bangla', () => {
    const t = dateTable('2026-12-16').split('\n');
    expect(t[0]).toBe('2026-12-16 Wednesday বুধবার (today)');
    expect(t[2]).toBe('2026-12-18 Friday শুক্রবার');
    expect(t).toHaveLength(14);
  });
});

describe('commandPrompt', () => {
  it('numbers events and states the current time', () => {
    const p = commandPrompt({ text: 'move sync to 4', events: [sync], tz: TZ, now: NOW });
    expect(p.system).toContain('Wednesday 2026-12-16T10:00');
    expect(p.user).toContain('E1 | "Team sync" | 2026-12-17T15:00 -> 2026-12-17T15:30 | 1 guests');
  });
});

describe('buildProposal', () => {
  it('creates a one-hour event by default and keeps only real emails', () => {
    const p = buildProposal(
      { kind: 'create', title: 'Lunch with Sami', start: '2026-12-17T13:00', end: null, attendees: ['sami@x.com', 'Sami', 'bad@'] },
      [], TZ, NOW,
    );
    expect(p).toEqual({
      kind: 'create',
      title: 'Add: Lunch with Sami',
      payload: { summary: 'Lunch with Sami', start: '2026-12-17T13:00', end: '2026-12-17T14:00', allDay: false, tz: TZ, location: undefined, attendees: ['sami@x.com'] },
    });
  });

  it('moves an event and keeps its length', () => {
    const p = buildProposal({ kind: 'move', event_ref: 1, start: '2026-12-17T16:00' }, [sync], TZ, NOW);
    expect(p.kind).toBe('move');
    if (p.kind !== 'move') return;
    expect(p.payload).toMatchObject({ eventId: 'ev1', start: '2026-12-17T16:00', end: '2026-12-17T16:30', guests: 1, from: { start: '2026-12-17T15:00' } });
  });

  it('moves an all-day event and keeps the number of days', () => {
    const p = buildProposal({ kind: 'move', event_ref: 1, start: '2026-12-27' }, [holiday], TZ, NOW);
    expect(p.kind === 'move' && p.payload.end).toBe('2026-12-29');
  });

  it('asks instead of guessing', () => {
    expect(buildProposal({ kind: 'move', event_ref: 9, start: '2026-12-17T16:00' }, [sync], TZ, NOW).kind).toBe('question');
    expect(buildProposal({ kind: 'create', title: 'x', start: 'tomorrow' }, [], TZ, NOW).kind).toBe('question');
    expect(buildProposal({ kind: 'create', title: 'x', start: '2026-12-15T10:00' }, [], TZ, NOW)).toMatchObject({ question: expect.stringContaining('passed') });
    expect(buildProposal({ kind: 'unclear', question: 'Which sync?' }, [], TZ, NOW)).toEqual({ kind: 'question', question: 'Which sync?' });
  });

  it("refuses to move someone else's event", () => {
    const p = buildProposal({ kind: 'move', event_ref: 1, start: '2026-12-17T16:00' }, [notMine], TZ, NOW);
    expect(p).toMatchObject({ kind: 'question', question: expect.stringContaining('organizer') });
  });

  it('names events instead of E-numbers in questions', () => {
    const p = buildProposal({ kind: 'unclear', question: 'Move E1 or E2?' }, [sync, notMine], TZ, NOW);
    expect(p).toEqual({ kind: 'question', question: 'Move “Team sync” (2026-12-17 15:00) or “Board call” (2026-12-17 15:00)?' });
  });

  it('rejects a move to the same time', () => {
    const p = buildProposal({ kind: 'move', event_ref: 1, start: '2026-12-17T15:00' }, [sync], TZ, NOW);
    expect(p.kind).toBe('question');
  });
});
