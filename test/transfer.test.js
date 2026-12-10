import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nflTeam, sleeperSlot, yahooPlayers, playerIndex, matchPlayer, mapTeams, transferPlan } from '../src/transfer.js';

const players = {
  1: { full_name: 'Marvin Harrison', position: 'WR', team: 'ARI' },
  2: { full_name: "Ja'Marr Chase", position: 'WR', team: 'CIN' },
  3: { full_name: 'Josh Allen', position: 'QB', team: 'BUF' },
  4: { full_name: 'Josh Allen', position: 'QB', team: null }, // a retired namesake
  5: { full_name: 'Travis Etienne', position: 'RB', team: 'JAX' },
  6: { full_name: 'Puka Nacua', position: 'WR', team: 'LAR' },
  7: { full_name: 'Bijan Robinson', position: 'RB', team: 'ATL' },
  WAS: { first_name: 'Washington', last_name: 'Commanders', position: 'DEF', team: 'WAS' },
};
const index = playerIndex(players);
const yp = (name, position, team, slot = 'BN') => ({ name, position, team: nflTeam(team), slot: sleeperSlot(slot) });

test('Yahoo team abbreviations become Sleeper ones', () => {
  assert.deepEqual(['Jax', 'WSH', 'LA', 'Buf', undefined].map(nflTeam), ['JAX', 'WAS', 'LAR', 'BUF', '']);
});

test('Yahoo rosters keep name, position, NFL team and slot, with flex and IR in Sleeper terms', () => {
  const roster = { players: [
    { player: { name: { full: 'Puka Nacua' }, display_position: 'WR', editorial_team_abbr: 'LA', selected_position: { position: 'W/R/T' } } },
    { player: { name: { full: 'Washington' }, display_position: 'DEF', editorial_team_abbr: 'Was', selected_position: { position: 'IR' } } },
  ] };
  assert.deepEqual(yahooPlayers(roster), [
    { name: 'Puka Nacua', position: 'WR', team: 'LAR', slot: 'FLEX' },
    { name: 'Washington', position: 'DEF', team: 'WAS', slot: 'BN' },
  ]);
  assert.deepEqual(yahooPlayers({}), []);
});

test('players match by name and position despite suffixes, punctuation and team spellings', () => {
  const match = (...a) => matchPlayer(yp(...a), players, index);
  assert.equal(match('Marvin Harrison Jr.', 'WR', 'Ari'), '1');
  assert.equal(match('JaMarr Chase', 'WR', 'Cin'), '2');
  assert.equal(match('Josh Allen', 'QB', 'Buf'), '3'); // the NFL team breaks the tie
  assert.equal(match('Travis Etienne Jr.', 'RB', 'Jac'), '5');
  assert.equal(match('Puka Nacua', 'TE,WR', 'LA'), '6'); // dual position: tries each
  assert.equal(match('Washington', 'DEF', 'WSH'), 'WAS');
  assert.equal(match('Gabe Davis', 'WR', 'Jax'), null);
  assert.equal(match('Josh Allen', 'QB', 'NYJ'), null); // ambiguous, not guessed
  assert.equal(match('Nowhere', 'DEF', 'XYZ'), null);
});

test('Yahoo teams map to the Sleeper roster they overlap most, then by name, and overrides win', () => {
  const yahoo = [{ id: '1', name: 'A', ids: ['1', '2'] }, { id: '2', name: 'B', ids: ['2', '3'] }, { id: '3', name: 'Fresh', manager: 'Carl', ids: [] }];
  const rosters = [{ roster_id: 1, players: ['3'] }, { roster_id: 2, players: ['1', '2'] }, { roster_id: 3, players: [] }, { roster_id: 4 }];
  assert.deepEqual(mapTeams(yahoo, rosters, { 4: ['carl'] }), { 1: 2, 2: 1, 3: 4 });
  assert.deepEqual(mapTeams(yahoo, rosters, {}, { 1: 3 }), { 1: 3, 2: 1 });
});

test('the plan lists drops, adds, moves, starters and leaves extra Sleeper rosters alone', () => {
  const yahoo = [
    { id: '1', name: 'Yahoo One', players: [yp('Josh Allen', 'QB', 'Buf', 'QB'), yp('Bijan Robinson', 'RB', 'Atl', 'RB'), yp('Gabe Davis', 'WR', 'Jax')] },
    { id: '2', name: 'Yahoo Two', players: [yp("Ja'Marr Chase", 'WR', 'Cin', 'W/R/T'), yp('Washington', 'DEF', 'WSH', 'DEF')] },
    { id: '3', name: 'In Sync', players: [yp('Puka Nacua', 'WR', 'LA', 'BN')] },
  ];
  const sleeper = {
    rosterPositions: ['QB', 'RB', 'FLEX', 'DEF', 'BN'],
    players,
    names: { 1: 'One', 2: 'Two', 3: 'Dummy', 4: 'Empty', 5: 'Sync' },
    rosters: [
      { roster_id: 1, players: ['3', '1', '2'], starters: ['3', '1', '0', '0'] },
      { roster_id: 2, players: ['WAS'], starters: ['0', '0', '0', 'WAS'] },
      { roster_id: 3, players: ['7'] },
      { roster_id: 4, players: [] },
      { roster_id: 5, players: ['6'], starters: ['0', '0', '0', '0'] },
    ],
  };
  const out = transferPlan(yahoo, sleeper, {});
  assert.match(out, /1 Yahoo One -> 1 One \(1 players in common\)/);
  assert.match(out, /3 In Sync -> 5 Sync/);
  assert.match(out, /not in Yahoo, left alone: 3 Dummy, 4 Empty/);
  assert.match(out, /handle by hand:\n {2}Gabe Davis \(WR, JAX\)/);
  assert.match(out, /Drop:\n {2}Marvin Harrison \(WR, ARI\)\n/); // Chase isn't dropped: he moves to Two
  assert.match(out, /Move from another Sleeper team:\n {2}Bijan Robinson \(RB, ATL\), from Dummy/);
  assert.match(out, /RB: Bijan Robinson \(RB, ATL\) \(now Marvin Harrison \(WR, ARI\)\)/);
  assert.match(out, /Move from another Sleeper team:\n {2}Ja'Marr Chase \(WR, CIN\), from One/);
  assert.match(out, /FLEX: Ja'Marr Chase \(WR, CIN\) \(now empty\)/);
  assert.match(out, /Summary: 1 drop, 0 add, 1 move, 1 starter slot change, 1 unmatched\./);
  assert.match(out, /Summary: 0 drop, 0 add, 1 move, 1 starter slot change, 0 unmatched\./);
  assert.match(out, /Sync \(Sleeper roster 5\) ==\nIn sync\.$/);
  assert.doesNotMatch(out, /QB:/); // Josh Allen already starts at QB
});

test('an empty Sleeper roster gets every Yahoo player as an add', () => {
  const yahoo = [{ id: '1', name: 'Y', manager: 'empty', players: [yp('Puka Nacua', 'WR', 'LA', 'WR')] }];
  const out = transferPlan(yahoo, { rosterPositions: ['WR'], players, names: { 4: 'Empty' }, labels: { 4: ['Empty'] }, rosters: [{ roster_id: 4, players: null, starters: ['0'] }] });
  assert.match(out, /Add:\n {2}Puka Nacua \(WR, LAR\)/);
  assert.match(out, /WR: Puka Nacua \(WR, LAR\) \(now empty\)/);
  assert.match(out, /Summary: 0 drop, 1 add, 0 move, 1 starter slot change, 0 unmatched\./);
});
