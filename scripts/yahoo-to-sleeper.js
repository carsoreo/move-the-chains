// Prints what the commissioner has to change by hand in Sleeper (COMMISH -> Roster And Draft Picks) so it matches
// Yahoo's current rosters and lineups. Read-only: posts and changes nothing.
// Run: node --env-file=.env scripts/yahoo-to-sleeper.js [--map yahooTeamId=sleeperRosterId,...]
import { yget } from '../src/yahoo.js';
import { get, getPlayers } from '../src/sleeper.js';
import { teamName } from '../src/format.js';
import { yahooPlayers, transferPlan } from '../src/transfer.js';

const YAHOO_LEAGUE = process.env.YAHOO_LEAGUE_ID;
if (!YAHOO_LEAGUE) throw new Error('YAHOO_LEAGUE_ID is not set.');
const SLEEPER_LEAGUE = process.env.LEAGUE_ID;
if (!SLEEPER_LEAGUE) throw new Error('LEAGUE_ID (the Sleeper league) is not set.');
// --map 3=7,4=2: Yahoo team number = Sleeper roster id, for teams the names don't match.
const pairs = process.argv.includes('--map') ? (process.argv[process.argv.indexOf('--map') + 1] ?? '').split(',').map((pair) => pair.split('=')) : [];
if (pairs.some(([y, s]) => !/^\d+$/.test(y) || !/^\d+$/.test(s ?? '')) || new Set(pairs.map(([, s]) => s)).size < pairs.length)
  throw new Error('--map takes yahooTeamId=sleeperRosterId pairs, like 3=7,4=2, each Sleeper roster once.');
const overrides = Object.fromEntries(pairs.map(([y, s]) => [y, Number(s)]));

const { game } = await yget('game/nfl');
const key = `${game.game_key}.l.${YAHOO_LEAGUE}`;
const week = (await yget(`league/${key}`)).league.current_week;
// Every team comes from the league's team list: the scoreboard leaves out teams on a playoff bye.
const yahooTeams = (await yget(`league/${key}/teams`)).league.teams.map(({ team }) => team);
const yahoo = [];
for (const t of yahooTeams) {
  const { team } = await yget(`team/${t.team_key}/roster;week=${week}`);
  yahoo.push({ id: t.team_key.split('.t.')[1], name: t.name, manager: [t.managers].flat()[0]?.manager?.nickname, players: yahooPlayers(team.roster) });
}

const [league, users, rosters, players] = await Promise.all([
  get(`/league/${SLEEPER_LEAGUE}`), get(`/league/${SLEEPER_LEAGUE}/users`), get(`/league/${SLEEPER_LEAGUE}/rosters`), getPlayers(),
]);
const usersById = Object.fromEntries(users.map((u) => [u.user_id, u]));
const names = Object.fromEntries(rosters.map((r) => [r.roster_id, teamName(r, usersById)]));
const labels = Object.fromEntries(rosters.map((r) => [r.roster_id, [names[r.roster_id], usersById[r.owner_id]?.display_name]]));
console.log(`Yahoo league ${YAHOO_LEAGUE}, week ${week} -> Sleeper "${league.name}"\n`);
console.log(transferPlan(yahoo, { rosters, rosterPositions: league.roster_positions, players, names, labels }, overrides));
