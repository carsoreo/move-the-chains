// Checks your setup before you start the bot, and changes nothing: `npm run check`.
import { PermissionsBitField, PermissionFlagsBits as P } from 'discord.js';
import { get } from '../src/sleeper.js';
import { getFeed, PLAYER_FEED, HEADLINE_FEED } from '../src/news.js';
import { yahooLeagueKey, yget } from '../src/yahoo.js';

const env = process.env;
const NEEDS = { 'View Channels': P.ViewChannel, 'Send Messages': P.SendMessages, 'Embed Links': P.EmbedLinks, 'Read Message History': P.ReadMessageHistory, 'Manage Channels': P.ManageChannels, 'Manage Roles': P.ManageRoles };
const invite = (id) => `https://discord.com/oauth2/authorize?client_id=${id}&scope=bot+applications.commands&permissions=${Object.values(NEEDS).reduce((a, b) => a | b)}`;

let problems = 0;
const ok = (m) => console.log(`  ok       ${m}`);
const skip = (m) => console.log(`  skipped  ${m}`);
const bad = (m, fix) => { problems++; console.log(`  PROBLEM  ${m}${fix ? `\n           ${fix}` : ''}`); };
const discord = async (path) => {
  const res = await fetch(`https://discord.com/api/v10${path}`, { headers: { Authorization: `Bot ${env.DISCORD_TOKEN}` }, signal: AbortSignal.timeout(20_000) });
  return res.ok ? res.json() : { failed: res.status };
};

console.log('\nDiscord');
if (!env.DISCORD_TOKEN || env.DISCORD_TOKEN === 'your-bot-token') bad('DISCORD_TOKEN is not set', 'README, "Create the Discord bot".');
else {
  const me = await discord('/users/@me');
  if (me.failed) bad(`Discord refused the token (HTTP ${me.failed})`, 'Reset it on the Bot tab at discord.com/developers/applications and paste the new one into .env.');
  else {
    ok(`Signed in as ${me.username}`);
    const guild = env.GUILD_ID && await discord(`/guilds/${env.GUILD_ID}`);
    if (!guild || guild.failed) bad(`The bot is not in the server GUILD_ID points to (${env.GUILD_ID || 'not set'})`, `Check the ID, then invite the bot: ${invite(me.id)}`);
    else {
      ok(`In the server "${guild.name}"`);
      const member = await discord(`/guilds/${env.GUILD_ID}/members/${me.id}`);
      const mine = guild.roles.filter((r) => r.id === guild.id || member.roles?.includes(r.id));
      const perms = new PermissionsBitField(mine.reduce((a, r) => a | BigInt(r.permissions), 0n));
      const missing = Object.entries(NEEDS).filter(([, bit]) => !perms.has(bit)).map(([n]) => n);
      if (missing.length) bad(`Missing permissions: ${missing.join(', ')}`, `Invite the bot again to add them (nothing is lost): ${invite(me.id)}`);
      else ok('Has every permission it needs');
      const top = Math.max(...mine.map((r) => r.position));
      const above = guild.roles.filter((r) => ['manager', 'commissioner'].includes(r.name.toLowerCase()) && r.position >= top).map((r) => r.name);
      if (above.length) bad(`The bot's role is below ${above.join(' and ')}, so it can't hand ${above.length > 1 ? 'them' : 'it'} out`, 'Server Settings, Roles: drag the bot\'s role above.');
    }
  }
}

console.log('\nSleeper');
try {
  if (!env.LEAGUE_ID) throw new Error('LEAGUE_ID is not set');
  const league = await get(`/league/${env.LEAGUE_ID}`);
  if (!league) throw new Error(`No league with the ID ${env.LEAGUE_ID}`);
  ok(`League "${league.name}", ${league.season} season, ${league.total_rosters} teams`);
} catch (err) { bad(err.message, 'LEAGUE_ID is the number in sleeper.com/leagues/<number>. It changes every season.'); }

console.log('\nNews feeds');
const headlines = env.HEADLINES_FEED === 'off' ? null : env.HEADLINES_FEED || HEADLINE_FEED;
for (const [name, url] of [['Player news', PLAYER_FEED], ['NFL headlines', headlines]]) {
  if (!url) { skip(`${name}: turned off`); continue; }
  try { ok(`${name}: ${(await getFeed(url)).items.length} items from ${new URL(url).host}`); } catch (err) { bad(`${name}: ${err.message}`, 'Some feeds refuse certain hosting providers. The bot keeps trying either way.'); }
}

console.log('\nGroupMe');
if (!env.GROUPME_BOT_ID) skip('GROUPME_BOT_ID is not set, so nothing goes to GroupMe');
else if (!/^[\da-f]{20,}$/i.test(env.GROUPME_BOT_ID)) bad("GROUPME_BOT_ID doesn't look like a bot ID", 'Copy the Bot ID from dev.groupme.com/bots, not the group ID.');
else ok('GROUPME_BOT_ID is set. It can only be tested by posting, so this did not');

console.log('\nYahoo');
if (!env.YAHOO_LEAGUE_ID) skip('YAHOO_LEAGUE_ID is not set, so recaps come from Sleeper');
else try { ok(`League "${(await yget(`league/${await yahooLeagueKey(env.YAHOO_LEAGUE_ID)}`)).league.name}"`); } catch (err) { bad(err.message, 'README, "Yahoo leagues". If the sign-in expired, run npm run yahoo-auth again.'); }

console.log(problems ? `\n${problems} problem${problems > 1 ? 's' : ''} to fix.\n` : '\nReady. Start the bot with: npm start\n');
process.exitCode = problems ? 1 : 0;
