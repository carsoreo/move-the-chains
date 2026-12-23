import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeTransaction, teamName, playerName, weeklyRecap, sleeperWeek, sleeperRecapWeek, playerUpdateText, nameKey, welcomeText, tradeBlockText, groupmeText, groupmeParts, recapSections, race, fits, yahooTradeText, playoffFinish, injuryText, trendingText, card, headlineText } from '../src/format.js';
import { flatten, yahooGames, yahooStarters, yahooBench } from '../src/yahoo.js';

const players = {
  1: { full_name: 'Bijan Robinson', position: 'RB', team: 'ATL' },
  2: { full_name: 'Puka Nacua', position: 'WR', team: 'LAR' },
  3: { first_name: 'Chicago', last_name: 'Bears', position: 'DEF', team: 'CHI' },
};
const names = { 1: 'Alpha', 2: 'Bravo' };

test('trade lists what each side gets, including picks and FAAB', () => {
  const text = describeTransaction({
    type: 'trade', roster_ids: [1, 2],
    adds: { 1: 2, 2: 1 }, drops: { 1: 1, 2: 2 },
    draft_picks: [{ season: '2027', round: 1, roster_id: 2, previous_owner_id: 2, owner_id: 1 }],
    waiver_budget: [{ sender: 1, receiver: 2, amount: 15 }],
  }, players, names);
  assert.equal(text, '🔄 **Trade**\n**Alpha** gets Puka Nacua (WR, LAR), 2027 Rd 1 pick (orig. Bravo)\n**Bravo** gets Bijan Robinson (RB, ATL), $15 FAAB');
});

test('waiver shows bid, adds and drops', () => {
  const text = describeTransaction({
    type: 'waiver', roster_ids: [1], adds: { 3: 1 }, drops: { 2: 1 }, settings: { waiver_bid: 7 },
  }, players, names);
  assert.equal(text, '📥 **Waiver claim** ($7 bid)\n**Alpha** adds Chicago Bears (DEF, CHI); drops Puka Nacua (WR, LAR)');
});

test('open teams get a placeholder name', () => {
  assert.equal(teamName({ roster_id: 4, owner_id: null }, {}), 'Open Team 4');
  assert.equal(teamName({ roster_id: 1, owner_id: 'u' }, { u: { display_name: 'sam', metadata: { team_name: 'Hurts So Good' } } }), 'Hurts So Good');
});

test('weekly recap shows the top 3 scorers and the biggest blowout', () => {
  const matchups = [
    { roster_id: 1, matchup_id: 1, points: 120.5, starters: ['1', '0'], players_points: { 1: 31.2 } },
    { roster_id: 2, matchup_id: 1, points: 80.25, starters: ['2'], players_points: { 2: 12 } },
    { roster_id: 3, matchup_id: 2, points: 101, starters: ['3'], players_points: { 3: 25 } },
    { roster_id: 4, matchup_id: 2, points: 99.5, starters: [], players_points: {} },
  ];
  const rosters = [[1, 5, 1, 700.5], [2, 3, 3, 610], [3, 5, 1, 720], [4, 0, 6, 500]]
    .map(([roster_id, wins, losses, fpts]) => ({ roster_id, settings: { wins, losses, fpts: Math.trunc(fpts), fpts_decimal: Math.round((fpts % 1) * 100) } }));
  const text = weeklyRecap(sleeperWeek(7, matchups, { 1: 'Alpha', 2: 'Bravo', 3: 'Charlie', 4: 'Delta' }, players, rosters));
  assert.equal(text, [
    '🏈 Week 7 recap', '', '🔥 Top scorers:',
    '1. Bijan Robinson (RB, ATL): 31.20 for Alpha',
    '2. Chicago Bears (DEF, CHI): 25.00 for Charlie',
    '3. Puka Nacua (WR, LAR): 12.00 for Bravo',
    '', '📈 Most points: Alpha (120.50)', '📉 Fewest points: Bravo (80.25)',
    '', '💥 Biggest blowout: Alpha beat Bravo by 40.25 (120.50 to 80.25)',
    '', '🏆 Standings:', '1. Charlie 5-1 (720.00)', '2. Alpha 5-1 (700.50)', '3. Bravo 3-3 (610.00)', '4. Delta 0-6 (500.00)',
  ].join('\n'));
  assert.equal(weeklyRecap(sleeperWeek(7, [{ roster_id: 1, matchup_id: 1, points: 0, starters: [] }], {}, players)), null);
  // A commissioner's score override wins over the computed score.
  const edited = sleeperWeek(7, [{ ...matchups[0], custom_points: 90 }, matchups[1]], {}, players);
  assert.deepEqual(edited.games[0].map((t) => t.points), [90, 80.25]);
});

