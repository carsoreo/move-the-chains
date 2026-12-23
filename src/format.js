// Names come from Sleeper and Yahoo users, so their markdown is escaped before Discord shows them.
export const md = (s) => String(s ?? '').replace(/[\\*_~`|[\]<>]/g, '\\$&');

export function teamName(roster, usersById) {
  const user = usersById[roster.owner_id];
  if (!user) return `Open Team ${roster.roster_id}`;
  return user.metadata?.team_name || user.display_name;
}

// Matches players across sources, which spell suffixes and accents differently ("Kenneth Walker" vs "Kenneth Walker III").
export const nameKey = (name, position = '') =>
  `${(name ?? '').normalize('NFD').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '')}|${position}`;

export function playerName(players, id) {
  const p = players[id];
  if (!p) return id;
  return `${p.full_name ?? `${p.first_name} ${p.last_name}`} (${p.position ?? '?'}, ${p.team ?? 'FA'})`;
}

const LABEL = { trade: '🔄 **Trade**', waiver: '📥 **Waiver claim**', free_agent: '🆓 **Free agent pickup**', commissioner: '🛠️ **Commissioner move**' };

export function describeTransaction(tx, players, names) {
  const lines = tx.roster_ids.map((rid) => {
    const forRoster = (map, want) => Object.entries(map ?? {}).filter(([, r]) => r === want).map(([p]) => playerName(players, p));
    const picks = (tx.draft_picks ?? [])
      .filter((d) => d.owner_id === rid)
      .map((d) => `${d.season} Rd ${d.round} pick${d.roster_id !== rid ? ` (orig. ${md(names[d.roster_id] ?? `Team ${d.roster_id}`)})` : ''}`);
    const faab = (tx.waiver_budget ?? []).filter((w) => w.receiver === rid).map((w) => `$${w.amount} FAAB`);
    const gets = [...forRoster(tx.adds, rid), ...picks, ...faab];
    // In a trade one side's drops are the other side's adds, so only list what each team gets.
    const drops = tx.type === 'trade' ? [] : forRoster(tx.drops, rid);
    const parts = [];
    if (gets.length) parts.push(`${tx.type === 'trade' ? 'gets' : 'adds'} ${gets.join(', ')}`);
    if (drops.length) parts.push(`drops ${drops.join(', ')}`);
    return parts.length ? `**${md(names[rid] ?? `Team ${rid}`)}** ${parts.join('; ')}` : null;
  }).filter(Boolean);
  const bid = tx.type === 'waiver' && tx.settings?.waiver_bid != null ? ` ($${tx.settings.waiver_bid} bid)` : '';
  return `${LABEL[tx.type] ?? tx.type}${bid}\n${lines.join('\n')}`;
}

// A Yahoo trade the league accepted or vetoed, in the same style. `t` is one of yahooTrades()'s.
export function yahooTradeText(t) {
  const vetoed = t.status === 'vetoed';
  const lines = Object.entries(t.teams).map(([key, name]) => {
    const picks = t.picks.filter((p) => p.to === key).map((p) => `Rd ${p.round} pick${p.original && p.original !== name ? ` (orig. ${md(p.original)})` : ''}`);
    const gets = [...t.players.filter((p) => p.to === key).map((p) => p.name), ...picks];
    return gets.length ? `**${md(name)}** ${vetoed ? 'was to get' : 'gets'} ${gets.join(', ')}` : null;
  }).filter(Boolean);
  return `${vetoed ? '🚫 **Trade vetoed**' : LABEL.trade}\n${lines.join('\n')}`;
}

export function welcomeText(leagueName, channels, siteUrl) {
  const site = siteUrl ? ['', `**League history:** ${siteUrl} has every past champion, the record book, head-to-head records and old drafts.`] : [];
  return [
    `👋 **Welcome to ${md(leagueName)}!** Here's how to get your team set up with the bot.`,
    '',
    '**1. Join the league on Sleeper**',
    'Ask the commissioner for the Sleeper invite link, then claim an open team. Your team gets its own category here, renamed to your team name automatically.',
    '',
    '**2. Link your Discord account**',
    'Type `/link` with your Sleeper username. You get the **Manager** role, and the bot tags you in your team\'s channel so you can find it. You only need to do this once.',
    '',
    '**3. Choose your alerts**',
    'Press the button below, or type `/alerts`, to pick what pings you: news about your players, trades, the weekly recap or NFL headlines. Nothing pings you until you choose it.',
    '',
    '**4. Use the trade block**',
    '`/tradeblock add` puts a player on your block, with what you want back if you like. `/tradeblock remove` and `/tradeblock clear` take players off.',
    `Your block shows in <#${channels.tradeBlock}>, and players come off automatically when they're traded or dropped.`,
    '',
    '**Where things get posted**',
    `• <#${channels.transactions}>: every trade, waiver claim and pickup in the league`,
    ...(channels.news ? [`• <#${channels.news}>: news and injury updates for every rostered player`] : []),
    ...(channels.headlines ? [`• <#${channels.headlines}>: NFL headlines`] : []),
    ...(channels.recap ? [`• <#${channels.recap}>: the weekly recap`] : []),
    "• **#team-moves** and **#player-news** in your team's category: your team's moves and your players' news",
    '',
    '`/help` lists every command.',
    ...site,
  ].join('\n');
}

