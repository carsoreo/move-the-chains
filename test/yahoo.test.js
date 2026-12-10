import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flatten, recapWeek, yahooPicks, yahooStandings } from '../src/yahoo.js';

test('yahooStandings reads records and points, in rank order', () => {
  const team = (name, rank, wins, losses, pf) => ({ team: { team_key: name, name, team_standings: { rank, outcome_totals: { wins, losses, ties: 0 }, points_for: pf } } });
  assert.deepEqual(yahooStandings({ teams: [team('B', '2', '8', '5', '1400.5'), team('A', 1, '9', '4', '1500.12')] }), [
    { key: 'A', name: 'A', wins: 9, losses: 4, ties: 0, points: 1500.12 },
    { key: 'B', name: 'B', wins: 8, losses: 5, ties: 0, points: 1400.5 },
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
