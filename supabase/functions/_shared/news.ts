// News headlines from Google News RSS search (free, no key). Pure parser + one fetch per topic.
// Headlines only: articles are not read (free-tier limit), the AI adds a one-line takeaway in the brief.

export type NewsItem = { title: string; source: string; link: string; published: string | null };

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/<[^>]+>/g, '')
    .trim();
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1].trim()) : '';
};

/** Parses RSS <item>s. Google News titles end with " - Source"; that suffix is moved to `source`. */
export function parseRss(xml: string, max = 5): NewsItem[] {
  const items: NewsItem[] = [];
  for (const m of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const body = m[1];
    let title = tag(body, 'title');
    const source = tag(body, 'source');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const link = tag(body, 'link');
    if (!title || !/^https:\/\//.test(link)) continue;
    const date = Date.parse(tag(body, 'pubDate'));
    items.push({ title: title.slice(0, 240), source: source.slice(0, 80), link, published: isNaN(date) ? null : new Date(date).toISOString() });
    if (items.length >= max) break;
  }
  return items;
}

export function newsUrl(topic: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(`${topic} when:2d`)}&hl=en-US&gl=US&ceid=US:en`;
}

/** Top headlines for a topic from the last 2 days. Returns [] on any network problem. */
export async function fetchNews(topic: string, max = 5): Promise<NewsItem[]> {
  try {
    const res = await fetch(newsUrl(topic), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BeyondBrief/1.0)' }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    return parseRss(await res.text(), max);
  } catch {
    return [];
  }
}
