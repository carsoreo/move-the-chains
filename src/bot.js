import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { ActivityType, Client, GatewayIntentBits, ChannelType, Events, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { get, getPlayers, writeAtomic } from './sleeper.js';
import { teamName, playerName, nameKey, describeTransaction, tradeBlockText, sleeperWeek, sleeperRecapWeek, playerUpdateText, headlineText, injuryText, trendingText, welcomeText, groupmeParts, yahooTradeText, card, split, md, COLORS } from './format.js';
import { getYahooWeek, yraw, yahooLeagueKey, yahooTrades, unseenTrades } from './yahoo.js';
import { getFeed, unseenItems, rosteredByName, splitTitle, PLAYER_FEED, HEADLINE_FEED } from './news.js';
import { ALERTS, alertsMenu, alertsButton, pingsFor } from './alerts.js';
import { every } from './loop.js';
import { recap } from './recap.js';

for (const key of ['DISCORD_TOKEN', 'GUILD_ID', 'LEAGUE_ID']) {
  if (!process.env[key]) throw new Error(`Missing ${key} in .env (see .env.example)`);
}
const { DISCORD_TOKEN, GUILD_ID, LEAGUE_ID, YAHOO_LEAGUE_ID, GROUPME_BOT_ID, SITE_URL } = process.env;
// HEADLINES_FEED: any RSS feed for #nfl-headlines, or "off" to go without that channel.
const HEADLINES = process.env.HEADLINES_FEED === 'off' ? null : process.env.HEADLINES_FEED || HEADLINE_FEED;

const MINUTE = 60 * 1000;
const STATE_FILE = 'data/state.json';
fs.mkdirSync('data', { recursive: true });
const state = {
  channels: { teams: {} }, // Discord channel ids: category, transactions, tradeBlock, news, headlines, recap, teams[rosterId].{category,moves,news}
  owners: {}, // rosterId -> Sleeper owner_id, to spot people joining
  links: {}, // Discord user id -> rosterId
  sleeperIds: {}, // Discord user id -> the Sleeper user id they linked
  alerts: {}, // Discord user id -> what pings them (see alerts.js)
  feeds: {}, // feed URL -> item ids already seen
  blocks: {}, // rosterId -> [{ id, asking }]
  blockMsgs: {}, // rosterId -> message id in #trade-block
  injuries: {}, // playerId -> last seen injury_status
  ...(fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {}),
};
for (const old of ['seenNews', 'newsPlayers']) delete state[old]; // from the ESPN news feed, used before 2.5
const save = () => writeAtomic(STATE_FILE, JSON.stringify(state, null, 2));

let league = { rosters: [], names: {}, ownerOf: {}, usersById: {} };
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
client.on(Events.Error, (err) => console.error('Discord:', err)); // without a listener, a dropped connection would end the process

// Posts a card() or a plain text. Embeds after the first go out as their own messages, since Discord caps a message's
// embeds at 6000 characters together. Without the Embed Links permission their text goes in plain messages instead.
async function send(channelId, message) {
  const ch = client.channels.cache.get(channelId);
  if (!ch) return null;
  const m = typeof message === 'string' ? { content: message, embeds: [], allowedMentions: { parse: [] } } : message;
  if (m.embeds.length && !ch.permissionsFor(client.user)?.has(PermissionFlagsBits.EmbedLinks)) {
    const text = [m.content, ...m.embeds.flatMap((e) => [e.description, e.url && `<${e.url}>`])].filter(Boolean).join('\n');
    let first;
    for (const part of split(text, 2000)) { const msg = await ch.send({ content: part, allowedMentions: m.allowedMentions }); first ??= msg; }
    return first;
  }
  const msg = await ch.send({ ...m, embeds: m.embeds.slice(0, 1) });
  for (const embed of m.embeds.slice(1)) await ch.send({ embeds: [embed], allowedMentions: { parse: [] } });
  return msg;
}

// For news and moves: one post that fails is logged, and the ones after it still go out.
const post = (channelId, message) => send(channelId, message).catch((err) => console.error(`Could not post in ${client.channels.cache.get(channelId)?.name}: ${err.message}`));

// Posts to GroupMe when GROUPME_BOT_ID is set, from part `from` on. `onPart` hears how many parts are out after each.
// It throws only when GroupMe surely didn't take a part. A reply that never came may still have been posted, so that
// part counts as sent: a missing part is better than the whole group getting it twice.
const NEVER_SENT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']; // no connection was made
async function groupme(text, from = 0, onPart = () => {}) {
  const parts = groupmeParts(text);
  for (let i = from; i < parts.length; i++) {
    if (i > from) await sleep(1500); // GroupMe can show posts sent at once out of order
    let res;
    try {
      res = await fetch('https://api.groupme.com/v3/bots/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bot_id: GROUPME_BOT_ID, text: parts[i] }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      if (NEVER_SENT.includes(err.cause?.code)) throw new Error(`GroupMe can't be reached: ${err.cause.code}`);
      console.error(`GroupMe didn't answer, so part ${i + 1} may be missing: ${err.message}`);
    }
    if (res && !res.ok) throw new Error(`GroupMe: HTTP ${res.status}`);
    onPart(i + 1);
  }
}

// While Discord has an outage the server shows up with no channels, and the bot would build them all again.
const mustBeUp = (guild) => { if (!guild.available && !guild.channels.cache.size) throw new Error('Discord says the server is unavailable right now'); };

async function ensureChannels(guild) {
  const c = state.channels;
  c.teams ??= {};
  // Creates the channel if it's missing, otherwise keeps its name, topic and category in sync
  // (a team renamed, or an open team got claimed).
  async function sync(id, name, opts) {
    const ch = id && guild.channels.cache.get(id);
    if (!ch) return (await guild.channels.create({ name, ...opts })).id;
    if (ch.name !== name) await ch.setName(name);
    if (opts.topic && ch.topic !== opts.topic) await ch.setTopic(opts.topic);
    if (opts.parent && ch.parentId !== opts.parent) await ch.setParent(opts.parent, { lockPermissions: false }); // syncing perms would need Manage Roles
    return id;
  }
  const category = { type: ChannelType.GuildCategory };
  c.category = await sync(c.category, 'League', category);
  c.welcome = await sync(c.welcome, 'welcome', { parent: c.category, position: 0, topic: 'Start here: how to set up your team' });
  c.transactions = await sync(c.transactions, 'transactions', { parent: c.category, topic: 'Every trade, waiver claim and pickup in the league' });
  c.tradeBlock = await sync(c.tradeBlock, 'trade-block', { parent: c.category, topic: 'Who is available. Use /tradeblock to add your own players' });
  c.news = await sync(c.news, 'all-player-news', { parent: c.category, topic: 'News and injury updates for every rostered player' });
  if (HEADLINES) c.headlines = await sync(c.headlines, 'nfl-headlines', { parent: c.category, topic: 'League-wide NFL news' });
  c.recap = await sync(c.recap, 'weekly-recap', { parent: c.category, topic: "Each week's recap, once its games are final" });
  for (const r of league.rosters) {
    const t = (c.teams[r.roster_id] ??= { moves: c.team?.[r.roster_id] }); // reuse the old single team channel
    t.category = await sync(t.category, league.names[r.roster_id].replace(/\s+/g, ' ').trim().slice(0, 100), category);
    t.moves = await sync(t.moves, 'team-moves', { parent: t.category, topic: "This team's trades, waivers and pickups" });
    t.news = await sync(t.news, 'player-news', { parent: t.category, topic: "News and injury updates for this team's players" });
    save(); // per team, so a failure partway can't orphan channels on the next run
  }
  delete c.team;
  save();
}

let blockQueue = Promise.resolve(); // one at a time, so two quick changes can't leave two messages behind
const postTradeBlock = (rid) => (blockQueue = blockQueue.catch(() => {}).then(() => writeTradeBlock(rid)));
async function writeTradeBlock(rid) {
  const ch = client.channels.cache.get(state.channels.tradeBlock);
  const message = card(tradeBlockText(league.names[rid], state.blocks[rid] ?? [], await getPlayers()), { color: COLORS.trade });
  if (state.blockMsgs[rid]) await ch.messages.delete(state.blockMsgs[rid]).catch(() => {});
  const msg = await send(ch.id, message);
  state.blockMsgs[rid] = msg.id;
  save();
}

const POWERS = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageWebhooks', 'ManageThreads', 'ManageNicknames', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MuteMembers', 'MoveMembers', 'ViewAuditLog'];
let roles = {}; // the server's Commissioner and Manager roles, found by name or made on first run

async function ensureRoles(guild) {
  const me = await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return console.log('Roles: off until the bot has the Manage Roles permission');
  // #welcome is read-only: members can read and react, only the bot posts.
  const welcome = guild.channels.cache.get(state.channels.welcome);
  try {
    await welcome?.permissionOverwrites.edit(me, { SendMessages: true });
    await welcome?.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false, SendMessagesInThreads: false, CreatePublicThreads: false, CreatePrivateThreads: false });
  } catch (err) { console.error(`#welcome could not be made read-only: ${err.message}`); } // a bot can only set permissions it has itself
  // New roles carry no permissions; what they may do is up to the server's owner.
  const role = async (name, color) => guild.roles.cache.find((r) => r.name.toLowerCase() === name.toLowerCase())
    ?? await guild.roles.create({ name, color, permissions: [], reason: 'Used by /link' });
  const [commissioner, manager] = [await role('Commissioner', 0xf1c40f), await role('Manager', 0x3498db)];
  // /link takes anyone's word for their Sleeper name, so it must not hand out a role with power over the server.
  const power = POWERS.filter((p) => manager.permissions.has(PermissionFlagsBits[p]));
  if (power.length) console.error(`Roles: Manager can ${power.join(', ')}, so /link won't hand it out. Give it by hand, or take those permissions off the role.`);
  roles = { commissioner: commissioner.id, manager: power.length ? null : manager.id };
  for (const discordId of Object.keys(state.links)) await syncRoles(guild, discordId);
}

