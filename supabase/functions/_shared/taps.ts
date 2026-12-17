// Tap limits: every AI-using button he taps goes through withTap(). Timer jobs never do.
// Numbers live in app_config.tap_limits (see migration 018). A failed run gives the tap back.
import { admin } from './admin.ts';
import { localDate } from './time.ts';

import { tapMessage, type TapInfo } from './tap-message.ts';

export type { TapInfo };

export class TapLimitError extends Error {
  constructor(public feature: string, public info: TapInfo, message: string) {
    super(message);
  }
}

async function today(userId: string) {
  const { data } = await admin.from('settings').select('timezone').eq('user_id', userId).maybeSingle();
  const tz = (data?.timezone as string) ?? 'Asia/Dhaka';
  return { tz, day: localDate(tz) };
}

/** Runs fn if today's allowance for this button allows it; otherwise throws TapLimitError (HTTP 429). */
export async function withTap<T>(userId: string, feature: string, fn: () => Promise<T>): Promise<T> {
  const { tz, day } = await today(userId);
  const { data, error } = await admin.rpc('svc_take_tap', { p_user: userId, p_feature: feature, p_day: day });
  if (error) throw new Error(`tap check: ${error.message}`);
  const info = data as TapInfo;
  if (!info.ok) throw new TapLimitError(feature, info, tapMessage(feature, info, tz));
  try {
    return await fn();
  } catch (e) {
    await admin.rpc('svc_refund_tap', { p_user: userId, p_feature: feature, p_day: day });
    throw e;
  }
}
