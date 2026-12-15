import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatten, recapWeek, yahooBracket, yahooPicks, yahooStandings, yahooAdds, yahooTrades, unseenTrades } from '../src/yahoo.js';

test('yahooStandings reads records and points, in rank order', () => {
  const team = (name, rank, wins, losses, pf) => ({ team: { team_key: name, name, team_standings: { rank, playoff_seed: rank, outcome_totals: { wins, losses, ties: 0 }, points_for: pf } } });
  assert.deepEqual(yahooStandings({ teams: [team('B', '2', '8', '5', '1400.5'), team('A', 1, '9', '4', '1500.12')] }), [
    { key: 'A', name: 'A', wins: 9, losses: 4, ties: 0, points: 1500.12, seed: 1 },
    { key: 'B', name: 'B', wins: 8, losses: 5, ties: 0, points: 1400.5, seed: 2 },
  ]);
});

test('the Yahoo recap covers last week, and the final week once the season is over', () => {
  assert.equal(recapWeek({ start_week: '1', current_week: '9', end_week: '17', is_finished: 0 }), 8);
  assert.equal(recapWeek({ start_week: '1', current_week: '1', end_week: '17' }), null); // nothing finished yet
  assert.equal(recapWeek({ start_week: '1', current_week: '17', end_week: '17', is_finished: 1 }), 17);
});

test("flatten turns Yahoo's wrappers into plain objects and arrays", () => {
  assert.deepEqual(flatten([]), []);
  assert.deepEqual(flatten({ count: 0 }), []);
  assert.deepEqual(flatten([{ a: 1 }, { b: '2' }, []]), { a: 1, b: '2' });
  assert.deepEqual(flatten({ '0': { x: 1 }, '1': { y: 2 }, count: 2 }), [{ x: 1 }, { y: 2 }]);
  assert.deepEqual(flatten({ league: [{ name: 'L' }, { '0': { week: '3' } }] }), { league: { name: 'L', week: '3' } });
  assert.equal(flatten(null), null);
});

test('yahooPicks follows each traded pick to its last owner', () => {
  const pick = (round, original, from, to) => ({ pick: [{ source_team_key: from }, { destination_team_key: to }, { original_team_key: original }, { round: String(round) }] });
  const trade = (timestamp, ...picks) => ({ transaction: [{ timestamp: String(timestamp), picks }, {}] });
  const content = { league: [{}, { transactions: {
    '0': trade(30, pick(4, 'a', 'b', 'a')), // newest first: a buys its own 4th back
    '1': trade(20, pick(1, 'a', 'b', 'c')),
    '2': trade(10, pick(1, 'a', 'a', 'b'), pick(4, 'a', 'a', 'b'), pick(2, 'b', 'b', 'a')),
    '3': { transaction: [{ timestamp: '5' }, {}] }, // players only
    count: 4,
  } }] };
  assert.deepEqual(yahooPicks(content), [{ round: 1, original: 'a', owner: 'c' }, { round: 2, original: 'b', owner: 'a' }]);
  assert.deepEqual(yahooPicks({ league: [{}, { transactions: [] }] }), []);
});

// Trimmed from the shapes Yahoo's Fantasy API returns for a league's transactions.
const moved = (key, full, data) => ({ player: [[{ player_key: key }, { name: { full } }, { editorial_team_abbr: 'Det' }, { display_position: 'RB' }], { transaction_data: data }] });

test('yahooAdds keeps waiver and free-agent pickups from the week on, with the team that made them', () => {
  const tx = (timestamp, status, ...players) => ({ transaction: [{ type: 'add/drop', status, timestamp: String(timestamp) }, { players: { ...players, count: players.length } }] });
  const add = (key, team, source_type = 'waivers') => moved(key, key, [{ type: 'add', source_type, destination_type: 'team', destination_team_key: team }]);
  const drop = (key, team) => moved(key, key, { type: 'drop', source_type: 'team', source_team_key: team, destination_type: 'waivers' });
  const { transactions } = flatten({ transactions: {
    '0': tx(2000, 'successful', add('p1', 't1'), drop('p2', 't1')),
    '1': tx(1500, 'successful', add('p3', 't2', 'freeagents')),
    '2': tx(1500, 'failed', add('p4', 't2')),
    '3': tx(1500, 'successful', add('p5', 't1', 'team')), // not a pickup
    '4': tx(999, 'successful', add('p6', 't2')), // the week before
    count: 5,
  } });
  assert.deepEqual(yahooAdds(transactions, { t1: 'Alpha', t2: 'Bravo' }, 1000 * 1000), [{ id: 'p1', team: 'Alpha' }, { id: 'p3', team: 'Bravo' }]);
  assert.deepEqual(yahooAdds(transactions, {}, NaN), []); // no week start known
  assert.deepEqual(yahooAdds(flatten({ transactions: [] }).transactions, {}, 0), []);
});

