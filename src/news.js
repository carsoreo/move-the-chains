// Player news and NFL headlines from public RSS feeds. One request covers every player, so the bot can check often
// without leaning on anyone's server.
import { nameKey } from './format.js';

export const PLAYER_FEED = 'https://www.rotowire.com/rss/news.php?sport=NFL';
export const HEADLINE_FEED = 'https://www.profootballrumors.com/feed';

const MINUTE = 60 * 1000;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ndash: '–', mdash: '—' };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  const code = hex ? parseInt(hex, 16) : Number(dec);
  if (name) return NAMED[name.toLowerCase()] ?? all;
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
// Feeds escape text once or twice ("&amp;#39;"), and some wrap it in CDATA with HTML inside.
export const plain = (s) => decode(decode((s ?? '').replace(/<!\[CDATA\[|\]\]>/g, ''))).replace(/<\/?[a-z!][^>]*>/gi, '').replace(/\s+/g, ' ').trim();

// [{ id, title, link, text, at }], oldest first, so posts go out in the order things happened.
export function parseFeed(xml) {
  const tag = (item, name) => item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1];
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(([item]) => {
    const link = plain(tag(item, 'link')).replace(/^(https?:\/\/[^/]+)\/\/+/, '$1/');
    const at = Date.parse(plain(tag(item, 'pubDate')));
    return {
      id: plain(tag(item, 'guid')) || link,
      title: plain(tag(item, 'title')),
      link: /^https?:\/\//.test(link) ? link : null,
      text: plain(tag(item, 'description')).replace(/\s*Visit RotoWire\.com for more analysis on this update\.$/, ''),
      at: Number.isNaN(at) ? null : at,
    };
  }).filter((i) => i.id && i.title).toSorted((a, b) => (a.at ?? 0) - (b.at ?? 0));
}

// How long until the feed can have anything new: what's left of its cache time, kept between 1 and 10 minutes.
// Checking sooner would only return the same copy; checking right after it expires gets news as early as possible.
export function nextCheck(headers) {
  const maxAge = Number(/max-age=(\d+)/.exec(headers.get('cache-control') ?? '')?.[1] ?? 0);
  const left = maxAge ? (maxAge - Number(headers.get('age') ?? 0)) * 1000 + 2000 : 5 * MINUTE;
  return Math.min(Math.max(left, MINUTE), 10 * MINUTE);
}

export async function getFeed(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'move-the-chains (fantasy league bot)' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Feed ${new URL(url).host}: HTTP ${res.status}`);
  const items = parseFeed(await res.text());
  if (!items.length) throw new Error(`Feed ${new URL(url).host}: no items in the reply`);
  return { items, wait: nextCheck(res.headers) };
}

// The items not posted yet and the ids to remember. `seen` is undefined the first time, when the feed's current items
// are remembered instead of posted.
export function unseenItems(items, seen) {
  const fresh = items.filter((i) => !seen?.includes(i.id));
  return { post: seen ? fresh : [], seen: [...(seen ?? []), ...fresh.map((i) => i.id)].slice(-500) };
}

// Rostered players by name. Two rostered players with the same name can't be told apart in a feed, so neither is matched.
// shortcut: a feed gives no position, so news about an unrostered namesake (a linebacker, say) would match too.
export function rosteredByName(ids, players) {
  const byName = new Map();
  for (const id of ids) {
    const p = players[id];
    if (!p || p.position === 'DEF') continue;
    const key = nameKey(p.full_name ?? `${p.first_name} ${p.last_name}`);
    byName.set(key, byName.has(key) ? null : id);
  }
  return byName;
}

// "Davante Adams: Listed as limited Tuesday" -> { name, headline }
export function splitTitle(title) {
  const i = title.indexOf(': ');
  return i > 0 ? { name: title.slice(0, i), headline: title.slice(i + 2) } : null;
}