// Linked members get Manager. The Sleeper commissioner also gets Commissioner, but only if they already manage the
// Discord server: /link takes anyone's word for their Sleeper name, so it can't be what hands out authority.
// shortcut: roles are only ever added, so someone who leaves the league keeps theirs until removed by hand.
async function syncRoles(guild, discordId) {
  const roster = league.rosters.find((r) => r.roster_id === state.links[discordId]);
  const member = roster && (roles.manager || roles.commissioner) && (await guild.members.fetch(discordId).catch(() => null));
  if (!member) return;
  const want = [roles.manager];
  if (league.usersById[roster.owner_id]?.is_owner && member.permissions.has(PermissionFlagsBits.ManageGuild)) want.push(roles.commissioner);
  const missing = want.filter((id) => id && !member.roles.cache.has(id));
  if (missing.length) await member.roles.add(missing, 'Linked to a Sleeper team').catch((err) => console.error(`Roles: ${err.message}. Is the bot's role above Manager and Commissioner?`));
}

// One message in #welcome with setup steps and the alerts button, edited in place when it changes.
async function postWelcome() {
  const message = { content: welcomeText((await get(`/league/${LEAGUE_ID}`)).name, state.channels, SITE_URL), components: [alertsButton(SITE_URL).toJSON()], allowedMentions: { parse: [] } };
  const now = JSON.stringify(message);
  if (state.welcomeText === now) return;
  const ch = client.channels.cache.get(state.channels.welcome);
  const old = state.welcomeMsg && (await ch.messages.fetch(state.welcomeMsg).catch(() => null));
  const msg = old ? await old.edit(message) : await ch.send(message);
  state.welcomeMsg = msg.id;
  state.welcomeText = now;
  save();
}

