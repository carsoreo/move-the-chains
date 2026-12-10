// Checks whether Yahoo has turned on Fantasy API access for this app, and if so dry-runs the recap (posts nothing).
// Run: node --env-file=.env scripts/yahoo-probe.js
import { getYahooWeek } from '../src/yahoo.js';
import { recap } from '../src/recap.js';

const LEAGUE = process.env.YAHOO_LEAGUE_ID;
if (!LEAGUE) throw new Error('YAHOO_LEAGUE_ID is not set.');
try {
  const week = await getYahooWeek(LEAGUE);
  if (!week) { console.log('LIVE: API works, but no finished week to recap yet.'); process.exit(0); }
  console.log(`LIVE: week ${week.week}, ${week.games.length} matchups, ${week.starters.length} starters.`);
  for (const g of week.games) console.log('  ' + g.map(t => `${t.name} ${t.points}`).join('  vs  '));
  // Parsing check: each team's starters should add up to its score.
  for (const t of week.games.flat()) {
    const mine = week.starters.filter((s) => s.team === t.name);
    const sum = mine.reduce((n, s) => n + s.points, 0);
    console.log(`\n${Math.abs(sum - t.points) < 0.01 ? 'OK ' : 'MISMATCH '}${t.name}: ${mine.length} starters, sum ${sum.toFixed(2)}, score ${t.points}`);
    for (const s of mine) console.log(`  ${s.points.toFixed(2).padStart(6)}  ${s.name}`);
  }
  const text = (await recap(week)) ?? 'No scores for this week yet.';
  console.log(`\n--- recap (not posted, ${[...text].length} of GroupMe's 1000 characters) ---\n${text}`);
} catch (e) {
  console.log(String(e.message).includes('403') ? `BLOCKED: ${e.message} (Yahoo hasn't enabled access yet)` : `ERROR: ${e.message}`);
  process.exit(1);
}
