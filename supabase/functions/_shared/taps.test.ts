import { describe, expect, it } from 'vitest';
import { tapMessage } from './tap-message';

describe('tap messages', () => {
  it('daily allowance used up', () => {
    expect(tapMessage('ideas', { ok: false, reason: 'limit', limit: 3 })).toBe('That’s all 3 of today’s rounds of new post ideas. More tomorrow.');
  });
  it('asks to wait a moment', () => {
    expect(tapMessage('inbox_check', { ok: false, reason: 'wait', retry_in: 95 })).toBe('One moment: try again in 95 s.');
  });
  it('explains the AI reserve in his timezone', () => {
    expect(tapMessage('draft', { ok: false, reason: 'reserve', until: '2026-12-18T08:00:00Z' }, 'Asia/Dhaka'))
      .toBe('Saving the last AI for your morning brief and meeting prep. Back at 2:00 PM. You can still read, write and send yourself.');
  });
});
