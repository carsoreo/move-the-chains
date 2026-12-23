// Prints a recap without posting it anywhere.
// Usage: npm run recap                      the next one the bot would post: from Yahoo when YAHOO_LEAGUE_ID is set
//        npm run recap -- <week> [leagueId]  a week of a Sleeper league (default LEAGUE_ID)
import { get, getPlayers } from '../src/sleeper.js';
import { teamName, sleeperWeek } from '../src/format.js';
import { recap } from '../src/recap.js';
import { getYahooWeek } from '../src/yahoo.js';

const [weekArg, leagueArg] = process.argv.slice(2);
if (!weekArg && process.env.YAHOO_LEAGUE_ID) {
  const data = await getYahooWeek(process.env.YAHOO_LEAGUE_ID);
  console.log((data && await recap(data)) ?? 'No finished week yet.');
  process.exit();
}
const leagueId = leagueArg ?? process.env.LEAGUE_ID;
const week = Number(weekArg ?? (await get('/state/nfl')).week - 1);
if (!leagueId || !(week >= 1)) throw new Error('Usage: npm run recap -- [week] [leagueId]');

const [league, users, rosters, matchups, txs] = await Promise.all([
  get(`/league/${leagueId}`), get(`/league/${leagueId}/users`), get(`/league/${leagueId}/rosters`), get(`/league/${leagueId}/matchups/${week}`), get(`/league/${leagueId}/transactions/${week}`),
]);
const usersById = Object.fromEntries(users.map((u) => [u.user_id, u]));
const names = Object.fromEntries(rosters.map((r) => [r.roster_id, teamName(r, usersById)]));
console.log(`${league.name}, week ${week}\n`);
console.log(await recap(sleeperWeek(week, matchups, names, await getPlayers(), rosters, league.roster_positions, txs)) ?? 'No scores for this week yet.');
