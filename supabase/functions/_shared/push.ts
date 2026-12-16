// Web push to the user's phones (installed PWA). Keys: secret VAPID_KEYS_B64 (base64 of the JWK pair).
// A notification only says that something is ready; the details stay in the app.
import * as webpush from 'jsr:@negrel/webpush@0.5.0';
import { admin } from './admin.ts';

const CONTACT = 'mailto:rumman.rk17@gmail.com';

let server: Promise<{ app: webpush.ApplicationServer; publicKey: string }> | null = null;

function appServer() {
  server ??= (async () => {
    const raw = Deno.env.get('VAPID_KEYS_B64');
    if (!raw) throw new Error('VAPID_KEYS_B64 is not set');
    const keys = await webpush.importVapidKeys(JSON.parse(atob(raw)), { extractable: true });
    const app = await webpush.ApplicationServer.new({ contactInformation: CONTACT, vapidKeys: keys });
    return { app, publicKey: await webpush.exportApplicationServerKey(keys) };
  })();
  return server;
}

/** The public key the browser needs to subscribe (safe to share). */
export async function publicKey(): Promise<string> {
  return (await appServer()).publicKey;
}

export type PushNote = {
  title: string;
  body: string;
  /** Path inside the app, e.g. "/brief" or "/meeting?id=…". */
  url: string;
  /** Same tag = the newer notification replaces the older one. */
  tag?: string;
};

/** Sends to every saved device. Dead subscriptions (404/410) are removed. Never throws. */
export async function sendPush(userId: string, note: PushNote, urgent = false): Promise<{ sent: number; failed: number }> {
  const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, keys').eq('user_id', userId);
  if (!subs?.length) return { sent: 0, failed: 0 };
  let sent = 0;
  let failed = 0;
  try {
    const { app } = await appServer();
    for (const s of subs) {
      try {
        await app.subscribe({ endpoint: s.endpoint, keys: s.keys as { auth: string; p256dh: string } })
          .pushTextMessage(JSON.stringify(note), {
            ttl: 6 * 3600, // a brief or prep note older than 6 hours is not worth showing
            urgency: urgent ? webpush.Urgency.High : webpush.Urgency.Normal,
          });
        sent++;
      } catch (e) {
        failed++;
        const status = e instanceof webpush.PushMessageError ? e.response.status : 0;
        if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('push failed', status || (e as Error).message);
      }
    }
  } catch (e) {
    console.error('push setup failed', (e as Error).message);
  }
  return { sent, failed };
}
