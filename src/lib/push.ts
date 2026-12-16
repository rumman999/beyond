// Turning notifications on for this device (web push through the service worker).
import { callFunction } from './api';

export type PushState = 'loading' | 'on' | 'off' | 'denied' | 'needs-install' | 'unsupported';

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const b64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration('/beyond/')) ?? null;
}

export async function pushState(): Promise<PushState> {
  // iPhone only allows notifications for apps added to the Home Screen (iOS 16.4+).
  if (isIOS() && !isInstalled()) return 'needs-install';
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported'; // e.g. the local dev server, which has no service worker
  const sub = await reg.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Must run from a tap (browsers only ask for permission after a user gesture). */
export async function enablePush(): Promise<string | null> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'Not allowed';
  const reg = await registration();
  if (!reg) return 'This browser has no service worker. Open the installed app.';
  const k = await callFunction<{ key: string }>('push', { op: 'key' });
  if (!k.data) return k.error ?? 'Could not get the key';
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.data.key) });
  }
  const r = await callFunction('push', { op: 'subscribe', subscription: sub.toJSON() as Record<string, unknown> });
  if (r.error) return r.error;
  await callFunction('push', { op: 'test' });
  return null;
}

export async function disablePush(): Promise<void> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await callFunction('push', { op: 'unsubscribe', endpoint: sub.endpoint });
  await sub.unsubscribe();
}

export async function testPush(): Promise<string | null> {
  const r = await callFunction<{ sent: number }>('push', { op: 'test' });
  if (r.error) return r.error;
  return r.data?.sent ? null : 'No device is registered. Turn notifications off and on again.';
}