async function refreshLeague(guild) {
  mustBeUp(guild);
  const [users, rosters] = await Promise.all([get(`/league/${LEAGUE_ID}/users`), get(`/league/${LEAGUE_ID}/rosters`)]);
  const usersById = Object.fromEntries(users.map((u) => [u.user_id, u]));
  const ownerOf = {};
  for (const r of rosters) for (const p of r.players ?? []) ownerOf[p] = r.roster_id;
  league = { rosters, usersById, ownerOf, names: Object.fromEntries(rosters.map((r) => [r.roster_id, teamName(r, usersById)])) };
  await ensureChannels(guild);

  for (const r of rosters) {
    const rid = r.roster_id;
    if (rid in state.owners && !state.owners[rid] && r.owner_id) {
      await post(state.channels.teams[rid].moves, `👋 **${md(usersById[r.owner_id]?.display_name)}** joined the league and claimed this team!`);
    }
    state.owners[rid] = r.owner_id ?? null;
    // Players traded or dropped come off the block automatically.
    const block = state.blocks[rid] ?? [];
    const kept = block.filter((e) => ownerOf[e.id] === rid);
    if (kept.length !== block.length) {
      state.blocks[rid] = kept;
      await postTradeBlock(rid);
    }
  }
  save();
}

async function pollTransactions() {
  const round = Math.max(1, (await get('/state/nfl')).leg ?? 1);
  const rounds = round > 1 ? [round - 1, round] : [round];
  const txs = (await Promise.all(rounds.map((r) => get(`/league/${LEAGUE_ID}/transactions/${r}`)))).flat();
  const players = await getPlayers();
  // First run: remember existing history instead of posting it. Decided only once everything above has loaded.
  const first = !state.seenTx, firstAlert = !state.alertedTrades;
  state.seenTx ??= [];
  state.alertedTrades ??= [];
  const seen = new Set(state.seenTx);
  for (const tx of txs.sort((a, b) => a.status_updated - b.status_updated)) {
    // GroupMe only hears that a trade exists, the moment it shows up; players post the details themselves.
    // With a Yahoo league set, that is the real league and the Sleeper one is only being set up, so it stays quiet.
    if (tx.type === 'trade' && tx.status !== 'failed' && !state.alertedTrades.includes(tx.transaction_id)) {
      state.alertedTrades.push(tx.transaction_id);
      save(); // before posting, here and below: a crash partway must not post anything twice
      if (!firstAlert && GROUPME_BOT_ID && !YAHOO_LEAGUE_ID) await groupme('🚨🚨 A NEW TRADE IS PENDING 🚨🚨').catch((err) => console.error(`Trade alert: ${err.message}`));
    }
    if (tx.status !== 'complete' || seen.has(tx.transaction_id)) continue;
    state.seenTx.push(tx.transaction_id);
    if (first) continue;
    save();
    const text = describeTransaction(tx, players, league.names), color = COLORS[tx.type];
    await post(state.channels.transactions, card(text, { color, at: tx.status_updated, ping: tx.type === 'trade' ? pingsFor(state, 'trades') : [] }));
    for (const rid of tx.roster_ids) await post(state.channels.teams[rid]?.moves, card(text, { color, at: tx.status_updated }));
  }
  // Only the last two weeks are ever fetched, so older ids can go.
  state.seenTx = state.seenTx.slice(-1000);
  state.alertedTrades = state.alertedTrades.slice(-1000);
  save();
}

