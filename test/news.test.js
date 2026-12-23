import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, nextCheck, unseenItems, rosteredByName, splitTitle, getFeed } from '../src/news.js';
import { nameKey } from '../src/format.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const PLAYER_ITEM = `<item>
  <guid>nfl2</guid><title>Kenneth Walker: Won&amp;#39;t play Sunday</title>
  <link>https://www.rotowire.com//football/player/kenneth-walker-1</link>
  <description>Walker (ankle) is out, the team&amp;#39;s site reports.

        Visit RotoWire.com for more analysis on this update.</description>
  <pubDate>Tue, 22 Dec 2026 5:14:00 PM PST</pubDate></item>`;
const HEADLINE = `<item><title><![CDATA[Bears &#8216;close&#8217; to a deal]]></title><link>https://news.test/1</link>
  <pubDate>Tue, 22 Dec 2026 20:00:00 +0000</pubDate><guid isPermaLink="false">https://news.test/?p=1</guid>
  <description><![CDATA[<p>The <strong>Bears</strong> &amp; their left tackle [&#8230;]</p>]]></description></item>`;

test('feeds are read into plain text, oldest first', () => {
  const [headline, player] = parseFeed(`<rss><channel><title>Feed</title>${PLAYER_ITEM}${HEADLINE}</channel></rss>`);
  assert.deepEqual(player, { id: 'nfl2', title: "Kenneth Walker: Won't play Sunday", link: 'https://www.rotowire.com/football/player/kenneth-walker-1',
    text: "Walker (ankle) is out, the team's site reports.", at: Date.UTC(2026, 11, 23, 1, 14) });
  assert.deepEqual(headline, { id: 'https://news.test/?p=1', title: 'Bears ‘close’ to a deal', link: 'https://news.test/1', text: 'The Bears & their left tackle […]', at: Date.UTC(2026, 11, 22, 20) });
  assert.deepEqual(parseFeed('<html>not a feed</html>'), []);
  assert.equal(parseFeed('<item><guid>1</guid><title>Snaps &amp;lt;50% but &amp;gt;5 targets</title></item>')[0].title, 'Snaps <50% but >5 targets');
});

test('links that are not web addresses are dropped', () => {
  assert.equal(parseFeed('<item><guid>1</guid><title>x</title><link>javascript:alert(1)</link></item>')[0].link, null);
});

test('the next check waits out what is left of the cache time, between 1 and 10 minutes', () => {
  const wait = (h) => nextCheck(new Headers(h));
  assert.equal(wait({ 'cache-control': 'public, max-age=300', age: '232' }), 70_000);
  assert.equal(wait({ 'cache-control': 'public, max-age=300', age: '299' }), 60_000);
  assert.equal(wait({ 'cache-control': 'max-age=86400' }), 600_000);
  assert.equal(wait({ 'cache-control': 'no-cache, max-age=0' }), 300_000);
  assert.equal(wait({}), 300_000);
});

test('the first look at a feed is remembered, not posted', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  const first = unseenItems(items, undefined);
  assert.deepEqual(first, { post: [], seen: ['a', 'b'] });
  assert.deepEqual(unseenItems([...items, { id: 'c' }], first.seen), { post: [{ id: 'c' }], seen: ['a', 'b', 'c'] });
});

test('feed names find rostered players, whatever the suffix, and skip a name two of them share', () => {
  const players = { 1: { full_name: 'Kenneth Walker III', position: 'RB' }, 2: { full_name: 'Mike Williams', position: 'WR' }, 3: { full_name: 'Mike Williams', position: 'TE' }, SF: { first_name: 'San Francisco', last_name: '49ers', position: 'DEF' } };
  const byName = rosteredByName(['1', '2', '3', 'SF', 'missing'], players);
  assert.equal(byName.get(nameKey('Kenneth Walker')), '1');
  assert.ok(!byName.get(nameKey('Mike Williams')));
  assert.equal(byName.size, 2);
  assert.deepEqual(splitTitle('Kenneth Walker: Out: ankle'), { name: 'Kenneth Walker', headline: 'Out: ankle' });
  assert.equal(splitTitle('No name here'), null);
});

test('a feed that fails or comes back without items is an error, not "no news"', async () => {
  globalThis.fetch = async () => new Response('', { status: 403 });
  await assert.rejects(getFeed('https://news.test/feed'), /Feed news\.test: HTTP 403/);
  globalThis.fetch = async () => new Response('<html>Access Denied</html>');
  await assert.rejects(getFeed('https://news.test/feed'), /no items/);
});
