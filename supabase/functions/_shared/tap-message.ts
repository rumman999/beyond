// The words he sees when a tap is held back (pure, tested in taps.test.ts).

export type TapInfo = { ok: boolean; reason?: 'limit' | 'wait' | 'reserve'; left?: number; limit?: number; retry_in?: number; until?: string | null };

const NAMES: Record<string, string> = {
  ideas: 'rounds of new post ideas',
  comment_reply: 'comment reply drafts',
  draft: 'email drafts and changes',
  command: 'commands',
  voice: 'voice clips',
  log_ai: 'Logbook entries the AI had to read',
  brief_remake: 'brief remakes',
  weekly_remake: 'weekly report remakes',
  inbox_check: 'inbox checks',
  money_check: 'receipt checks',
  push_test: 'test notifications',
};

/** The words he sees when a tap is held back. Pure, so it can be tested. */
export function tapMessage(feature: string, info: TapInfo, tz = 'Asia/Dhaka'): string {
  if (info.reason === 'wait') return `One moment: try again in ${info.retry_in ?? 5} s.`;
  if (info.reason === 'reserve') {
    const at = info.until
      ? ` Back at ${new Date(info.until).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}.`
      : ' Back later today.';
    return `Saving the last AI for your morning brief and meeting prep.${at} You can still read, write and send yourself.`;
  }
  return `That’s all ${info.limit ?? ''} of today’s ${NAMES[feature] ?? 'tries'}. More tomorrow.`.replace('all  of', 'all of');
}