// Yahoo trades, once the league accepts or vetoes one. Yahoo's teams aren't Sleeper rosters, so only #transactions hears.
async function pollYahooTrades() {
  const key = await yahooLeagueKey(YAHOO_LEAGUE_ID);
  // A different league starts over, so its history is remembered and not posted.
  const { post: fresh, seen } = unseenTrades(yahooTrades(await yraw(`league/${key}/transactions;types=trade`)), state.yahooTradesLeague === key ? state.seenYahooTrades : undefined);
  // Remembered before sending, like pollTransactions: a failed send loses that alert and never repeats one.
  Object.assign(state, { seenYahooTrades: seen, yahooTradesLeague: key });
  save();
  for (const t of fresh) await post(state.channels.transactions, card(yahooTradeText(t), { color: COLORS.trade, at: t.timestamp * 1000, ping: pingsFor(state, 'trades') }));
}

// Once a week's games are final, post its recap to GroupMe and #weekly-recap.
// Reads the Yahoo league while YAHOO_LEAGUE_ID is set, otherwise the Sleeper league.
async function postWeeklyRecap() {
  let data;
  if (YAHOO_LEAGUE_ID) {
    data = await getYahooWeek(YAHOO_LEAGUE_ID, state.recap);
  } else {
    const nfl = await get('/state/nfl');
    const week = sleeperRecapWeek(nfl), id = `sleeper-${nfl.season}-${week}`;
    if (week == null || state.recap === id) return;
    const [matchups, { roster_positions }, txs] = await Promise.all([`/matchups/${week}`, '', `/transactions/${week}`].map((p) => get(`/league/${LEAGUE_ID}${p}`)));
    data = { id, ...sleeperWeek(week, matchups, league.names, await getPlayers(), league.rosters, roster_positions, txs) };
  }
  if (!data) return;
  // Each place is ticked off on its own, so if one is down the other still gets the recap, and gets it once.
  const sent = state.recapSent?.id === data.id ? state.recapSent : (state.recapSent = { id: data.id, text: await recap(data) });
  const { text } = sent; // kept, so a later try sends the same parts
  const failed = [];
  if (text && !sent.discord) {
    const [title, ...rest] = text.split('\n');
    try {
      await send(state.channels.recap, card(`${title}\n${md(rest.join('\n'))}`, { color: COLORS.recap, ping: pingsFor(state, 'recap') }));
      sent.discord = true;
      save();
    } catch (err) { failed.push(`Discord: ${err.message}`); }
  }
  if (text && GROUPME_BOT_ID) {
    try { await groupme(text, sent.groupme ?? 0, (n) => { sent.groupme = n; save(); }); } catch (err) { failed.push(err.message); }
  }
  if (failed.length) throw new Error(`Weekly recap not posted everywhere, trying again later (${failed.join('; ')})`);
  state.recap = data.id;
  delete state.recapSent;
  save();
}

