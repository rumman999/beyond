// Money: files new receipts to Drive, updates subscriptions and sends renewal alerts.
// Runs at 09:00 from the hourly timer (every hour while the first 90-day look-back is going),
// or from "Check receipts now" in the app.
import { allowedUser, isCronRequest, requireAllowedUser } from '../_shared/admin.ts';
import { getAccessToken } from '../_shared/google/client.ts';
import { handle } from '../_shared/handler.ts';
import { refileAsDocs, runMoney } from '../_shared/receipts.ts';
import { withTap } from '../_shared/taps.ts';

Deno.serve(handle(async (req) => {
  const fromCron = isCronRequest(req);
  const user = fromCron ? await allowedUser(req) : await requireAllowedUser(req);
  if (!user) return { skipped: 'no connected user' };
  const token = await getAccessToken(user.id);
  const { op } = await req.json().catch(() => ({}));
  if (op === 'refile_docs') return await refileAsDocs(user.id, token);
  return fromCron ? await runMoney(user, token) : await withTap(user.id, 'money_check', () => runMoney(user, token));
}));
