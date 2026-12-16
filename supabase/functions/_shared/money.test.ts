import { describe, expect, it } from 'vitest';
import { addPeriod, amountsIn, detectSubscriptions, FAILED, findTotal, moneyLines, looksLikeReceipt, receiptName, renewalDate, vendorOf } from './money';

describe('amounts', () => {
  it('reads many currency styles', () => {
    expect(amountsIn('Paid ৳1,100 via bKash')).toEqual([{ amount: 1100, currency: 'BDT' }]);
    expect(amountsIn('Total: Tk. 2,450.50')).toEqual([{ amount: 2450.5, currency: 'BDT' }]);
    expect(amountsIn('USD 15.99 charged')).toEqual([{ amount: 15.99, currency: 'USD' }]);
    expect(amountsIn('$9.99/month')).toEqual([{ amount: 9.99, currency: 'USD' }]);
    expect(amountsIn('3,500 BDT')).toEqual([{ amount: 3500, currency: 'BDT' }]);
    expect(amountsIn('€20 and £5')).toEqual([{ amount: 20, currency: 'EUR' }, { amount: 5, currency: 'GBP' }]);
  });
  it('ignores currency-looking words', () => {
    expect(amountsIn('2 hours 5 min')).toEqual([]);
  });
});

describe('receipt total', () => {
  it('prefers the total line over items and subtotal', () => {
    const t = 'Coffee beans $12.00\nMug $8.00\nSubtotal $20.00\nShipping $5.00\nTotal $25.00';
    expect(findTotal(t)).toEqual({ amount: 25, currency: 'USD' });
  });
  it('finds the amount on the line after "Amount paid"', () => {
    expect(findTotal('Amount paid\n৳ 1,100\nThank you')).toEqual({ amount: 1100, currency: 'BDT' });
  });
  it('uses a single amount when there is no total line', () => {
    expect(findTotal('Your Netflix membership: USD 15.49 this month.')).toEqual({ amount: 15.49, currency: 'USD' });
  });
  it('gives up when it is unclear', () => {
    expect(findTotal('Plans from $5 to $50')).toBeNull();
  });
});

describe('receipt wording', () => {
  it('accepts receipts and rejects marketing', () => {
    expect(looksLikeReceipt('Your receipt from Apple')).toBe(true);
    expect(looksLikeReceipt('Order confirmation #1234')).toBe(true);
    expect(looksLikeReceipt('Payment received – thank you')).toBe(true);
    expect(looksLikeReceipt('50% off – your order is waiting!')).toBe(false);
    expect(looksLikeReceipt('Weekly newsletter')).toBe(false);
  });
});

describe('renewal dates', () => {
  it('reads common phrasings', () => {
    expect(renewalDate('Your plan will renew on January 5, 2027.', '2026-12-17')).toBe('2027-01-05');
    expect(renewalDate('Next billing date: 5 Jan 2027', '2026-12-17')).toBe('2027-01-05');
    expect(renewalDate('Auto-renews 2027-03-01', '2026-12-17')).toBe('2027-03-01');
  });
  it('ignores past dates and plain text', () => {
    expect(renewalDate('renewed on 1 Jan 2026', '2026-12-17')).toBeNull();
    expect(renewalDate('Thanks for your order', '2026-12-17')).toBeNull();
  });
});

describe('vendors', () => {
  it('groups by the sender domain', () => {
    expect(vendorOf('Netflix <info@mailer.netflix.com>')).toEqual({ vendor: 'Netflix', key: 'netflix.com' });
    expect(vendorOf('"bKash" <noreply@mail.bkash.com.bd>')).toEqual({ vendor: 'BKash', key: 'bkash.com.bd' });
    expect(vendorOf('no-reply <receipts@spotify.com>')).toEqual({ vendor: 'Spotify', key: 'spotify.com' });
  });
});

describe('subscriptions', () => {
  const r = (paid_on: string, amount = 15.49, extra = {}) => ({ vendor_key: 'netflix.com', vendor: 'Netflix', amount, currency: 'USD', paid_on, ...extra });
  it('finds a monthly payment and the next date', () => {
    expect(detectSubscriptions([r('2026-10-14'), r('2026-11-14')], '2026-11-20')).toEqual([{
      vendor_key: 'netflix.com', vendor: 'Netflix', amount: 15.49, currency: 'USD',
      cadence: 'monthly', last_paid: '2026-11-14', next_due: '2026-12-14', source: 'pattern',
    }]);
  });
  it('rolls the date forward past today', () => {
    expect(detectSubscriptions([r('2026-09-14'), r('2026-10-14')], '2026-12-17')[0].next_due).toBe('2027-01-14');
  });
  it('needs similar amounts', () => {
    expect(detectSubscriptions([r('2026-10-14', 10), r('2026-11-14', 40)], '2026-11-20')).toEqual([]);
  });
  it('trusts a stated renewal date', () => {
    const d = detectSubscriptions([r('2026-12-01', 99, { renews_on: '2027-12-01' })], '2026-12-17');
    expect(d[0]).toMatchObject({ next_due: '2027-12-01', source: 'notice', cadence: 'other' });
  });
  it('adds months safely', () => {
    expect(addPeriod('2027-01-31', 'monthly')).toBe('2027-02-28');
    expect(addPeriod('2026-12-17', 'yearly')).toBe('2027-12-17');
  });
});

describe('file names', () => {
  it('is readable and safe', () => {
    expect(receiptName('2026-12-14', 'Netflix', { amount: 1100, currency: 'BDT' })).toBe('2026-12-14 Netflix ৳1,100');
    expect(receiptName('2026-12-14', 'A/B: Shop', null)).toBe('2026-12-14 A B Shop');
  });
});

describe('failed payments and money lines', () => {
  it('rejects failed orders', () => {
    expect(looksLikeReceipt('Your order at Get The Gadget was unsuccessful')).toBe(false);
    expect(FAILED.test('Payment declined')).toBe(true);
  });
  it('uses the domain for generic sender names', () => {
    expect(vendorOf('Admin <admin@getthegadget.com>').vendor).toBe('Getthegadget');
  });
  it('keeps only the lines about money', () => {
    const t = ['Hi there', 'Thanks for shopping', 'Item: Game', 'Price', '$19.99', 'Footer text', 'Unsubscribe'].join('\n');
    expect(moneyLines(t)).toBe('Price | $19.99 | Footer text');
  });
});