const thumb = (pid) => `https://sleepercdn.com/content/nfl/players/thumb/${pid}.jpg`;

// News about rostered players: to their team's #player-news and to #all-player-news.
async function pollPlayerNews() {
  const { items, wait } = await getFeed(PLAYER_FEED);
  const players = await getPlayers(); // before anything is marked as seen, so news isn't lost while Sleeper is down
  const { post: fresh, seen } = unseenItems(items, state.feeds[PLAYER_FEED]);
  state.feeds[PLAYER_FEED] = seen; // remembered before posting: a failed post loses that item and never repeats one
  save();
  const { ownerOf, names } = league; // as it is now: it's replaced every minute, also while this is posting
  const byName = rosteredByName(Object.keys(ownerOf), players);
  for (const item of fresh) {
    const parts = splitTitle(item.title), pid = parts && byName.get(nameKey(parts.name));
    if (!pid) continue; // not on a team in this league
    const rid = ownerOf[pid];
    const text = playerUpdateText({ name: playerName(players, pid), headline: parts.headline, text: item.text });
    const look = { color: COLORS.news, thumb: thumb(pid), url: item.link, link: 'Read on RotoWire', at: item.at };
    const mine = pingsFor(state, 'players', rid);
    await post(state.channels.teams[rid]?.news, card(text, { ...look, footer: 'RotoWire', ping: mine }));
    await post(state.channels.news, card(text, { ...look, footer: `${names[rid]} · RotoWire`, ping: pingsFor(state, 'news').filter((id) => !mine.includes(id)) }));
  }
  return wait;
}

async function pollHeadlines() {
  const { items, wait } = await getFeed(HEADLINES);
  const { post: fresh, seen } = unseenItems(items, state.feeds[HEADLINES]);
  state.feeds[HEADLINES] = seen;
  save();
  const source = new URL(HEADLINES).host.replace(/^www\./, '');
  for (const item of fresh) {
    await post(state.channels.headlines, card(headlineText(item), { color: COLORS.news, url: item.link, link: 'Read the story', footer: source, at: item.at, ping: pingsFor(state, 'headlines') }));
  }
  return wait;
}

// Injury status changes, one post per channel.
// shortcut: they only show up when Sleeper's daily player list refreshes; the player news usually has them hours sooner.
async function pollInjuries() {
  const players = await getPlayers();
  const changes = [], { ownerOf, names } = league;
  for (const [pid, rid] of Object.entries(ownerOf)) {
    const to = players[pid]?.injury_status ?? null, from = state.injuries[pid];
    if (pid in state.injuries && from !== to) changes.push({ rid, name: playerName(players, pid), from, to });
    state.injuries[pid] = to;
  }
  save();
  if (!changes.length) return;
  const pinged = new Set(); // already told in their team's channel
  for (const [rid, own] of Map.groupBy(changes, (c) => c.rid)) {
    const mine = pingsFor(state, 'players', rid);
    mine.forEach((id) => pinged.add(id));
    await post(state.channels.teams[rid]?.news, card(injuryText(own), { color: COLORS.injury, ping: mine }));
  }
  await post(state.channels.news, card(injuryText(changes.map((c) => ({ ...c, name: `${c.name} · ${names[c.rid]}` }))), { color: COLORS.injury, ping: pingsFor(state, 'news').filter((id) => !pinged.has(id)) }));
}

