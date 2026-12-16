// Pure Money rules (no imports, unit-tested): amounts, currencies, receipt wording, renewal dates
// and subscription patterns. The AI is only asked about receipts these rules can't read.

export type Money = { amount: number; currency: string };

const CURRENCY: Record<string, string> = {
  '৳': 'BDT', tk: 'BDT', 'tk.': 'BDT', bdt: 'BDT', taka: 'BDT', '$': 'USD', 'us$': 'USD', usd: 'USD',
  '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP', '₹': 'INR', inr: 'INR', rs: 'INR', 'rs.': 'INR',
};
export const SYMBOL: Record<string, string> = { BDT: '৳', USD: '$', EUR: '€', GBP: '£', INR: '₹' };

const NUM = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
const PRE = '(?<![a-z0-9])(৳|tk\\.?|bdt|us\\$|\\$|usd|€|eur|£|gbp|₹|inr|rs\\.?)';
const POST = '(bdt|tk|taka|usd|eur|gbp|inr)\\b';

/** Every currency amount in a line of text. */
export function amountsIn(line: string): Money[] {
  const out: Money[] = [];
  const re = new RegExp(`${PRE}\\s?${NUM}|${NUM}\\s?${POST}`, 'gi');
  for (const m of line.matchAll(re)) {
    const cur = CURRENCY[(m[1] ?? m[4] ?? '').toLowerCase()];
    const n = Number((m[2] ?? m[3] ?? '').replace(/,/g, ''));
    if (cur && n > 0 && n < 10_000_000) out.push({ amount: n, currency: cur });
  }
  return out;
}

// Best-to-worst words for the line that holds the total.
const TOTAL_WORDS = [
  /grand total|amount paid|total paid|you paid|amount charged|total charged|payment amount|total amount/i,
  /\btotal\b|charged|paid|amount due|balance due|\bamount\b/i,
];

/** The receipt total: the best "total" line wins; otherwise the only amount in the email. */
export function findTotal(text: string): Money | null {
  const lines = text.split(/\n|(?<=\.)\s{2,}/).map((l) => l.trim()).filter(Boolean);
  for (const words of TOTAL_WORDS) {
    const hits = lines.filter((l) => words.test(l) && !/sub-?total|discount|saving|save\b|off\b/i.test(l));
    for (let i = 0; i < hits.length; i++) {
      // "Total" on one line and the amount on the next (common in HTML tables).
      const found = amountsIn(hits[i]).concat(amountsIn(lines[lines.indexOf(hits[i]) + 1] ?? '').slice(0, 1));
      if (found.length) return found.reduce((a, b) => (b.amount > a.amount ? b : a));
    }
  }
  const all = amountsIn(text);
  const distinct = new Set(all.map((a) => `${a.currency}${a.amount}`));
  return distinct.size === 1 ? all[0] : null;
}

const RECEIPT_SUBJECT = /receipt|invoice|order confirm|your order|payment (received|confirm|successful)|thanks for your (order|purchase|payment)|purchase confirm|billing statement|your bill|subscription (confirm|renew)|renewal|payment of|has been charged|transaction/i;
// A payment that did not happen is not a receipt.
export const FAILED = /unsuccessful|failed|declined|could not be (processed|completed)|payment (problem|issue)|cancel+ed|refund/i;
const MARKETING = /\b(sale|deal|offer|discount|% off|save \d|coupon|last chance|limited time|abandoned|still in your cart|recommend)/i;

export const looksLikeReceipt = (subject: string) => RECEIPT_SUBJECT.test(subject) && !MARKETING.test(subject) && !FAILED.test(subject);

/** The lines that mention money (with a little context), so the AI sees the totals even in long emails. */
export function moneyLines(text: string, max = 14): string {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const keep = new Set<number>();
  lines.forEach((l, i) => {
    if (amountsIn(l).length || TOTAL_WORDS.some((w) => w.test(l))) [i - 1, i, i + 1].forEach((j) => j >= 0 && j < lines.length && keep.add(j));
  });
  return [...keep].sort((a, b) => a - b).slice(0, max * 3).map((i) => lines[i].slice(0, 160)).join(' | ');
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "will renew on January 5, 2027" / "next billing date: 5 Jan 2027" / "renews 2027-01-05" → "2027-01-05". */
export function renewalDate(text: string, today: string): string | null {
  const m = text.match(/(renew(?:s|al|ed)?|will be (?:charged|billed)|next (?:billing|payment|charge)(?: date)?|auto-?renew)[^.\n]{0,40}?((?:[a-z]{3,9}\.? \d{1,2},? \d{4})|(?:\d{1,2} [a-z]{3,9}\.?,? \d{4})|(?:\d{4}-\d{2}-\d{2}))/i);
  if (!m) return null;
  const raw = m[2].toLowerCase().replace(/[.,]/g, '');
  let iso: string | null = null;
  const isoM = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const mdy = raw.match(/^([a-z]{3,9}) (\d{1,2}) (\d{4})$/);
  const dmy = raw.match(/^(\d{1,2}) ([a-z]{3,9}) (\d{4})$/);
  const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3)) + 1;
  if (isoM) iso = raw;
  else if (mdy && mon(mdy[1])) iso = `${mdy[3]}-${String(mon(mdy[1])).padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  else if (dmy && mon(dmy[2])) iso = `${dmy[3]}-${String(mon(dmy[2])).padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  if (!iso || isNaN(Date.parse(iso))) return null;
  const days = (Date.parse(iso) - Date.parse(today)) / 86_400_000;
  return days >= 0 && days <= 400 ? iso : null;
}

