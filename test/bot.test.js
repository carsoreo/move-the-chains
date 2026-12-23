import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

// Starts the real src/bot.js in an empty folder against a pretend Discord (test/fake) and returns what it posted.
const players = {
  1: { full_name: 'Bijan Robinson', position: 'RB', team: 'ATL', injury_status: null, fantasy_positions: ['RB'] },
  2: { full_name: 'Puka Nacua', position: 'WR', team: 'LAR', injury_status: 'Out', fantasy_positions: ['WR'] },
  3: { full_name: 'Free Agent', position: 'WR', team: 'CHI', fantasy_positions: ['WR'] },
};
const item = (id, title) => `<item><guid>${id}</guid><title>${title}</title><link>https://news.test/${id}</link><description>Details.</description><pubDate>Tue, 22 Dec 2026 20:00:00 +0000</pubDate></item>`;
const trade = { transaction_id: 't1', type: 'trade', status: 'complete', status_updated: 5, roster_ids: [1, 2], adds: { 1: 2, 2: 1 } };
const base = {
  '/state/nfl': { leg: 7, season: '2026', season_type: 'regular' },
  '/users': [{ user_id: 'u1', display_name: 'alpha', is_owner: true }, { user_id: 'u2', display_name: 'bravo' }],
  '/rosters': [{ roster_id: 1, owner_id: 'u1', players: ['1'], settings: {} }, { roster_id: 2, owner_id: 'u2', players: ['2'], settings: {} }],
  '/transactions/': (u) => (u.endsWith('/7') ? [trade] : []),
  '/matchups/6': [{ roster_id: 1, matchup_id: 1, points: 100, starters: ['1'], players: ['1'], players_points: { 1: 20 } }, { roster_id: 2, matchup_id: 1, points: 90, starters: ['2'], players: ['2'], players_points: { 2: 10 } }],
  '/players/nfl/trending': [{ player_id: '3', count: 12 }, { player_id: '1', count: 11 }],
  '/players/nfl': players,
  '/user/alpha': { user_id: 'u1' }, '/user/bravo': { user_id: 'u2' },
  rotowire: `<rss>${item('n1', 'Bijan Robinson: Cleared to play')}${item('n2', 'Nobody Here: Signs')}</rss>`,
  profootballrumors: `<rss>${item('h1', 'Big trade')}</rss>`,
  '/league/9': { name: 'Test League', roster_positions: ['RB', 'WR', 'BN'] },
};
const seen = { channels: { teams: {} }, owners: { 1: 'u1', 2: 'u2' }, seenTx: [], alertedTrades: [], injuries: { 1: null, 2: null }, feeds: { 'https://www.rotowire.com/rss/news.php?sport=NFL': ['old'], 'https://www.profootballrumors.com/feed': ['old'] } };

async function run({ state, env = {}, ...scenario } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-'));
  const fetchSrc = Object.entries({ ...base, ...scenario.fetch }).map(([k, v]) => `${JSON.stringify(k)}: ${typeof v === 'function' ? `(${v})` : /^\(\) =>/.test(v) ? `(${v})` : JSON.stringify(v)}`).join(',');
  fs.writeFileSync(path.join(dir, 'scenario.mjs'), `const trade = ${JSON.stringify(trade)};\nexport default { ...${JSON.stringify({ ...scenario, fetch: undefined })}, fetch: {${fetchSrc}}, failChannel: ${scenario.failChannel ?? 'undefined'} };`);
  if (state) { fs.mkdirSync(path.join(dir, 'data')); fs.writeFileSync(path.join(dir, 'data/state.json'), JSON.stringify(state)); }
  const root = path.resolve(import.meta.dirname, '..');
  const { stdout, stderr } = await new Promise((resolve) => execFile(process.execPath, ['--import', new URL('./fake/discord.js', import.meta.url).href, path.join(root, 'src/bot.js')],
    { cwd: dir, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DISCORD_TOKEN: 'x', GUILD_ID: '1', LEAGUE_ID: '9', SCENARIO: path.join(dir, 'scenario.mjs'), ...env } }, (err, stdout, stderr) => resolve({ stdout, stderr })));
  const posts = stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'data/state.json'), 'utf8'));
  fs.rmSync(dir, { recursive: true, force: true });
  return { posts, saved, stderr, to: (name) => posts.filter((p) => p.to === name && !p.reply), replies: posts.filter((p) => p.reply) };
}