const commands = [
  new SlashCommandBuilder().setName('help').setDescription('What this bot does and every command'),
  new SlashCommandBuilder().setName('alerts').setDescription('Choose what pings you'),
  new SlashCommandBuilder().setName('trending').setDescription('The most-added players on Sleeper who are still free in this league'),
  new SlashCommandBuilder()
    .setName('link')
    .setDescription('Link your Discord account to your Sleeper team')
    .addStringOption((o) => o.setName('sleeper_username').setDescription('Your Sleeper username').setRequired(true)),
  new SlashCommandBuilder()
    .setName('unlink')
    .setDescription('Unlink a Discord account from its team')
    .addUserOption((o) => o.setName('member').setDescription('Someone else (needs Manage Server); leave empty for yourself')),
  new SlashCommandBuilder()
    .setName('tradeblock')
    .setDescription('Manage your trade block')
    .addSubcommand((s) => s.setName('add').setDescription('Put a player on your trade block')
      .addStringOption((o) => o.setName('player').setDescription('Player on your roster').setRequired(true).setAutocomplete(true))
      .addStringOption((o) => o.setName('asking').setDescription('What you want back (optional)').setMaxLength(100)))
    .addSubcommand((s) => s.setName('remove').setDescription('Take a player off your trade block')
      .addStringOption((o) => o.setName('player').setDescription('Player on your block').setRequired(true).setAutocomplete(true)))
    .addSubcommand((s) => s.setName('clear').setDescription('Empty your trade block')),
];

const HELP = [
  '**Commands**',
  '`/link`: connect your Discord account to your Sleeper team',
  '`/unlink`: undo that',
  '`/alerts`: choose what pings you',
  '`/tradeblock add`, `remove`, `clear`: manage your trade block',
  '`/trending`: the most-added players who are still free in this league',
].join('\n');