test('yahooTrades reads both teams, every player and every pick', () => {
  const pick = (round, from, to, name) => ({ pick: [{ source_team_key: from }, { destination_team_key: to }, { original_team_key: 'x' }, { original_team_name: name }, { round: String(round) }] });
  const to = (team) => [{ type: 'trade', source_team_key: 'x', destination_team_key: team }];
  const content = { league: [{}, { transactions: {
    '0': { transaction: [
      { transaction_key: '461.l.1.tr.2', type: 'trade', status: 'successful', timestamp: '20', trader_team_key: 'a', tradee_team_key: 'b', trader_team_name: 'Alpha', tradee_team_name: 'Bravo', picks: [pick(1, 'b', 'a', 'Bravo'), pick(3, 'b', 'a', 'Charlie')] },
      { players: { '0': moved('p1', 'Jahmyr Gibbs', to('b')), '1': moved('p2', 'David Montgomery', to('a')), count: 2 } },
    ] },
    '1': { transaction: [{ transaction_key: '461.l.1.tr.1', type: 'trade', status: 'vetoed', timestamp: '10', trader_team_key: 'a', tradee_team_key: 'c', trader_team_name: 'Alpha', tradee_team_name: 'Charlie' }, { players: { '0': moved('p1', 'Jahmyr Gibbs', to('c')), count: 1 } }] },
    count: 2,
  } }] };
  assert.deepEqual(yahooTrades(content), [
    { key: '461.l.1.tr.2', status: 'successful', timestamp: 20, teams: { a: 'Alpha', b: 'Bravo' },
      players: [{ name: 'Jahmyr Gibbs (RB, DET)', to: 'b' }, { name: 'David Montgomery (RB, DET)', to: 'a' }],
      picks: [{ round: 1, original: 'Bravo', to: 'a' }, { round: 3, original: 'Charlie', to: 'a' }] },
    { key: '461.l.1.tr.1', status: 'vetoed', timestamp: 10, teams: { a: 'Alpha', c: 'Charlie' }, players: [{ name: 'Jahmyr Gibbs (RB, DET)', to: 'c' }], picks: [] },
  ]);
  assert.deepEqual(yahooTrades({ league: [{}, { transactions: [] }] }), []);
});

test('unseenTrades posts accepted and vetoed trades once, oldest first, and nothing on the first run', () => {
  const trades = [{ key: 'c', status: 'vetoed', timestamp: 30 }, { key: 'b', status: 'successful', timestamp: 20 }, { key: 'p', status: 'proposed', timestamp: 25 }, { key: 'a', status: 'successful', timestamp: 10 }];
  assert.deepEqual(unseenTrades(trades, undefined), { post: [], seen: ['a', 'b', 'c'] }); // first run: remember, don't post
  assert.deepEqual(unseenTrades(trades, []).post.map((t) => t.key), ['a', 'b', 'c']);
  assert.deepEqual(unseenTrades(trades, ['a']), { post: [trades[1], trades[0]], seen: ['a', 'b', 'c'] });
  assert.deepEqual(unseenTrades(trades, ['a', 'b', 'c']).post, []);
  assert.equal(unseenTrades(trades, Array.from({ length: 1000 }, (_, i) => `old${i}`)).seen.length, 1000); // capped like the other saved ids
  assert.throws(() => yahooTrades({ error: 'busy' })); // an odd reply is an error, not an empty league
});

test('yahooBracket keeps playoff games, not consolation or regular-season ones', () => {
  const m = (is_playoffs, is_consolation, winner_team_key) => ({ matchup: { is_playoffs, is_consolation, winner_team_key, teams: [{ team: { team_key: 'A', name: 'A', team_points: { total: '1' } } }, { team: { team_key: 'B', name: 'B', team_points: { total: '2' } } }] } });
  assert.deepEqual(yahooBracket({ matchups: [m('1', '0', 'B'), m('1', '1'), m('0', '0')] }), [
    { winner: 'B', teams: [{ key: 'A', name: 'A', points: 1 }, { key: 'B', name: 'B', points: 2 }] },
  ]);
});