export function tradeBlockText(name, entries, players) {
  if (!entries.length) return `🏷️ **${md(name)}** has nothing on the trade block.`;
  const lines = entries.map((e) => `• ${playerName(players, e.id)}${e.asking ? ` (asking: ${md(e.asking)})` : ''}`);
  return `🏷️ **${md(name)}** trade block:\n${lines.join('\n')}`;
}

// One item of player news: { name, headline, text }. The first line is what a phone notification shows.
export const playerUpdateText = ({ name, headline, text }) => `📰 **${md(name)}**: ${md(short(headline, 250))}${text ? `\n${md(short(text, 700))}` : ''}`;
export const headlineText = ({ title, text }) => `📰 **${md(short(title, 250))}**${text ? `\n${md(short(text, 700))}` : ''}`;
const short = (s, max) => (s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, '')}…` : s);

// Injury status changes since the last look, as one post: [{ name, from, to }].
export const injuryText = (changes) => ['🚑 **Injury report**', ...changes.map((c) => `• **${md(c.name)}**: ${c.from ?? 'Healthy'} → ${c.to ?? 'Healthy'}`)].join('\n');

// The most-added players on Sleeper who are still free in this league. `trending` is [{ player_id, count }].
export function trendingText(trending, players, ownerOf, top = 10) {
  const free = trending.filter((t) => players[t.player_id] && !(t.player_id in ownerOf)).slice(0, top);
  if (!free.length) return 'Every trending player is already on a team in this league.';
  return ['📈 **Most added on Sleeper in the last 24 hours, still free in this league**',
    ...free.map((t, i) => `${i + 1}. **${md(playerName(players, t.player_id))}**: ${t.count.toLocaleString('en-US')} adds`)].join('\n');
}

export const COLORS = { trade: 0xe8c547, waiver: 0x3498db, free_agent: 0x2ecc71, commissioner: 0x95a5a6, news: 0x5865f2, injury: 0xe74c3c, recap: 0xe8c547 };

// A Discord message from one of these texts: the first line as the message (what a notification shows), the rest in an
// embed below it. `ping` is a list of member ids; nobody else can be mentioned, whatever the text says.
export function card(text, { color, thumb, url, link, footer, at, ping = [] } = {}) {
  const [first, ...rest] = text.split('\n');
  const body = rest.join('\n').trim(), who = ping.slice(0, 50);
  const embeds = body ? split(body, 4000).map((description) => ({ description, color })) : url ? [{ color }] : [];
  if (embeds.length) {
    if (url) Object.assign(embeds[0], { title: link, url });
    if (thumb) embeds[0].thumbnail = { url: thumb };
    if (footer) embeds.at(-1).footer = { text: footer };
    if (at) embeds.at(-1).timestamp = new Date(at).toISOString();
  }
  return { content: [first, ...who.map((id) => `<@${id}>`)].join(' '), embeds, allowedMentions: { users: who } };
}

// GroupMe has no markdown and caps posts at 1000 characters; cut by code point so an emoji isn't split in half.
export const groupmeText = (text) => [...text.replaceAll('**', '')].slice(0, 1000).join('');
// Joins pieces with `sep` into as few posts as fit under the cap.
const pack = (pieces, sep, cap) => pieces.reduce((parts, p) => {
  const joined = `${parts.at(-1)}${sep}${p}`;
  if (parts.length && [...joined].length <= cap) parts[parts.length - 1] = joined;
  else parts.push(p);
  return parts;
}, []);
// Splits a text into parts under the cap, at blank lines so no block is cut in half. A block that alone is over the cap
// is split at line breaks, and a line over the cap by code point.
export function split(text, cap) {
  const line = new RegExp(`[^]{1,${cap}}`, 'gu');
  const fit = (block) => ([...block].length <= cap ? [block] : pack(block.split('\n').flatMap((l) => l.match(line) ?? ['']), '\n', cap));
  return pack(text.split('\n\n').flatMap(fit), '\n\n', cap);
}
export const groupmeParts = (text) => split(text, 1000).map(groupmeText);

// The Sleeper week to recap: the one before the current fantasy week, during the season. Uses `leg`, the fantasy
// week, which keeps counting through the NFL postseason; `week` can start over then, which would repeat an old recap.
export function sleeperRecapWeek(nfl) {
  const current = nfl.leg ?? nfl.week;
  return ['regular', 'post'].includes(nfl.season_type) && current >= 2 ? current - 1 : null;
}

// The same week shape from either league source:
// { week, games: [[{ name, points }, …]], starters: [{ id, name, team, points, slot, pos }], bench?: the same with slot 'BN',
//   adds?: [{ id, team }], standings?: [{ name, wins, losses, ties, points }] }
// `slot` is the lineup slot a player was in and `pos` the positions he can play; `adds` are the week's waiver and
// free-agent pickups. `slots` is the league's roster_positions and `txs` the week's transactions.
export function sleeperWeek(week, matchups, names, players, rosters = [], slots = [], txs = []) {
  const name = (rid) => names[rid] ?? `Team ${rid}`;
  const games = Object.values(Object.groupBy(matchups.filter((m) => m.matchup_id), (m) => m.matchup_id))
    .map((g) => g.map((m) => ({ name: name(m.roster_id), points: m.custom_points ?? m.points ?? 0 }))); // custom_points: a commissioner's score override
  const starting = slots.filter((s) => s !== 'BN');
  const away = new Set(rosters.flatMap((r) => [...(r.reserve ?? []), ...(r.taxi ?? [])])); // shortcut: today's IR and taxi squads, not that week's
  const lineup = matchups.flatMap((m) => [
    ...(m.starters ?? []).map((p, i) => [p, starting[i]]),
    ...(m.players ?? []).filter((p) => !m.starters?.includes(p) && !away.has(p)).map((p) => [p, 'BN']),
  ].filter(([p]) => p !== '0') // Sleeper's placeholder for an empty starting slot
    .map(([p, slot]) => ({ id: p, name: playerName(players, p), team: name(m.roster_id), points: m.players_points?.[p] ?? 0, slot, pos: players[p]?.fantasy_positions ?? [players[p]?.position] })));
  const starters = lineup.filter((p) => p.slot !== 'BN');
  const bench = lineup.filter((p) => p.slot === 'BN');
  const adds = txs.filter((t) => t.status === 'complete' && ['waiver', 'free_agent'].includes(t.type))
    .flatMap((t) => Object.entries(t.adds ?? {}).map(([id, rid]) => ({ id, team: name(rid) })));
  // Sleeper ranks by wins, then points for.
  const pf = (r) => (r.settings?.fpts ?? 0) + (r.settings?.fpts_decimal ?? 0) / 100;
  const standings = rosters
    .map((r) => ({ name: name(r.roster_id), wins: r.settings?.wins ?? 0, losses: r.settings?.losses ?? 0, ties: r.settings?.ties ?? 0, points: pf(r) }))
    .toSorted((a, b) => b.wins - a.wins || b.points - a.points);
  return { week, games, starters, bench, adds, standings };
}

const pts = (n) => n.toFixed(2);
const byPoints = (games) => games.flat().toSorted((a, b) => b.points - a.points);
// Flex slots and the positions they take, under Sleeper's names and Yahoo's.
const FLEX = { FLEX: 'RB WR TE', 'W/R/T': 'RB WR TE', WRRB_FLEX: 'RB WR', 'W/R': 'RB WR', REC_FLEX: 'WR TE', 'W/T': 'WR TE', SUPER_FLEX: 'QB RB WR TE', 'Q/W/R/T': 'QB RB WR TE', IDP_FLEX: 'DL LB DB' };
// Whether a player with these positions may start in this lineup slot.
export const fits = (slot, pos) => pos.some((p) => p === slot || FLEX[slot]?.split(' ').includes(p));

// The parts a recap can have, each a function of the week that returns its lines.
// How far each playoff team got, from the winners' bracket games played so far. `keys` are the playoff teams, `weeks`
// a list of game lists ({ winner, teams: [{ key }] }); other games, such as placement or consolation games, are ignored.
// The teams still alive share the top places; each round's losers take the places just below them, as one group.
// Returns [{ lo, hi, keys, alive }] from 1st place down. A week counts once Yahoo names a winner for each of its games.
export function playoffFinish(keys, weeks) {
  const groups = [{ lo: 1, hi: keys.length, keys: [...keys], alive: true }];
  for (const games of weeks) {
    const top = groups[0];
    if (top.keys.length < 2) break;
    const played = games.filter((m) => m.teams.length === 2 && m.teams.every((t) => top.keys.includes(t.key)));
    if (!played.length || played.some((m) => !m.winner)) break; // later rounds wait for this one
    const losers = played.map((m) => m.teams.find((t) => t.key !== m.winner).key);
    const left = top.keys.filter((k) => !losers.includes(k));
    groups.splice(0, 1, { lo: 1, hi: left.length, keys: left, alive: left.length > 1 }, { lo: left.length + 1, hi: top.hi, keys: losers, alive: false });
  }
  return groups;
}

export const recapSections = {
  top: ({ starters }) => ['🔥 Top scorers:', ...starters.toSorted((a, b) => b.points - a.points).slice(0, 3)
    .map((s, i) => `${i + 1}. ${s.name}: ${pts(s.points)} for ${s.team}`)],
  high: ({ games }) => byPoints(games).slice(0, 1).map((t) => `📈 Most points: ${t.name} (${pts(t.points)})`),
  low: ({ games }) => byPoints(games).slice(-1).map((t) => `📉 Fewest points: ${t.name} (${pts(t.points)})`),
  blowout: ({ games }) => {
    const played = games.filter((g) => g.length === 2).map((g) => g.toSorted((a, b) => b.points - a.points));
    if (!played.length) return [];
    const [w, l] = played.toSorted((a, b) => (b[0].points - b[1].points) - (a[0].points - a[1].points))[0];
    return [`💥 Biggest blowout: ${w.name} beat ${l.name} by ${pts(w.points - l.points)} (${pts(w.points)} to ${pts(l.points)})`];
  },
  // shortcut: the single worst swap in the league, not the gap to a team's best possible lineup; sum the swaps if that's wanted.
  bench: ({ starters, bench = [] }) => bench
    .flatMap((b) => starters.filter((s) => s.team === b.team && fits(s.slot, b.pos)).map((s) => ({ b, s, lost: b.points - s.points })))
    .filter((x) => x.lost > 0).toSorted((x, y) => y.lost - x.lost).slice(0, 1)
    .map(({ b, s, lost }) => `🪑 Biggest bench mistake: ${b.team} sat ${b.name} (${pts(b.points)}) for ${s.name} (${pts(s.points)}), ${pts(lost)} points lost`),
  pickup: ({ starters, adds = [] }) => starters.filter((s) => adds.some((a) => a.id === s.id && a.team === s.team))
    .toSorted((a, b) => b.points - a.points).slice(0, 1)
    .map((s) => `🛒 Best pickup of the week: ${s.name}, ${pts(s.points)} for ${s.team}`),
  standings: ({ standings = [] }) => (standings.length ? ['🏆 Standings:', ...recordTable(standings)] : []),
  playoffs: ({ week, standings = [], playoffs }) => {
    if (!playoffs?.teams || !playoffs.remaining.length) return [];
    const byes = 2 ** Math.ceil(Math.log2(playoffs.teams)) - playoffs.teams;
    const [seed1, bye, spot] = [1, byes, playoffs.teams].map((n) => race(standings, playoffs.remaining, n));
    if (!spot) return [];
    const said = new Set(); // a team is named once per half, under the best thing it has or can win
    const line = (label, r, flag) => {
      const names = standings.filter((t) => r?.get(t.key)[flag] && !said.has(t.key)).map((t) => (said.add(t.key), t.name));
      return names.length ? [`${label}: ${names.join(', ')}`] : [];
    };
    const done = [...line('✅ Clinched a bye', bye, 'clinched'), ...line('✅ Clinched a playoff spot', spot, 'clinched'), ...line('❌ Eliminated', spot, 'out')];
    const open = (r) => new Map([...r].map(([k, v]) => [k, { ...v, alive: !v.clinched && !v.out }]));
    said.clear();
    for (const t of standings) if (spot.get(t.key).out) said.add(t.key);
    const next = [...line(`• Win and take the 1 seed${byes ? ' and a bye' : ''}`, seed1, 'winIn'), ...line('• Win and get a bye', bye, 'winIn'), ...line('• Win and in', spot, 'winIn'),
      // With one week left, a team that winning doesn't put in needs other results; with more, it may still win its way in.
      ...line('• Still in the hunt for a bye', bye && open(bye), 'alive'), ...line(playoffs.remaining.length > 1 ? '• Still alive' : '• Needs help to get in', open(spot), 'alive')];
    return ['🎟️ Playoff picture:', ...done, ...(next.length ? ['', `Week ${week + 1}:`, ...next] : [])];
  },
  // The winners' bracket (Yahoo only): this week's playoff results and next week's games, with seeds.
  bracket: ({ week, standings = [], playoffs: p }) => {
    if (!p?.rounds?.length) return [];
    const team = new Map(standings.map((t) => [t.key, t]));
    // GroupMe shows plain text only, so headers are caps with emoji, and each game gets its own block.
    const name = (k) => team.get(k)?.name ?? k;
    const seeded = (k) => `(${team.get(k)?.seed ?? '?'}) ${name(k)}`;
    const label = (w) => (w === p.end ? 'CHAMPIONSHIP' : w === p.end - 1 ? 'SEMIFINALS' : `ROUND ${w - p.start + 1}`);
    const alive = new Set(standings.filter((t) => t.seed && t.seed <= p.teams).map((t) => t.key));
    // GroupMe posts split at blank lines, so a header has no blank line before its first game.
    const block = (header, games) => [header, ...games.flatMap((g, i) => (i ? ['', ...g] : g))];
    const out = [];
    for (const { week: w, games } of p.rounds) {
      // A game between two teams still alive is a bracket game; any other (a 3rd place game) is left out.
      const pairs = games.filter((g) => g.teams.length === 2 && g.teams.every((t) => alive.has(t.key)))
        .map((g) => g.teams.toSorted((a, b) => (team.get(a.key)?.seed ?? 99) - (team.get(b.key)?.seed ?? 99)));
      if (w > week) {
        if (!pairs.length) continue; // Yahoo hasn't set next week's games yet
        const byes = [...alive].filter((k) => !pairs.flat().some((t) => t.key === k));
        out.push('', ...block(`🏈 ${label(w)} · WEEK ${w} 🏈`, pairs.map(([a, b]) => [seeded(a.key), `🆚 ${seeded(b.key)}`])),
          ...(byes.length ? ['', `😴 Bye: ${byes.map(seeded).join(', ')}`] : []));
        continue;
      }
      const results = pairs.map((pair) => {
        // Yahoo names the winner, tiebreaks included; points decide if it hasn't yet.
        const win = pair.find((t) => t.key === games.find((g) => g.teams.includes(pair[0]))?.winner) ?? pair.toSorted((a, b) => b.points - a.points)[0];
        const lose = pair.find((t) => t !== win);
        alive.delete(lose.key);
        return { win, lose };
      });
      if (w < week || !results.length) continue;
      const final = w === p.end && results.length === 1;
      out.push('', ...block(final ? '🏆 CHAMPIONSHIP RESULT 🏆' : `🏆 ${w === p.end - 1 ? 'SEMIFINAL' : label(w)} RESULTS 🏆`,
        results.map(({ win, lose }) => [`${final ? '👑' : '✅'} ${seeded(win.key)}: ${pts(win.points)}`, `❌ ${seeded(lose.key)}: ${pts(lose.points)}`])));
      if (final) out.push('', '👑👑 LEAGUE CHAMPION 👑👑', name(results[0].win.key));
    }
    return out.slice(1);
  },
};

// Where each team stands for a top-`spots` finish, from every win/loss/tie outcome of the games left. A tie counts
// half a win, as in Yahoo's win-percentage ranking. `remaining` is the weeks left, each a list of [teamKey, teamKey].
// Teams level on record go to a tiebreaker nobody can know yet, so a team has clinched only if it finishes inside
// while losing every tiebreak, and is out only if it misses while winning them all. winIn: winning its next game is enough.
export function race(standings, remaining, spots) {
  const games = remaining.flat();
  if (!spots || games.length > 10) return null; // shortcut: 3^games outcomes, fine for the last two weeks of a 10-team league; sample instead if a league needs more
  const res = new Map(standings.map((t) => [t.key, { clinched: true, out: true, winIn: remaining[0].flat().includes(t.key) }]));
  for (let n = 0; n < 3 ** games.length; n++) {
    const wins = new Map(standings.map((t) => [t.key, t.wins + t.ties / 2]));
    const results = games.map((g, i) => Math.floor(n / 3 ** i) % 3); // 0 or 1: that side wins, 2: a tie
    const winners = games.map((g, i) => g[results[i]]); // undefined for a tie
    games.forEach((g, i) => { for (const k of results[i] === 2 ? g : [winners[i]]) wins.set(k, wins.get(k) + (results[i] === 2 ? 0.5 : 1)); });
    for (const [k, r] of res) {
      const others = [...wins].filter(([o]) => o !== k).map(([, w]) => w);
      const safe = others.filter((w) => w >= wins.get(k)).length < spots;
      if (!safe) r.clinched = false;
      if (others.filter((w) => w > wins.get(k)).length < spots) r.out = false;
      if (!safe && winners.slice(0, remaining[0].length).includes(k)) r.winIn = false;
    }
  }
  for (const r of res.values()) if (r.clinched) r.winIn = false;
  return res;
}
export const recordTable = (rows) => rows.map((t, i) => `${i + 1}. ${t.name} ${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''} (${pts(t.points)})`);
export const RECAP_SECTIONS = ['top', ['high', 'low'], 'blowout', ['bench', 'pickup'], 'standings', 'playoffs', 'bracket'];

// `sections` lists the recap's blocks in order. An entry is a recapSections name or any other text, printed as is;
// an array of entries makes one block with no blank lines inside.
export function weeklyRecap(week, sections = RECAP_SECTIONS) {
  if (!week.starters.some((s) => s.points > 0)) return null; // empty rosters or no games yet
  const blocks = sections.map((block) => [block].flat().flatMap((s) => recapSections[s]?.(week) ?? s ?? []).join('\n'));
  return [`🏈 Week ${week.week} recap`, ...blocks.filter(Boolean)].join('\n\n');
}