/** "Netflix <info@mailer.netflix.com>" → { vendor: "Netflix", key: "netflix.com" }. */
export function vendorOf(fromHeader: string): { vendor: string; key: string } {
  const m = fromHeader.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const name = (m?.[1] ?? '').trim();
  const email = (m?.[2] ?? fromHeader).trim().toLowerCase();
  const host = email.split('@')[1] ?? email;
  const parts = host.split('.');
  // Keep the registrable part: mailer.netflix.com → netflix.com, mail.bkash.com.bd → bkash.com.bd
  const two = parts.slice(-2).join('.');
  const key = /^(com|co|org|net|gov|ac)\.[a-z]{2}$/.test(two) ? parts.slice(-3).join('.') : two;
  const vendor = name && !/no-?reply|receipts?|billing|payments?|orders?|^(admin|support|info|team|store|shop|sales|service|help|hello|mail|notifications?)$/i.test(name) ? name : key.split('.')[0];
  return { vendor: vendor.charAt(0).toUpperCase() + vendor.slice(1), key };
}

// ---- subscriptions ----

export type ReceiptLite = { vendor_key: string; vendor: string; amount: number; currency: string; paid_on: string; renews_on?: string | null };
export type Detected = {
  vendor_key: string; vendor: string; amount: number; currency: string;
  cadence: 'monthly' | 'yearly' | 'other'; last_paid: string; next_due: string; source: 'pattern' | 'notice';
};

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Same day next month / next year (clamped: 31 Jan → 28/29 Feb). */
export function addPeriod(date: string, cadence: 'monthly' | 'yearly', times = 1): string {
  const [y, m, d] = date.split('-').map(Number);
  const months = cadence === 'monthly' ? times : 12 * times;
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/**
 * Repeating payments by rules: the same vendor and currency, a similar amount (±15%),
 * about a month (26-35 days) or a year (350-380 days) apart. A stated renewal date wins.
 * next_due is rolled forward to today or later.
 */
export function detectSubscriptions(receipts: ReceiptLite[], today: string): Detected[] {
  const groups = new Map<string, ReceiptLite[]>();
  for (const r of receipts) {
    if (!r.vendor_key || !(r.amount > 0)) continue;
    const k = `${r.vendor_key}|${r.currency}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Detected[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.paid_on.localeCompare(b.paid_on));
    const last = list[list.length - 1];
    const notice = [...list].reverse().find((r) => r.renews_on && r.renews_on >= today)?.renews_on;
    let cadence: 'monthly' | 'yearly' | null = null;
    if (list.length >= 2) {
      const prev = list[list.length - 2];
      const gap = dayDiff(prev.paid_on, last.paid_on);
      const similar = Math.abs(last.amount - prev.amount) <= 0.15 * Math.max(last.amount, prev.amount);
      if (similar && gap >= 26 && gap <= 35) cadence = 'monthly';
      else if (similar && gap >= 350 && gap <= 380) cadence = 'yearly';
    }
    if (!cadence && !notice) continue;
    let next = notice ?? addPeriod(last.paid_on, cadence!);
    if (!notice) for (let i = 2; next < today && i < 40; i++) next = addPeriod(last.paid_on, cadence!, i);
    out.push({
      vendor_key: last.vendor_key, vendor: last.vendor, amount: last.amount, currency: last.currency,
      cadence: cadence ?? 'other', last_paid: last.paid_on, next_due: next, source: notice ? 'notice' : 'pattern',
    });
  }
  return out;
}

/** "2026-12-14 Netflix ৳1,100" — safe as a Drive file name. */
export function receiptName(date: string, vendor: string, money: Money | null): string {
  const amt = money ? ` ${SYMBOL[money.currency] ?? money.currency + ' '}${money.amount.toLocaleString('en-US')}` : '';
  return `${date} ${vendor}${amt}`.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
