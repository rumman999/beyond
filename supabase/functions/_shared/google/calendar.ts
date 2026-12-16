// Google Calendar helpers (scope: calendar.events). Times are handled as "local naive" strings
// ("2026-12-18T16:00") plus the user's IANA timezone, so no offset arithmetic is needed:
// Google applies the timezone itself.
import { gfetch } from './client.ts';

export { toLocal } from '../time.ts';

const BASE = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

export type GEvent = {
  id: string;
  summary?: string;
  status?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  description?: string;
  attendees?: { email: string; displayName?: string; self?: boolean; organizer?: boolean; resource?: boolean; responseStatus?: string }[];
  organizer?: { email?: string; self?: boolean };
  htmlLink?: string;
};

/** Upcoming events (and the last day), expanded, for the command parser. */
export async function listUpcoming(token: string, days = 21): Promise<GEvent[]> {
  const now = Date.now();
  const q = new URLSearchParams({
    timeMin: new Date(now - 86_400_000).toISOString(),
    timeMax: new Date(now + days * 86_400_000).toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '60',
    fields: 'items(id,summary,status,location,start,end,attendees(email,self,organizer),organizer(email,self),htmlLink)',
  });
  const r = await gfetch<{ items?: GEvent[] }>(token, `${BASE}?${q}`);
  return (r.items ?? []).filter((e) => e.status !== 'cancelled');
}

/** Timed and all-day events between two instants, with guests and description (for meeting prep). */
export async function listWindow(token: string, from: Date, to: Date): Promise<GEvent[]> {
  const q = new URLSearchParams({
    timeMin: from.toISOString(),
    timeMax: to.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '30',
    fields: 'items(id,summary,description,status,location,start,end,'
      + 'attendees(email,displayName,self,organizer,resource,responseStatus),organizer(email,self),htmlLink)',
  });
  const r = await gfetch<{ items?: GEvent[] }>(token, `${BASE}?${q}`);
  return (r.items ?? []).filter((e) => e.status !== 'cancelled');
}

export async function getEvent(token: string, id: string): Promise<GEvent> {
  return gfetch<GEvent>(token, `${BASE}/${encodeURIComponent(id)}`);
}

export type EventTimes = { start: string; end: string; allDay: boolean };

function timeField(local: string, allDay: boolean, tz: string) {
  return allDay ? { date: local } : { dateTime: `${local}:00`, timeZone: tz };
}

/** Creates an event. Guests get an invite only when there are attendees (the user approved them on the card). */
export async function insertEvent(
  token: string,
  e: { summary: string; times: EventTimes; tz: string; location?: string; description?: string; attendees?: string[] },
): Promise<GEvent> {
  const hasGuests = (e.attendees?.length ?? 0) > 0;
  const body = {
    summary: e.summary,
    location: e.location || undefined,
    description: e.description || undefined,
    start: timeField(e.times.start, e.times.allDay, e.tz),
    end: timeField(e.times.end, e.times.allDay, e.tz),
    attendees: hasGuests ? e.attendees!.map((email) => ({ email })) : undefined,
  };
  return gfetch<GEvent>(token, `${BASE}?sendUpdates=${hasGuests ? 'all' : 'none'}`, { method: 'POST', body: JSON.stringify(body) });
}

/** Moves an event. Guests are told about the new time. */
export async function moveEvent(token: string, id: string, times: EventTimes, tz: string, notifyGuests: boolean): Promise<GEvent> {
  const body = {
    start: { ...timeField(times.start, times.allDay, tz), ...(times.allDay ? { dateTime: null } : { date: null }) },
    end: { ...timeField(times.end, times.allDay, tz), ...(times.allDay ? { dateTime: null } : { date: null }) },
  };
  return gfetch<GEvent>(token, `${BASE}/${encodeURIComponent(id)}?sendUpdates=${notifyGuests ? 'all' : 'none'}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}
