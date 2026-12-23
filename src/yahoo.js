// Yahoo Fantasy API. Needs YAHOO_CLIENT_ID and YAHOO_CLIENT_SECRET (from developer.yahoo.com/apps) and
// YAHOO_REFRESH_TOKEN (from `npm run yahoo-auth`).
export const REDIRECT_URI = 'https://localhost:8080';
export const TOKEN_URL = 'https://api.login.yahoo.com/oauth2/get_token';

export const basicAuth = () =>
  `Basic ${Buffer.from(`${process.env.YAHOO_CLIENT_ID}:${process.env.YAHOO_CLIENT_SECRET}`).toString('base64')}`;

let token; // { value, expires }

async function accessToken() {
  if (token && Date.now() < token.expires) return token.value;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: basicAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: process.env.YAHOO_REFRESH_TOKEN, redirect_uri: REDIRECT_URI }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Yahoo token refresh: HTTP ${res.status}`);
  const json = await res.json();
  // shortcut: assumes Yahoo keeps handing back the same refresh token (it does today); persist json.refresh_token if that changes.
  token = { value: json.access_token, expires: Date.now() + (json.expires_in - 60) * 1000 };
  return token.value;
}

// Yahoo's reply as it comes. Only for the few places flatten() loses something, like a trade's list of picks.
export async function yraw(path) {
  const res = await fetch(`https://fantasysports.yahooapis.com/fantasy/v2/${path}?format=json`, {
    headers: { Authorization: `Bearer ${await accessToken()}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 401) token = undefined; // expired early: the next request signs in again
  if (!res.ok) throw new Error(`Yahoo ${path}: HTTP ${res.status}`);
  return (await res.json()).fantasy_content;
}

export const yget = async (path) => flatten(await yraw(path));

// Yahoo's JSON wraps everything in arrays of one-key objects and {"0": …, "count": n} maps.
// This turns those into plain objects and arrays.
export function flatten(x) {
  if (Array.isArray(x)) {
    if (!x.length) return [];
    return Object.assign({}, ...x.map(flatten).filter((v) => v && typeof v === 'object' && !Array.isArray(v)));
  }
  if (!x || typeof x !== 'object') return x;
  if ('count' in x) return Object.keys(x).filter((k) => /^\d+$/.test(k)).map((k) => flatten(x[k]));
  const out = {};
  for (const [k, v] of Object.entries(x)) {
    if (/^\d+$/.test(k)) Object.assign(out, flatten(v));
    else out[k] = flatten(v);
  }
  return out;
}

const list = (x) => (Array.isArray(x) ? x : []);

export function yahooGames(scoreboard) {
  return list(scoreboard.matchups).map(({ matchup }) =>
    list(matchup.teams).map(({ team }) => ({ key: team.team_key, name: team.name, points: Number(team.team_points?.total ?? 0) })));
}

// A playoff week's games, consolation games left out: [{ winner (team key, once decided), teams: yahooGames' pair }].
export function yahooBracket(scoreboard) {
  const games = yahooGames(scoreboard);
  return list(scoreboard.matchups).map(({ matchup: m }, i) => ({ m, teams: games[i] }))
    .filter(({ m }) => Number(m.is_playoffs) === 1 && Number(m.is_consolation) !== 1)
    .map(({ m, teams }) => ({ winner: m.winner_team_key, teams }));
}

const playerName = (p) => `${p.name.full} (${p.display_position}, ${(p.editorial_team_abbr ?? 'FA').toUpperCase()})`;

// A team's week: every player with the slot he was in and the positions he can play. flatten() keeps only the
// last of eligible_positions, so `pos` comes from display_position ("WR,RB").
const lineup = (roster, teamName) => list(roster.players).map(({ player: p }) => ({
  id: p.player_key,
  name: playerName(p),
  team: teamName,
  points: Number(p.player_points?.total ?? 0),
  slot: p.selected_position?.position,
  pos: (p.display_position ?? '').split(','),
}));
export const yahooStarters = (roster, teamName) => lineup(roster, teamName).filter((p) => !/^(BN|IR)/.test(p.slot)); // IR, IR+
export const yahooBench = (roster, teamName) => lineup(roster, teamName).filter((p) => p.slot === 'BN');

// Waiver and free-agent pickups from `since` (ms) on: [{ id, team }], from `league/{key}/transactions;types=add,drop` (a swap is one "add/drop" transaction).
// `names` is team key -> name.
export function yahooAdds(transactions, names, since) {
  return list(transactions).map(({ transaction }) => transaction)
    .filter((t) => t.status === 'successful' && t.timestamp * 1000 >= since)
    .flatMap((t) => list(t.players).map(({ player }) => ({ ...player.transaction_data, id: player.player_key })))
    .filter((d) => d.type === 'add' && ['waivers', 'freeagents'].includes(d.source_type))
    .map((d) => ({ id: d.id, team: names[d.destination_team_key] }));
}

export function yahooStandings(standings) {
  return list(standings.teams)
    .map(({ team }) => ({ team, s: team.team_standings ?? {} }))
    .toSorted((a, b) => Number(a.s.rank) - Number(b.s.rank))
    .map(({ team, s }) => ({
      key: team.team_key,
      name: team.name,
      wins: Number(s.outcome_totals?.wins ?? 0),
      losses: Number(s.outcome_totals?.losses ?? 0),
      ties: Number(s.outcome_totals?.ties ?? 0),
      points: Number(s.points_for ?? 0),
      seed: Number(s.playoff_seed) || null, // the regular-season finish, which stays put through the playoffs
    }));
}

// Draft picks that now belong to another team: [{ round, original, owner }] (team keys), from the raw reply of
// `league/{key}/transactions;type=trade`. Yahoo only knows next year's draft.
export function yahooPicks(content) {
  const txs = content.league?.[1]?.transactions ?? {};
  const owner = new Map();
  const trades = Object.keys(txs).filter((k) => /^\d+$/.test(k)).map((k) => txs[k].transaction?.[0] ?? {});
  for (const t of trades.toSorted((a, b) => a.timestamp - b.timestamp)) {
    for (const p of t.picks ?? []) {
      const { round, original_team_key: original, destination_team_key: to } = flatten(p.pick);
      owner.set(`${original} ${round}`, { round: Number(round), original, owner: to });
    }
  }
  return [...owner.values()].filter((p) => p.owner !== p.original).toSorted((a, b) => a.round - b.round);
}

// Trades as [{ key, status, timestamp, teams: { teamKey: name }, players: [{ name, to }], picks: [{ round, original, to }] }]
// (`to` is a team key, `original` a team name), from the raw reply of `league/{key}/transactions;types=trade`.
export function yahooTrades(content) {
  if (!content.league?.[1]) throw new Error('Yahoo sent no transaction list'); // an odd reply must not look like a league with no trades
  const txs = content.league[1].transactions ?? {};
  return Object.keys(txs).filter((k) => /^\d+$/.test(k)).map((k) => txs[k].transaction ?? []).map(([t = {}, body = {}]) => ({
    key: t.transaction_key,
    status: t.status,
    timestamp: Number(t.timestamp),
    teams: { [t.trader_team_key]: t.trader_team_name, [t.tradee_team_key]: t.tradee_team_name },
    players: list(flatten(body).players).map(({ player: p }) => ({ name: playerName(p), to: p.transaction_data?.destination_team_key })),
    picks: (t.picks ?? []).map((p) => flatten(p.pick)).map((p) => ({ round: Number(p.round), original: p.original_team_name, to: p.destination_team_key })),
  }));
}

// The accepted and vetoed trades not posted yet, oldest first, and the keys to remember. `seen` is undefined on
// the first run, when the league's history is remembered instead of posted.
export function unseenTrades(trades, seen) {
  const fresh = trades.filter((t) => ['successful', 'vetoed'].includes(t.status) && !seen?.includes(t.key)).toSorted((a, b) => a.timestamp - b.timestamp);
  return { post: seen ? fresh : [], seen: [...(seen ?? []), ...fresh.map((t) => t.key)].slice(-1000) };
}

// The week to recap: the last finished one. Once the season is over, current_week stops at the final week, so
// the final week itself counts as finished.
export function recapWeek(league) {
  const week = Number(league.is_finished) ? Number(league.end_week) : Number(league.current_week) - 1;
  return week >= Number(league.start_week) ? week : null;
}

let game; // { at, key }: the season's game key, which only changes once a year
export async function yahooLeagueKey(leagueId) {
  if (!game || Date.now() - game.at > 24 * 60 * 60 * 1000) game = { at: Date.now(), key: (await yget('game/nfl')).game.game_key };
  return `${game.key}.l.${leagueId}`;
}

// The last finished week of a Yahoo league: every matchup's score, every starter's and bench player's points, and the week's pickups.
// `done` is the id of the last recap posted: a week that matches it returns null without reading the rest.
export async function getYahooWeek(leagueId, done) {
  const key = await yahooLeagueKey(leagueId);
  const { league } = await yget(`league/${key}`);
  const week = recapWeek(league);
  const id = `yahoo-${league.season}-${week}`;
  if (week == null || id === done) return null;
  const { scoreboard } = (await yget(`league/${key}/scoreboard;week=${week}`)).league;
  const games = yahooGames(scoreboard);
  const starters = [];
  const bench = [];
  for (const t of games.flat()) {
    const { team } = await yget(`team/${t.key}/roster;week=${week}/players/stats;type=week;week=${week}`);
    starters.push(...yahooStarters(team.roster, t.name));
    bench.push(...yahooBench(team.roster, t.name));
  }
  // A pickup counts for the week from the day it starts (week_start, "2026-11-03"); with no date there are none.
  const adds = yahooAdds((await yget(`league/${key}/transactions;types=add,drop`)).league.transactions,
    Object.fromEntries(games.flat().map((t) => [t.key, t.name])), Date.parse(list(scoreboard.matchups)[0]?.matchup.week_start));
  // Yahoo only has the standings as they are now, which is the recap week's as long as the recap runs before the next games.
  const standings = yahooStandings((await yget(`league/${key}/standings`)).league.standings);
  // The playoff picture needs how many teams get in and the regular-season games still to play.
  const { settings } = (await yget(`league/${key}/settings`)).league;
  const remaining = [];
  for (let w = week + 1; w < (Number(settings?.playoff_start_week) || 0); w++) {
    const { scoreboard } = (await yget(`league/${key}/scoreboard;week=${w}`)).league;
    remaining.push(yahooGames(scoreboard).filter((g) => g.length === 2).map((g) => g.map((t) => t.key)));
  }
  // The bracket: every playoff round played so far, and next week's if it's a playoff week.
  const start = Number(settings?.playoff_start_week) || 0, end = Number(league.end_week);
  const rounds = [];
  for (let w = start; start && w <= Math.min(week + 1, end); w++) {
    rounds.push({ week: w, games: yahooBracket(w === week ? scoreboard : (await yget(`league/${key}/scoreboard;week=${w}`)).league.scoreboard) });
  }
  const playoffs = { teams: Number(settings?.num_playoff_teams) || 0, remaining, start, end, rounds };
  return { id, leagueKey: key, week, games, starters, bench, adds, standings, playoffs };
}
