// Pure meeting-prep rules (no imports, unit-tested): which meetings get a prep note, and for whom.

type Attendee = { email: string; displayName?: string; self?: boolean; resource?: boolean; responseStatus?: string };
type Event = {
  start: { dateTime?: string; date?: string };
  attendees?: Attendee[];
  status?: string;
};

// Personal mail domains: colleagues can't be told apart from outsiders, so everyone else counts as outside.
const PUBLIC_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'proton.me',
  'protonmail.com', 'aol.com',
]);

const domain = (email: string) => email.toLowerCase().split('@')[1] ?? '';

/** People from outside the user's organisation on this event (no rooms, no one who declined). */
export function outsidePeople(e: Event, myEmail: string): { name: string; email: string }[] {
  const me = myEmail.toLowerCase();
  const myDomain = domain(me);
  const sameOrg = (email: string) => !PUBLIC_DOMAINS.has(myDomain) && domain(email) === myDomain;
  return (e.attendees ?? [])
    .filter((a) => a.email && !a.self && !a.resource && a.email.toLowerCase() !== me)
    .filter((a) => a.responseStatus !== 'declined')
    .filter((a) => !a.email.endsWith('calendar.google.com') && !sameOrg(a.email))
    .map((a) => ({ name: a.displayName?.trim() || a.email.split('@')[0], email: a.email.toLowerCase() }));
}

/** A timed meeting the user hasn't declined, with at least one person from outside. */
export function needsPrep(e: Event, myEmail: string): boolean {
  if (!e.start.dateTime || e.status === 'cancelled') return false;
  const mine = (e.attendees ?? []).find((a) => a.self);
  if (mine?.responseStatus === 'declined') return false;
  return outsidePeople(e, myEmail).length > 0;
}