test("Yahoo's nested JSON flattens into games and starters", () => {
  // Trimmed from the shapes Yahoo's Fantasy API returns for a scoreboard and a roster with weekly stats.
  const team = (key, name, total) => ({ team: [[{ team_key: key }, { team_id: '1' }, { name }, []], { team_points: { coverage_type: 'week', week: '6', total } }] });
  const scoreboard = flatten({ '0': { matchups: { '0': { matchup: { week: '6', status: 'postevent', '0': { teams: { '0': team('461.l.1.t.1', 'The Steins', '101.90'), '1': team('461.l.1.t.2', 'Never Bark Alone', '62.84'), count: 2 } } } }, count: 1 } }, week: '6' });
  assert.deepEqual(yahooGames(scoreboard), [[
    { key: '461.l.1.t.1', name: 'The Steins', points: 101.9 },
    { key: '461.l.1.t.2', name: 'Never Bark Alone', points: 62.84 },
  ]]);
  const player = (full, pos, abbr, slot, total) => ({ player: [[{ player_key: 'x' }, { name: { full } }, { editorial_team_abbr: abbr }, { display_position: pos }], { selected_position: [{ coverage_type: 'week' }, { position: slot }] }, { player_points: { coverage_type: 'week', total } }] });
  const roster = flatten({ coverage_type: 'week', week: '6', '0': { players: { '0': player("Ja'Marr Chase", 'WR', 'Cin', 'WR', '38.2'), '1': player('Drake Maye', 'QB', 'NE', 'BN', '30'), count: 2 } } });
  assert.deepEqual(yahooStarters(roster, 'The Steins'), [{ id: 'x', name: "Ja'Marr Chase (WR, CIN)", team: 'The Steins', points: 38.2, slot: 'WR', pos: ['WR'] }]);
  assert.deepEqual(yahooBench(roster, 'The Steins'), [{ id: 'x', name: 'Drake Maye (QB, NE)', team: 'The Steins', points: 30, slot: 'BN', pos: ['QB'] }]);
  assert.deepEqual(yahooStarters(flatten({ '0': { players: [] } }), 'Empty'), []);
});