// Each run is its own process, so they can all go at once.
test('the whole bot', { concurrency: true }, async (t) => {
  const all = []; // Node 22 doesn't wait for subtests by itself
  const scenario = (name, fn) => all.push(t.test(name, fn));
  scenario('a first run builds the server and floods nothing', async () => {
    const r = await run();
    assert.equal(r.stderr, '');
    assert.deepEqual(r.posts.filter((p) => p.madeRole).map((p) => [p.madeRole, p.permissions]), [['Commissioner', []], ['Manager', []]]);
    assert.equal(r.to('welcome').length, 1);
    assert.equal(r.to('welcome')[0].components[0].components[0].custom_id, 'alerts-open');
    for (const quiet of ['transactions', 'all-player-news', 'nfl-headlines', 'player-news', 'team-moves']) assert.equal(r.to(quiet).length, 0, quiet);
    assert.deepEqual(r.saved.feeds['https://www.rotowire.com/rss/news.php?sport=NFL'], ['n1', 'n2']);
  });

  scenario('news, headlines, trades and injuries reach the right channels and ping only who asked', async () => {
    const r = await run({ state: { ...seen, links: { d1: 1, d2: 2 }, alerts: { d1: ['players', 'news'], d2: ['news', 'trades'] } } });
    assert.equal(r.stderr, '');
    const [mine] = r.to('player-news').filter((p) => p.content.includes('Bijan'));
    assert.equal(mine.content, '📰 **Bijan Robinson (RB, ATL)**: Cleared to play <@d1>');
    assert.equal(mine.parent, 'alpha');
    const all = r.to('all-player-news').find((p) => p.content.includes('Bijan'));
    assert.deepEqual(all.allowedMentions.users, ['d2']); // d1 was already pinged in the team's channel
    assert.ok(!r.posts.some((p) => p.content?.includes('Nobody Here')));
    assert.equal(r.to('nfl-headlines').length, 1);
    assert.deepEqual(r.to('transactions').map((p) => [p.content, p.allowedMentions.users]), [['🔄 **Trade** <@d2>', ['d2']]]);
    assert.equal(r.to('team-moves').length, 2);
    assert.match(r.to('all-player-news').find((p) => p.content.includes('Injury report')).embeds[0].description, /Puka Nacua \(WR, LAR\) · bravo\*\*: Healthy → Out/);
  });

  scenario('the recap is posted once to each place, and a place that was down gets it later', async () => {
    const env = { GROUPME_BOT_ID: 'g' };
    const ok = await run({ state: seen, env });
    assert.equal(ok.to('weekly-recap').length, 1);
    assert.equal(ok.posts.filter((p) => p.groupme?.startsWith('🏈 Week 6 recap')).length, 1);
    assert.equal(ok.posts.filter((p) => p.groupme?.includes('NEW TRADE')).length, 1);
    assert.equal(ok.saved.recap, 'sleeper-2026-6');
    const down = await run({ state: seen, env, failChannel: (name) => name === 'weekly-recap' });
    assert.equal(down.posts.filter((p) => p.groupme?.startsWith('🏈')).length, 1);
    assert.equal(down.saved.recap, undefined);
    assert.equal(down.saved.recapSent.groupme, 1);
    const again = await run({ state: down.saved, env });
    assert.equal(again.posts.filter((p) => p.groupme?.startsWith('🏈')).length, 0);
    assert.equal(again.to('weekly-recap').length, 1);
  });

  scenario('with a Yahoo league set, trades in the Sleeper league stay out of GroupMe', async () => {
    const r = await run({ state: seen, env: { GROUPME_BOT_ID: 'g', YAHOO_LEAGUE_ID: '1' } });
    assert.equal(r.posts.filter((p) => p.groupme).length, 0);
    assert.equal(r.to('transactions').length, 1);
    assert.match(r.stderr, /Yahoo/); // Yahoo is down here, and the Sleeper jobs still ran
  });

  scenario("nobody can take a team that's claimed, and /link never hands out Commissioner by itself", async () => {
    const link = (user, name) => ({ user, command: 'link', options: { sleeper_username: name } });
    const r = await run({ state: seen, interactions: [link('d1', 'alpha'), link('evil', 'alpha'), { user: 'evil', command: 'unlink', options: { member: { id: 'd1' } } }] });
    assert.deepEqual(r.posts.filter((p) => p.role), [{ role: ['Manager'], member: 'd1' }]);
    assert.match(r.replies[1].reply.content, /already linked/);
    assert.match(r.replies[2].reply.content, /Only someone who can manage/);
    assert.deepEqual(r.saved.links, { d1: 1 });
    const boss = await run({ state: seen, managers: ['d1'], interactions: [link('d1', 'alpha'), { user: 'd1', command: 'unlink', options: {} }] });
    assert.deepEqual(boss.posts.filter((p) => p.role), [{ role: ['Manager', 'Commissioner'], member: 'd1' }]);
    assert.deepEqual(boss.saved.links, {});
  });

  scenario('the alerts button, menu and other commands answer', async () => {
    const r = await run({ state: { ...seen, links: { d1: 1 } }, interactions: [
      { user: 'd1', kind: 'button', id: 'alerts-open' }, { user: 'd1', kind: 'menu', id: 'alerts', values: ['trades', 'bogus'] }, { user: 'd1', command: 'trending' }, { user: 'd1', command: 'help' },
      { user: 'd1', command: 'tradeblock', sub: 'add', options: { player: '1', asking: 'a **WR**' } }] });
    assert.equal(r.stderr, '');
    assert.deepEqual(r.saved.alerts, { d1: ['trades'] });
    assert.match(r.replies[2].reply.embeds[0].description, /^1\. \*\*Free Agent \(WR, CHI\)\*\*: 12 adds$/);
    assert.match(r.replies[3].reply.content, /\/tradeblock add/);
    assert.match(r.to('trade-block')[0].embeds[0].description, /Bijan Robinson \(RB, ATL\) \(asking: a \\\*\\\*WR/);
  });

  scenario('GroupMe picks up at the part it refused, and an answer that never came is not sent again', async () => {
    const env = { GROUPME_BOT_ID: 'g' }, quiet = { ...seen, seenTx: ['t1'], alertedTrades: ['t1'] };
    // Long team names push the recap over one GroupMe post.
    const users = { '/users': base['/users'].map((u) => ({ ...u, metadata: { team_name: `${u.display_name} ${'long '.repeat(60)}` } })) };
    const refused = await run({ state: quiet, env, runFor: 2500, fetch: { ...users, 'groupme.com': "() => (globalThis.n = (globalThis.n ?? 0) + 1) === 1 ? new Response('', { status: 202 }) : new Response('', { status: 500 })" } });
    assert.equal(refused.saved.recapSent.groupme, 1);
    assert.equal(refused.saved.recap, undefined);
    const rest = await run({ state: refused.saved, env, runFor: 6000, fetch: users });
    const parts = [...refused.posts, ...rest.posts].filter((p) => p.groupme).map((p) => p.groupme);
    assert.equal(rest.posts.filter((p) => p.groupme?.startsWith('🏈')).length, 0); // the first part isn't repeated
    assert.ok(parts.length >= 3);
    assert.equal(rest.saved.recap, 'sleeper-2026-6');
    const silent = await run({ state: quiet, env, fetch: { 'groupme.com': "() => { throw new DOMException('timed out', 'TimeoutError'); }" } });
    assert.equal(silent.saved.recap, 'sleeper-2026-6');
    const offline = await run({ state: quiet, env, fetch: { 'groupme.com': "() => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); }" } });
    assert.equal(offline.saved.recap, undefined); // never reached GroupMe: try again later
  });

  scenario("one post that fails doesn't take the rest with it, and nothing is posted twice", async () => {
    const news = `<rss>${item('n1', 'Bijan Robinson: First')}${item('n2', 'Bijan Robinson: Second')}</rss>`;
    const r = await run({ state: seen, fetch: { rotowire: news }, failChannel: (name, m) => name === 'all-player-news' && m.content.includes('First') });
    assert.equal(r.to('player-news').filter((p) => p.content.includes('Bijan')).length, 2);
    assert.equal(r.to('all-player-news').filter((p) => p.content.includes('Second')).length, 1);
    const next = await run({ state: r.saved, fetch: { rotowire: news } });
    assert.equal(next.posts.filter((p) => p.to).filter((p) => /Bijan|Trade/.test(p.content)).length, 0);
  });

  scenario('news is kept for later while the player list is unavailable', async () => {
    const r = await run({ state: seen, fetch: { '/players/nfl': "() => new Response('', { status: 503 })" } });
    assert.deepEqual(r.saved.feeds['https://www.rotowire.com/rss/news.php?sport=NFL'], ['old']);
  });

  scenario('during a Discord outage no channels are created', async () => {
    const r = await run({ state: seen, available: false });
    assert.deepEqual(r.saved.channels, { teams: {} });
    assert.match(r.stderr, /unavailable/);
  });

  scenario('an accepted Yahoo trade is posted once, and history is not', async () => {
    const tx = (key, status) => ({ transaction: [{ transaction_key: key, status, timestamp: '5', trader_team_key: 'a', trader_team_name: 'Alpha', tradee_team_key: 'b', tradee_team_name: 'Bravo', picks: [{ pick: { round: '1', original_team_name: 'Alpha', destination_team_key: 'b' } }] }, { players: [] }] });
    const yahoo = { get_token: { access_token: 'x', expires_in: 3600 }, 'game/nfl': { fantasy_content: { game: [{ game_key: '470' }] } },
      'transactions;types=trade': { fantasy_content: { league: [{}, { transactions: { 0: tx('old', 'successful'), 1: tx('new', 'successful'), 2: tx('asked', 'proposed'), count: 3 } }] } } };
    const r = await run({ state: { ...seen, seenTx: ['t1'], seenYahooTrades: ['old'], yahooTradesLeague: '470.l.1' }, env: { YAHOO_LEAGUE_ID: '1', GROUPME_BOT_ID: 'g' }, fetch: yahoo });
    assert.deepEqual(r.to('transactions').map((p) => p.embeds[0].description), ['**Bravo** gets Rd 1 pick (orig. Alpha)']);
    assert.deepEqual(r.saved.seenYahooTrades, ['old', 'new']);
    assert.equal(r.posts.filter((p) => p.groupme).length, 0);
  });

  scenario("a Manager role with power over the server isn't handed out", async () => {
    const r = await run({ state: seen, strongManager: true, interactions: [{ user: 'd1', command: 'link', options: { sleeper_username: 'alpha' } }] });
    assert.deepEqual(r.saved.links, { d1: 1 });
    assert.equal(r.posts.filter((p) => p.role).length, 0);
    assert.match(r.stderr, /won't hand it out/);
  });

  scenario('a team linked before accounts were remembered is protected too', async () => {
    const r = await run({ state: { ...seen, links: { d1: 1 } }, interactions: [{ user: 'evil', command: 'link', options: { sleeper_username: 'alpha' } }] });
    assert.match(r.replies[0].reply.content, /already linked/);
  });

  scenario('without the Embed Links permission the text still gets through', async () => {
    const r = await run({ state: seen, embeds: false });
    const [t1] = r.to('transactions');
    assert.equal(t1.embeds, undefined);
    assert.match(t1.content, /gets Puka Nacua/);
  });
  await Promise.all(all);
});
