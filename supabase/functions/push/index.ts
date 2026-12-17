// Notifications: the app gets the public key, registers this device, removes it, or asks for a test.
import { admin, HttpError, requireAllowedUser } from '../_shared/admin.ts';
import { handle } from '../_shared/handler.ts';
import { publicKey, sendPush } from '../_shared/push.ts';
import { withTap } from '../_shared/taps.ts';

const isB64Url = (s: unknown, max: number) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+=*$/.test(s);

Deno.serve(handle(async (req) => {
  const user = await requireAllowedUser(req);
  const { op, subscription, endpoint } = await req.json().catch(() => ({}));

  if (op === 'key') return { key: await publicKey() };

  if (op === 'subscribe') {
    const ep = subscription?.endpoint;
    const keys = subscription?.keys;
    let url: URL;
    try { url = new URL(ep); } catch { throw new HttpError(400, 'Invalid subscription'); }
    if (url.protocol !== 'https:' || ep.length > 1000 || !isB64Url(keys?.p256dh, 200) || !isB64Url(keys?.auth, 100)) {
      throw new HttpError(400, 'Invalid subscription');
    }
    const { error } = await admin.from('push_subscriptions').upsert(
      { user_id: user.id, endpoint: ep, keys: { p256dh: keys.p256dh, auth: keys.auth } },
      { onConflict: 'endpoint' },
    );
    if (error) throw new HttpError(500, `Could not save: ${error.message}`);
    return { ok: true };
  }

  if (op === 'unsubscribe') {
    if (typeof endpoint === 'string') await admin.from('push_subscriptions').delete().eq('user_id', user.id).eq('endpoint', endpoint);
    return { ok: true };
  }

  if (op === 'test') {
    return await withTap(user.id, 'push_test', () => sendPush(user.id, {
      title: 'Beyond',
      body: 'Notifications are on. You will hear from me for your brief and before meetings.',
      url: '/',
      tag: 'test',
    }, true));
  }

  throw new HttpError(400, 'op must be key, subscribe, unsubscribe or test');
}));
