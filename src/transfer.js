// Works out what the commissioner has to change by hand in Sleeper (it has no write API) so its rosters match Yahoo's.
import { nameKey, playerName } from './format.js';

// Yahoo and Sleeper spell some NFL team abbreviations differently; these map to Sleeper's.
const NFL_TEAM = { JAC: 'JAX', WSH: 'WAS', LA: 'LAR', STL: 'LAR', OAK: 'LV', SD: 'LAC' };
export const nflTeam = (abbr) => NFL_TEAM[(abbr ?? '').toUpperCase()] ?? (abbr ?? '').toUpperCase();

// Yahoo's flex slot names, as Sleeper names them. IR counts as bench: the Sleeper league has no IR slots.
const SLOT = { 'W/R/T': 'FLEX', 'W/R': 'WRRB_FLEX', 'W/T': 'REC_FLEX', 'Q/W/R/T': 'SUPER_FLEX', IR: 'BN' };
export const sleeperSlot = (slot) => SLOT[slot] ?? slot;

const list = (x) => (Array.isArray(x) ? x : []);
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

// A flattened Yahoo team roster → [{ name, position, team, slot }].
export const yahooPlayers = (roster) => list(roster?.players).map(({ player: p }) => ({
  name: p.name.full, position: p.display_position, team: nflTeam(p.editorial_team_abbr), slot: sleeperSlot(p.selected_position?.position),
}));

// nameKey → Sleeper ids. Defenses are skipped: their id is the team abbreviation.
export function playerIndex(players) {
  const index = {};
  for (const [id, p] of Object.entries(players)) if (p.full_name && p.position !== 'DEF') (index[nameKey(p.full_name, p.position)] ??= []).push(id);
  return index;
}

// The Sleeper id for a Yahoo player, or null when there's no match, or several and the NFL team doesn't settle it.
export function matchPlayer(p, players, index) {
  if (p.position === 'DEF') return players[p.team] ? p.team : null;
  for (const pos of String(p.position).split(',')) { // Yahoo lists dual-position players as "WR,TE"
    let ids = index[nameKey(p.name, pos)] ?? [];
    if (ids.length > 1) ids = ids.filter((id) => nflTeam(players[id].team) === p.team);
    if (ids.length === 1) return ids[0];
  }
  return null;
}

// { yahooTeamId: sleeperRosterId }: overrides first, then the largest roster overlap, then a matching
// manager or team name (a fresh Sleeper league has no players in common yet).
export function mapTeams(yahoo, rosters, labels = {}, overrides = {}) {
  const map = { ...overrides };
  const taken = (rid) => Object.values(map).includes(rid);
  const pairs = yahoo.flatMap((t) => rosters.map((r) => [t.id, r.roster_id, t.ids.filter((id) => list(r.players).includes(id)).length]));
  for (const [y, rid, n] of pairs.sort((a, b) => b[2] - a[2])) if (n && !(y in map) && !taken(rid)) map[y] = rid;
  for (const t of yahoo) {
    if (t.id in map) continue;
    const names = [t.name, t.manager].map(norm).filter(Boolean);
    const r = rosters.find((r) => !taken(r.roster_id) && list(labels[r.roster_id]).some((l) => names.includes(norm(l))));
    if (r) map[t.id] = r.roster_id;
  }
  return map;
}

// Starters by Sleeper slot type, e.g. { RB: ['a', 'b'], FLEX: ['c'] }, sorted so order within a slot type doesn't count.
function bySlot(pairs) {
  const out = {};
  for (const [slot, id] of pairs) if (slot !== 'BN') (out[slot] ??= []).push(id);
  for (const ids of Object.values(out)) ids.sort();
  return out;
}

// yahoo: [{ id, name, manager, players: yahooPlayers(…) }]. sleeper: { rosters, rosterPositions, players,
// names: { rosterId: team name }, labels: { rosterId: [names a Yahoo team or manager could match] } }.
export function transferPlan(yahoo, { rosters, rosterPositions, players, names, labels = {} }, overrides = {}) {
  const index = playerIndex(players);
  const teams = yahoo.map((t) => {
    const ps = t.players.map((p) => ({ ...p, id: matchPlayer(p, players, index) }));
    return { ...t, ps, ids: ps.filter((p) => p.id).map((p) => p.id) };
  });
  const map = mapTeams(teams, rosters, labels, overrides);
  const rosterOf = {};
  for (const r of rosters) for (const id of list(r.players)) rosterOf[id] = r.roster_id;
  const wanted = {};
  for (const t of teams) if (t.id in map) for (const id of t.ids) wanted[id] = map[t.id];
  const pname = (id) => (id === '0' ? 'empty' : playerName(players, id));
  const lines = ['Team mapping (Yahoo team -> Sleeper roster); override with --map yahooTeamId=sleeperRosterId,...'];

  for (const t of teams) {
    const r = rosters.find((r) => r.roster_id === map[t.id]);
    lines.push(r ? `  ${t.id} ${t.name} -> ${r.roster_id} ${names[r.roster_id]} (${t.ids.filter((id) => list(r.players).includes(id)).length} players in common)`
      : `  ${t.id} ${t.name} -> no Sleeper roster found, pass --map`);
  }
  const spare = rosters.filter((r) => !Object.values(map).includes(r.roster_id));
  if (spare.length) lines.push(`Sleeper rosters not in Yahoo, left alone: ${spare.map((r) => `${r.roster_id} ${names[r.roster_id]}`).join(', ')}`);

  for (const t of teams) {
    const r = rosters.find((r) => r.roster_id === map[t.id]);
    if (!r) continue;
    const have = list(r.players);
    const unmatched = t.ps.filter((p) => !p.id);
    const drops = have.filter((id) => !t.ids.includes(id) && !(id in wanted)); // players wanted elsewhere show up as moves there
    const adds = t.ids.filter((id) => !have.includes(id) && !(id in rosterOf));
    const moves = t.ids.filter((id) => !have.includes(id) && id in rosterOf);
    const want = bySlot(t.ps.filter((p) => p.id).map((p) => [p.slot, p.id]));
    const now = bySlot(rosterPositions.filter((s) => s !== 'BN').map((s, i) => [s, r.starters?.[i] ?? '0']));
    const lineup = [...new Set([...Object.keys(want), ...Object.keys(now)])]
      .filter((s) => String(want[s] ?? []) !== String((now[s] ?? []).filter((id) => id !== '0')))
      .map((s) => `  ${s}: ${(want[s] ?? []).map(pname).join(', ') || 'nobody'} (now ${(now[s] ?? []).map(pname).join(', ') || 'nobody'})`);

    lines.push('', `== ${t.name} (Yahoo) -> ${names[r.roster_id]} (Sleeper roster ${r.roster_id}) ==`);
    const section = (title, ids, fmt = pname) => ids.length && lines.push(title, ...ids.map((x) => `  ${fmt(x)}`));
    section('Not matched to a Sleeper player, handle by hand:', unmatched, (p) => `${p.name} (${p.position}, ${p.team})`);
    section('Drop:', drops);
    section('Add:', adds);
    section('Move from another Sleeper team:', moves, (id) => `${pname(id)}, from ${names[rosterOf[id]]}`);
    if (lineup.length) lines.push('Starters:', ...lineup);
    const n = drops.length + adds.length + moves.length + lineup.length;
    lines.push(n || unmatched.length ? `Summary: ${drops.length} drop, ${adds.length} add, ${moves.length} move, ${lineup.length} starter slot change, ${unmatched.length} unmatched.` : 'In sync.');
  }
  return lines.join('\n');
}