test('player updates lead with the headline and trim a long blurb', () => {
  const text = playerUpdateText({ name: 'Jared Goff (QB, DET)', headline: 'Throws for 271 yards', text: `Goff's day. ${'More detail. '.repeat(80)}` });
  assert.match(text, /^📰 \*\*Jared Goff \(QB, DET\)\*\*: Throws for 271 yards\nGoff's day\. More detail\./);
  assert.ok(text.endsWith('…') && text.length < 850);
  assert.equal(playerUpdateText({ name: 'X', headline: 'Just a blurb', text: '' }), '📰 **X**: Just a blurb');
});

test('injury changes make one report', () => {
  assert.equal(injuryText([{ name: 'A', from: null, to: 'Out' }, { name: 'B', from: 'Questionable', to: null }]), '🚑 **Injury report**\n• **A**: Healthy → Out\n• **B**: Questionable → Healthy');
});

test('trending lists only players who are free in this league', () => {
  const trending = [{ player_id: '1', count: 1200345 }, { player_id: '2', count: 900 }, { player_id: 'gone', count: 5 }];
  assert.equal(trendingText(trending, players, { 2: 7 }).split('\n').slice(1).join('\n'), '1. **Bijan Robinson (RB, ATL)**: 1,200,345 adds');
  assert.match(trendingText(trending, players, { 1: 1, 2: 7 }), /already on a team/);
});

test("a team name can't add its own formatting or links", () => {
  assert.equal(describeTransaction({ type: 'free_agent', roster_ids: [1], adds: { 1: 1 } }, players, { 1: '**x** [click](http://bad.test)' }).split('\n')[1],
    '**\\*\\*x\\*\\* \\[click\\](http://bad.test)** adds Bijan Robinson (RB, ATL)');
});

test('a card puts the first line in the message, the rest in an embed, and only pings who it is told to', () => {
  const m = card('First\nSecond\n\nThird @everyone', { color: 5, thumb: 'https://x.test/a.jpg', url: 'https://x.test', link: 'Read', footer: 'Foot', at: 0, ping: ['9'] });
  assert.equal(m.content, 'First <@9>');
  assert.deepEqual(m.allowedMentions, { users: ['9'] });
  assert.deepEqual(m.embeds, [{ description: 'Second\n\nThird @everyone', color: 5, title: 'Read', url: 'https://x.test', thumbnail: { url: 'https://x.test/a.jpg' }, footer: { text: 'Foot' } }]);
  assert.deepEqual(card('Headline', { url: 'https://x.test', link: 'Read' }).embeds, [{ color: undefined, title: 'Read', url: 'https://x.test' }]);
  assert.ok(headlineText({ title: 'T', text: 'word '.repeat(2000) }).length < 750);
  assert.deepEqual(card('Only a line'), { content: 'Only a line', embeds: [], allowedMentions: { users: [] } });
  // Discord allows 4096 characters in an embed: a long text is split between blocks and nothing is lost.
  const long = Array.from({ length: 5 }, (_, i) => String(i).repeat(1500)).join('\n\n'), embeds = card(`T\n${long}`).embeds;
  assert.ok(embeds.length > 1 && embeds.every((e) => e.description.length <= 4096));
  assert.equal(embeds.map((e) => e.description).join('\n\n'), long);
});

test('player names match across Sleeper and ESPN spellings', () => {
  assert.equal(nameKey('Kenneth Walker', 'RB'), nameKey('Kenneth Walker III', 'RB'));
  assert.equal(nameKey('Aaron Jones', 'RB'), nameKey('Aaron Jones Sr.', 'RB'));
  assert.equal(nameKey("Ja'Marr Chase", 'WR'), nameKey('JaMarr Chase', 'WR'));
  assert.equal(nameKey('José Ramírez'), nameKey('Jose Ramirez'));
  assert.notEqual(nameKey('Josh Allen', 'QB'), nameKey('Josh Allen', 'LB'));
});

test('welcome message names the league and links the shared channels', () => {
  const text = welcomeText('The Boys', { tradeBlock: '111', transactions: '222', news: '333' });
  assert.match(text, /^👋 \*\*Welcome to The Boys!\*\*/);
  assert.match(text, /<#111>/);
  assert.match(text, /<#222>/);
  assert.match(text, /<#333>: news and injury updates for every rostered player/);
  assert.ok(text.length < 2000); // Discord's message limit
  assert.doesNotMatch(text, /League history/);
  assert.match(welcomeText('The Boys', {}, 'http://example.test:8080'), /League history:\*\* http:\/\/example\.test:8080/);
});

test('free agent and commissioner moves, and teams or types the bot does not know', () => {
  assert.equal(describeTransaction({ type: 'free_agent', roster_ids: [2], adds: { 1: 2 } }, players, names), '🆓 **Free agent pickup**\n**Bravo** adds Bijan Robinson (RB, ATL)');
  assert.equal(describeTransaction({ type: 'commissioner', roster_ids: [9], drops: { 2: 9 } }, players, names), '🛠️ **Commissioner move**\n**Team 9** drops Puka Nacua (WR, LAR)');
  // A side with nothing to show is left out, and an unknown type is shown as is.
  assert.equal(describeTransaction({ type: 'new_thing', roster_ids: [1, 2], adds: { 3: 1 } }, players, names), 'new_thing\n**Alpha** adds Chicago Bears (DEF, CHI)');
});

test('player names fall back to the id, and free agents show FA', () => {
  assert.equal(playerName(players, '999'), '999');
  assert.equal(playerName({ 5: { full_name: 'Some Guy', position: 'WR' } }, 5), 'Some Guy (WR, FA)');
});

test('trade block lists each player with what the team is asking', () => {
  assert.equal(tradeBlockText('Alpha', [], players), '🏷️ **Alpha** has nothing on the trade block.');
  assert.equal(tradeBlockText('Alpha', [{ id: '1', asking: 'a WR1' }, { id: '2', asking: null }], players),
    '🏷️ **Alpha** trade block:\n• Bijan Robinson (RB, ATL) (asking: a WR1)\n• Puka Nacua (WR, LAR)');
});

test('recap standings show ties, and a team with no opponent is not a blowout', () => {
  const week = { week: 3, games: [[{ name: 'Alpha', points: 100 }], [{ name: 'Bravo', points: 90 }, { name: 'Charlie', points: 80 }]],
    starters: [{ name: 'X', team: 'Alpha', points: 20 }], standings: [{ name: 'Alpha', wins: 1, losses: 1, ties: 1, points: 300 }] };
  const text = weeklyRecap(week);
  assert.match(text, /💥 Biggest blowout: Bravo beat Charlie by 10\.00/);
  assert.match(text, /1\. Alpha 1-1-1 \(300\.00\)/);
});

test('a recap can pick its sections, group them and add its own text', () => {
  const week = { week: 3, games: [[{ name: 'Bravo', points: 90 }, { name: 'Charlie', points: 80 }]], starters: [{ name: 'X', team: 'Bravo', points: 20 }] };
  assert.equal(weeklyRecap(week, [['low', 'BUM: Charlie'], null, 'standings', 'high']),
    '🏈 Week 3 recap\n\n📉 Fewest points: Charlie (80.00)\nBUM: Charlie\n\n📈 Most points: Bravo (90.00)');
});

test('the Sleeper recap covers last week, only in season, and follows the fantasy week through the playoffs', () => {
  assert.equal(sleeperRecapWeek({ season_type: 'regular', week: 9, leg: 9 }), 8);
  assert.equal(sleeperRecapWeek({ season_type: 'regular', week: 1, leg: 1 }), null);
  assert.equal(sleeperRecapWeek({ season_type: 'pre', week: 3, leg: 3 }), null);
  assert.equal(sleeperRecapWeek({ season_type: 'post', week: 1, leg: 19 }), 18); // not week 1 again
  assert.equal(sleeperRecapWeek({ season_type: 'regular', week: 5 }), 4); // older responses without leg
});

test('GroupMe text drops markdown and stays under 1000 characters without splitting an emoji', () => {
  assert.equal(groupmeText('🚨 **Trade** done'), '🚨 Trade done');
  assert.deepEqual(groupmeParts('short\n\ntext'), ['short\n\ntext']);
  assert.deepEqual(groupmeParts(`${'a'.repeat(600)}\n\n${'b'.repeat(600)}\n\nc`), ['a'.repeat(600), `${'b'.repeat(600)}\n\nc`]);
  const long = groupmeText('a'.repeat(999) + '🏈🏈');
  assert.equal([...long].length, 1000);
  assert.ok(long.endsWith('🏈'));
});

test('playoff picture: clinched, eliminated and win-and-in from the games left', () => {
  const t = (key, wins, losses) => ({ key, name: key, wins, losses, ties: 0, points: 0 });
  const standings = [t('A', 9, 4), t('B', 9, 4), t('C', 8, 5), t('D', 7, 6), t('E', 7, 6), t('F', 3, 10)];
  const week = { week: 13, standings, playoffs: { teams: 3, remaining: [[['A', 'B'], ['D', 'E'], ['C', 'F']]] } };
  assert.deepEqual(recapSections.playoffs(week), [
    '🎟️ Playoff picture:',
    '✅ Clinched a playoff spot: A, B',
    '❌ Eliminated: F',
    '',
    'Week 14:',
    '• Win and take the 1 seed and a bye: A, B',
    '• Win and in: C',
    '• Needs help to get in: D, E', // level with C at 8-6 if C loses
  ]);
  assert.deepEqual(recapSections.playoffs({ ...week, playoffs: { teams: 3, remaining: [] } }), []);
  // With two weeks left, winning both may be enough, so nobody is said to need help.
  const twoWeeks = recapSections.playoffs({ ...week, playoffs: { teams: 3, remaining: [week.playoffs.remaining[0], [['A', 'C'], ['B', 'D'], ['E', 'F']]] } });
  assert.ok(twoWeeks.some((l) => l.startsWith('• Still alive')) && !twoWeeks.some((l) => l.includes('Needs help')), twoWeeks.join('\n'));
});

test('playoff race counts ties: a team is out only if it misses in every win, loss and tie outcome', () => {
  const t = (key, wins, losses, ties = 0) => ({ key, name: key, wins, losses, ties, points: 0 });
  const standings = [t('C', 10, 2), t('D', 10, 2), t('A', 7, 4, 1), t('B', 7, 4, 1), t('M', 7, 5), t('G', 1, 11)];
  const r = race(standings, [[['A', 'B'], ['M', 'G'], ['C', 'D']]], 3);
  assert.equal(r.get('M').out, false); // M wins and A-B is a tie: A, B and M all on 8 wins
  assert.equal(r.get('G').out, true);
});

test('GroupMe parts split an oversized block at line breaks, and an oversized line by length, losing nothing', () => {
  const text = `${'x'.repeat(1500)}\n${'y'.repeat(10)}\n\nz`;
  const parts = groupmeParts(text);
  assert.deepEqual(parts, ['x'.repeat(1000), `${'x'.repeat(500)}\n${'y'.repeat(10)}\n\nz`]);
  assert.ok(parts.every((p) => [...p].length <= 1000));
});

test('bench mistake: the worst swap a manager could legally have made, flex slots included', () => {
  assert.ok(fits('RB', ['RB']) && fits('FLEX', ['TE']) && fits('W/R/T', ['WR', 'RB']) && fits('SUPER_FLEX', ['QB']));
  assert.ok(!fits('FLEX', ['QB']) && !fits('W/R', ['TE']) && !fits('K', ['DEF']) && !fits(undefined, ['RB']));
  const p = (name, team, points, slot, pos) => ({ name, team, points, slot, pos: [pos] });
  const starters = [p('Slow Back', 'Alpha', 4, 'RB', 'RB'), p('Flex End', 'Alpha', 2, 'FLEX', 'TE'), p('Passer', 'Alpha', 1, 'QB', 'QB'), p('Quiet Catcher', 'Bravo', 3, 'WR', 'WR')];
  const bench = [
    p('Spare Passer', 'Alpha', 30, 'BN', 'QB'), // 29 over Passer, but not eligible for the flex
    p('Spare Catcher', 'Alpha', 20, 'BN', 'WR'), // only the flex takes him: 18 lost
    p('Spare Back', 'Bravo', 40, 'BN', 'RB'), // Bravo has no slot for a back
  ];
  assert.deepEqual(recapSections.bench({ starters, bench }), ['🪑 Biggest bench mistake: Alpha sat Spare Passer (30.00) for Passer (1.00), 29.00 points lost']);
  assert.deepEqual(recapSections.bench({ starters, bench: bench.slice(1) }), ['🪑 Biggest bench mistake: Alpha sat Spare Catcher (20.00) for Flex End (2.00), 18.00 points lost']);
  // Nobody left points: every bench player scored less, or there is no bench data at all.
  assert.deepEqual(recapSections.bench({ starters, bench: [p('Spare Back', 'Alpha', 2, 'BN', 'RB')] }), []); // level with the flex, so nothing lost
  assert.deepEqual(recapSections.bench({ starters }), []);
});

test('best pickup: the highest-scoring starter his own team added that week', () => {
  const starters = [{ id: '1', name: 'A', team: 'Alpha', points: 9 }, { id: '2', name: 'B', team: 'Bravo', points: 22.5 }, { id: '3', name: 'C', team: 'Bravo', points: 30 }, { id: '4', name: 'D', team: 'Alpha', points: 40 }];
  const adds = [{ id: '1', team: 'Alpha' }, { id: '2', team: 'Bravo' }, { id: '4', team: 'Bravo' }]; // 4 was added by Bravo but started for Alpha
  assert.deepEqual(recapSections.pickup({ starters, adds }), ['🛒 Best pickup of the week: B, 22.50 for Bravo']);
  assert.deepEqual(recapSections.pickup({ starters, adds: [{ id: '9', team: 'Alpha' }] }), []);
  assert.deepEqual(recapSections.pickup({ starters }), []);
});

test('a Sleeper week carries lineup slots, the bench and the pickups, and the recap shows them', () => {
  const pool = { ...players, 4: { full_name: 'Bench Back', position: 'RB', team: 'DAL', fantasy_positions: ['RB'] }, 5: { full_name: 'Hurt Back', position: 'RB', team: 'NYG' } };
  const matchups = [
    { roster_id: 1, matchup_id: 1, points: 20, starters: ['2', '0', '1'], players: ['1', '2', '4', '5'], players_points: { 1: 5, 2: 15, 4: 18, 5: 50 } },
    { roster_id: 2, matchup_id: 1, points: 10, starters: ['3'], players: ['3'], players_points: { 3: 10 } },
  ];
  const txs = [{ type: 'waiver', status: 'complete', adds: { 2: 1 } }, { type: 'waiver', status: 'failed', adds: { 3: 2 } }, { type: 'trade', status: 'complete', adds: { 1: 1 } }];
  const week = sleeperWeek(7, matchups, names, pool, [{ roster_id: 1, reserve: ['5'] }], ['WR', 'QB', 'FLEX', 'BN', 'BN'], txs);
  assert.deepEqual(week.starters.map((s) => [s.id, s.slot]), [['2', 'WR'], ['1', 'FLEX'], ['3', 'WR']]); // the empty QB slot keeps the flex in place
  assert.deepEqual(week.bench.map((s) => s.id), ['4']); // not the player on IR
  assert.deepEqual(week.adds, [{ id: '2', team: 'Alpha' }]);
  assert.match(weeklyRecap(week), /\n\n🪑 Biggest bench mistake: Alpha sat Bench Back \(RB, DAL\) \(18\.00\) for Bijan Robinson \(RB, ATL\) \(5\.00\), 13\.00 points lost\n🛒 Best pickup of the week: Puka Nacua \(WR, LAR\), 15\.00 for Alpha\n\n/);
});

test('a Yahoo trade alert lists what each side gets, picks included, accepted or vetoed', () => {
  const trade = { status: 'successful', teams: { a: 'Alpha', b: 'Bravo' },
    players: [{ name: 'Puka Nacua (WR, LAR)', to: 'a' }, { name: 'Bijan Robinson (RB, ATL)', to: 'b' }],
    picks: [{ round: 1, original: 'Bravo', to: 'a' }, { round: 3, original: 'Charlie', to: 'a' }] };
  assert.equal(yahooTradeText(trade), '🔄 **Trade**\n**Alpha** gets Puka Nacua (WR, LAR), Rd 1 pick (orig. Bravo), Rd 3 pick (orig. Charlie)\n**Bravo** gets Bijan Robinson (RB, ATL)');
  assert.equal(yahooTradeText({ ...trade, status: 'vetoed', players: [trade.players[0]], picks: [{ round: 2, original: 'Bravo', to: 'b' }] }),
    '🚫 **Trade vetoed**\n**Alpha** was to get Puka Nacua (WR, LAR)\n**Bravo** was to get Rd 2 pick');
});

test('playoff bracket: round 1 preview with byes, results with the next round, then the champion', () => {
  const t = (key, seed) => ({ key, name: key, wins: 0, losses: 0, ties: 0, points: 0, seed });
  const standings = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((k, i) => t(k, i + 1)); // G missed the playoffs
  const g = (a, ap, b, bp, winner) => ({ winner, teams: [{ key: a, name: a, points: ap }, { key: b, name: b, points: bp }] });
  const r1 = { week: 15, games: [g('F', 0, 'C', 0), g('D', 0, 'E', 0)] };
  const playoffs = (rounds) => ({ teams: 6, remaining: [], start: 15, end: 17, rounds });
  assert.deepEqual(recapSections.bracket({ week: 14, standings, playoffs: playoffs([r1]) }), [
    '🏈 ROUND 1 · WEEK 15 🏈', '(3) C', '🆚 (6) F', '', '(4) D', '🆚 (5) E', '', '😴 Bye: (1) A, (2) B',
  ]);
  const r1done = { week: 15, games: [g('F', 101.5, 'C', 99, 'F'), g('D', 120, 'E', 80, 'D')] };
  const r2 = { week: 16, games: [g('A', 0, 'F', 0), g('B', 0, 'D', 0)] }; // reseeded
  assert.deepEqual(recapSections.bracket({ week: 15, standings, playoffs: playoffs([r1done, r2]) }), [
    '🏆 ROUND 1 RESULTS 🏆', '✅ (6) F: 101.50', '❌ (3) C: 99.00', '', '✅ (4) D: 120.00', '❌ (5) E: 80.00',
    '', '🏈 SEMIFINALS · WEEK 16 🏈', '(1) A', '🆚 (6) F', '', '(2) B', '🆚 (4) D',
  ]);
  const r2done = { week: 16, games: [g('A', 90, 'F', 95, 'F'), g('B', 110, 'D', 100, 'B')] };
  const r3 = { week: 17, games: [g('B', 130, 'F', 130.5, 'F'), g('A', 100, 'D', 90, 'A')] }; // A vs D: 3rd place game
  assert.deepEqual(recapSections.bracket({ week: 17, standings, playoffs: playoffs([r1done, r2done, r3]) }), [
    '🏆 CHAMPIONSHIP RESULT 🏆', '👑 (6) F: 130.50', '❌ (2) B: 130.00', '', '👑👑 LEAGUE CHAMPION 👑👑', 'F',
  ]);
  assert.deepEqual(recapSections.bracket({ week: 10, standings, playoffs: playoffs([]) }), []);
  assert.deepEqual(recapSections.bracket({ week: 14, standings }), []); // Sleeper: no bracket
  // No seeds from Yahoo: no results heading with nothing under it.
  assert.deepEqual(recapSections.bracket({ week: 16, standings: standings.map((s) => ({ ...s, seed: null })), playoffs: playoffs([r1done, r2done]) }), []);
});

test('playoff finish: the losers of each round drop out as a group, placement games are ignored, and the champion is last alive', () => {
  const g = (winner, a, b) => ({ winner, teams: [{ key: a, points: 0 }, { key: b, points: 0 }] });
  const keys = ['A', 'B', 'C', 'D', 'E', 'F'];
  const r1 = [g('F', 'C', 'F'), g('E', 'D', 'E')]; // A and B have byes
  const r2 = [g('A', 'A', 'F'), g('E', 'B', 'E'), g('C', 'C', 'D'), g(null, 'X', 'Y')]; // C-D: 5th place game; X-Y: consolation
  const r3 = [g('E', 'A', 'E'), g('F', 'B', 'F')]; // final and 3rd place game
  const show = (w) => playoffFinish(keys, w).map(({ lo, hi, keys: k, alive }) => `${lo}-${hi}:${k.join('')}${alive ? '*' : ''}`);
  assert.deepEqual(show([]), ['1-6:ABCDEF*']);
  assert.deepEqual(show([r1]), ['1-4:ABEF*', '5-6:CD']);
  assert.deepEqual(show([r1, r2]), ['1-2:AE*', '3-4:FB', '5-6:CD']);
  assert.deepEqual(show([r1, r2, r3]), ['1-1:E', '2-2:A', '3-4:FB', '5-6:CD']);
  // a game without a winner (not final yet, or tied) holds the whole round
  assert.deepEqual(show([[g(null, 'C', 'F'), g('E', 'D', 'E')]]), ['1-6:ABCDEF*']);
  // and every round after it, so a later placement game can't count
  assert.deepEqual(show([[g(null, 'C', 'F'), g('E', 'D', 'E')], r2]), ['1-6:ABCDEF*']);
});
