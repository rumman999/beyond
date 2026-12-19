// Morning brief (07:00) and weekly flight report (Sunday 19:00) from the hourly timer,
// or "Make it now" from the Brief tab. Timer runs also send a notification.
import { allowedUser, HttpError, isCronRequest, requireAllowedUser } from '../_shared/admin.ts';
import { makeDailyBrief, makeWeeklyReport } from '../_shared/brief.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { handle } from '../_shared/handler.ts';
import { withTap } from '../_shared/taps.ts';

Deno.serve(handle(async (req) => {
  const fromCron = isCronRequest(req);
  const user = fromCron ? await allowedUser(req) : await requireAllowedUser(req);
  if (!user) return { skipped: 'no connected user' };
  const { kind } = await req.json().catch(() => ({}));
  if (kind !== 'daily' && kind !== 'weekly') throw new HttpError(400, 'kind must be daily or weekly');
  const token = await getAccessToken(user.id);
  const make = () => (kind === 'daily' ? makeDailyBrief(user, token, fromCron) : makeWeeklyReport(user, token, fromCron));
  return fromCron ? await make() : await withTap(user.id, kind === 'daily' ? 'brief_remake' : 'weekly_remake', make);
}));