async function handleCommand(i) {
  await i.deferReply({ flags: MessageFlags.Ephemeral }); // Discord gives up after 3 seconds; a slow Sleeper reply takes longer
  const reply = (message) => i.editReply(message);
  if (i.commandName === 'help') return reply(HELP);
  if (i.commandName === 'alerts') return reply(alertsMenu(state, i.user.id));
  if (i.commandName === 'trending') {
    return reply(card(trendingText(await get('/players/nfl/trending/add?lookback_hours=24&limit=50'), await getPlayers(), league.ownerOf), { color: COLORS.free_agent }));
  }
  if (i.commandName === 'unlink') {
    const who = i.options.getUser('member') ?? i.user;
    if (who.id !== i.user.id && !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return reply('Only someone who can manage the server can unlink other people.');
    if (!state.links[who.id]) return reply(`<@${who.id}> isn't linked to a team.`);
    delete state.links[who.id];
    delete state.sleeperIds[who.id];
    save();
    return reply(`Unlinked <@${who.id}>. Any roles stay until someone removes them.`);
  }
  if (i.commandName === 'link') {
    const username = i.options.getString('sleeper_username');
    const user = await get(`/user/${encodeURIComponent(username)}`);
    const roster = user && league.rosters.find((r) => r.owner_id === user.user_id || r.co_owners?.includes(user.user_id));
    if (!roster) return reply(`No team in this league belongs to Sleeper user ${md(username)}. Join the league on Sleeper first.`);
    // One Discord account per Sleeper account, so nobody can take over a team that's already claimed.
    const taken = Object.keys(state.links).find((id) => id !== i.user.id && (state.sleeperIds[id] ? state.sleeperIds[id] === user.user_id : state.links[id] === roster.roster_id));
    if (taken) return reply(`<@${taken}> is already linked to that Sleeper account. If that's wrong, someone who can manage the server can run \`/unlink\`.`);
    const isNew = state.links[i.user.id] !== roster.roster_id; // re-running /link for the same team doesn't ping again
    state.links[i.user.id] = roster.roster_id;
    state.sleeperIds[i.user.id] = user.user_id;
    save();
    await syncRoles(i.guild, i.user.id);
    const { moves, news } = state.channels.teams[roster.roster_id];
    const name = league.names[roster.roster_id];
    if (isNew) {
      await client.channels.cache.get(moves)?.send({
        content: `👋 <@${i.user.id}>, welcome to **${md(name)}**! This is your team's corner of the server:\n• <#${moves}>: your trades, waiver claims and pickups\n• <#${news}>: news and injury updates for your players`,
        components: [alertsButton().toJSON()],
        allowedMentions: { users: [i.user.id] },
      });
    }
    return reply(`Linked you to **${md(name)}**. Your channels: <#${moves}> and <#${news}>. Use \`/alerts\` to choose what pings you.`);
  }

  const rid = state.links[i.user.id];
  if (!rid) return reply('Run `/link` with your Sleeper username first.');
  const block = (state.blocks[rid] ??= []);
  const sub = i.options.getSubcommand();
  const pid = i.options.getString('player');
  const name = pid && playerName(await getPlayers(), pid);
  if (sub === 'add') {
    if (league.ownerOf[pid] !== rid) return reply("That player isn't on your roster.");
    const asking = i.options.getString('asking');
    const existing = block.find((e) => e.id === pid);
    if (existing) existing.asking = asking;
    else block.push({ id: pid, asking });
  } else if (sub === 'remove') {
    if (!block.some((e) => e.id === pid)) return reply("That player isn't on your trade block.");
    state.blocks[rid] = block.filter((e) => e.id !== pid);
  } else {
    state.blocks[rid] = [];
  }
  await postTradeBlock(rid);
  return reply(sub === 'clear' ? 'Trade block cleared.' : `${sub === 'add' ? 'Added' : 'Removed'} ${name}.`);
}

async function handleAutocomplete(i) {
  const rid = state.links[i.user.id];
  const players = await getPlayers();
  const ids = i.options.getSubcommand() === 'remove'
    ? (state.blocks[rid] ?? []).map((e) => e.id)
    : league.rosters.find((r) => r.roster_id === rid)?.players ?? [];
  const q = i.options.getFocused().toLowerCase();
  await i.respond(ids
    .map((id) => ({ name: playerName(players, id).slice(0, 100), value: id }))
    .filter((c) => c.name.toLowerCase().includes(q))
    .slice(0, 25));
}

client.on(Events.InteractionCreate, async (i) => {
  try {
    if (i.isAutocomplete()) await handleAutocomplete(i);
    else if (i.isChatInputCommand()) await handleCommand(i);
    else if (i.isButton() && i.customId === 'alerts-open') await i.reply({ ...alertsMenu(state, i.user.id), flags: MessageFlags.Ephemeral });
    else if (i.isStringSelectMenu() && i.customId === 'alerts') {
      const picked = i.values.filter((v) => v in ALERTS);
      if (picked.length) state.alerts[i.user.id] = picked;
      else delete state.alerts[i.user.id];
      save();
      await i.update(alertsMenu(state, i.user.id));
    }
  } catch (err) {
    console.error(err);
    const sorry = { content: 'Something went wrong, try again.', flags: MessageFlags.Ephemeral };
    if (i.isRepliable()) await (i.deferred ? i.editReply(sorry.content) : i.replied ? i.followUp(sorry) : i.reply(sorry)).catch(() => {});
  }
});

async function start() {
  const guild = await client.guilds.fetch(GUILD_ID);
  mustBeUp(guild);
  await guild.commands.set(commands.map((c) => c.toJSON()));
  await refreshLeague(guild);
  await ensureRoles(guild);
  await postWelcome();
  const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  client.user.setActivity('/help for commands', { type: ActivityType.Custom });
  console.log(`CO Fantasy Bot v${version}: logged in as ${client.user.tag}, tracking ${league.rosters.length} teams`);
  // Separate jobs, so one service being down doesn't hold up the others.
  every(MINUTE, 'Sleeper league', async () => { await refreshLeague(guild); await pollTransactions(); });
  if (YAHOO_LEAGUE_ID) every(2 * MINUTE, 'Yahoo trades', pollYahooTrades);
  every(15 * MINUTE, 'Weekly recap', postWeeklyRecap);
  every(5 * MINUTE, 'Player news', pollPlayerNews); // these two return their own wait, from the feed's cache time
  if (HEADLINES) every(5 * MINUTE, 'NFL headlines', pollHeadlines);
  every(30 * MINUTE, 'Injuries', pollInjuries);
}

client.once(Events.ClientReady, async () => {
  // Sleeper or Discord can be down when the server restarts: keep trying instead of crashing in a loop.
  for (;;) {
    try { return await start(); } catch (err) { console.error('Startup failed, trying again in 30 seconds:', err); }
    await sleep(30_000);
  }
});

for (;;) {
  try { await client.login(DISCORD_TOKEN); break; } catch (err) {
    if (err.code === 'TokenInvalid') throw new Error('Discord refused DISCORD_TOKEN. Reset it on the Bot tab and update .env.');
    console.error(`Can't reach Discord, trying again in 30 seconds: ${err.message}`);
    await sleep(30_000);
  }
}
