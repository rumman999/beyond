import { describe, expect, it } from 'vitest';
import { parseRss } from './news';

const XML = `<?xml version="1.0"?><rss><channel><title>t</title>
<item><title>Startups raise record seed rounds - TechCrunch</title><link>https://news.google.com/rss/articles/abc</link>
<pubDate>Wed, 16 Dec 2026 08:00:00 GMT</pubDate><source url="https://techcrunch.com">TechCrunch</source></item>
<item><title><![CDATA[AI &amp; fintech in Dhaka - The Daily Star]]></title><link>https://news.google.com/rss/articles/def</link>
<source url="https://thedailystar.net">The Daily Star</source></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item>
</channel></rss>`;

describe('news RSS', () => {
  it('reads title, source, link and date', () => {
    const items = parseRss(XML);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: 'Startups raise record seed rounds', source: 'TechCrunch',
      link: 'https://news.google.com/rss/articles/abc', published: '2026-12-16T08:00:00.000Z',
    });
    expect(items[1].title).toBe('AI & fintech in Dhaka');
    expect(items[1].published).toBeNull();
  });
  it('limits the count', () => {
    expect(parseRss(XML, 1)).toHaveLength(1);
  });
});
