# Changelog

Versions follow [semantic versioning](https://semver.org).

## 2.5.0 (2026-12-23)

- **Player news works again, and faster.** It now comes from RotoWire's RSS feed: one request covers every player, checked again as soon as the feed's cached copy expires. ESPN's news service, which it replaces, refuses requests from some hosting providers.
- **Alerts you choose.** A button in `#welcome` and `/alerts` open a private menu to pick what pings you: your players, trades, the weekly recap, NFL headlines or all player news. Nobody is pinged by default.
- New `#nfl-headlines` channel, from Pro Football Rumors or any RSS feed (`HEADLINES_FEED`).
- New commands: `/trending` (most-added players still free in your league), `/unlink` and `/help`.
- Posts in Discord are cards with colors, player photos, links and times. The bot's invite now includes Embed Links; without it, posts fall back to plain text.
- `npm run check` tests a setup and says how to fix what's wrong. The bot makes its own Manager and Commissioner roles.
- **Security:** `/link` can no longer take over a team someone else has linked, and only gives Commissioner to people who can already manage the server. Team names can't add formatting or links to the bot's posts. Dependencies updated.
- If GroupMe or Discord is down when a recap is due, the other one still gets it, once, and the one that was down gets it later. Before, a Discord outage reposted the recap to GroupMe every hour.
- One service being down no longer holds up the others. Failing jobs wait longer between tries and log each error once. Requests time out, and the bot waits for Sleeper at startup instead of crashing.
- A news item or move that fails to post no longer takes the ones after it with it, and a crash partway doesn't repeat the ones already posted. During a Discord outage the bot no longer creates its channels again.
- The bot's memory file can't be left half-written by a crash.
- With a Yahoo league set, trades in the Sleeper league no longer alert GroupMe.
- Injury changes are one report per channel instead of a post per player. Channel topics are kept up to date.

## 2.4.0 (2026-12-22)

- New `playoffFinish` in src/format.js: how far each playoff team got, from the winners' bracket games played so far. Each round's losers drop out together; placement and consolation games don't count. A league's recap.local.js can use it for next year's draft order.

## 2.3.1 (2026-12-15)

- The playoff bracket stands out more in GroupMe: caps headers with emoji, seeds before names, each game on its own lines, and ✅/❌ for winners and losers.

## 2.3.0 (2026-12-15)

- The Yahoo weekly recap shows the playoff bracket from the last regular-season week on: each round's results and the next round's games with seeds and byes, then the league champion. Consolation and 3rd place games are left out.

## 2.2.0 (2026-12-10)

- The weekly recap is also posted in Discord, in a new `#weekly-recap` channel.
- The weekly recap can be customized: copy `recap.example.js` to `recap.local.js` to choose its sections and add your own. The lowest scorer's line now reads "📉 Fewest points" by default.
- The Yahoo weekly recap includes the league standings.
- The Yahoo weekly recap shows the playoff picture until the playoffs start: clinched spots and byes, eliminated teams, and who gets in with a win next week.
- The weekly recap has two new lines: the biggest bench mistake and the best pickup of the week.
- With a Yahoo league set, its trades are posted to `#transactions` when they are accepted or vetoed.
- `npm run yahoo-to-sleeper` lists the roster moves that would make a Sleeper league match a Yahoo league.

## 2.1.0 (2026-11-09)

- A league-wide `#all-player-news` channel gets every player news item and injury change, tagged with the team that rosters the player. Team `#player-news` channels still get their own players' news. `#welcome` links the new channel.

## 2.0.1 (2026-11-07)

- The Sleeper weekly recap follows the fantasy week (`leg`) instead of the NFL week, which can start over in the NFL postseason and would have reposted an old recap.
- A Yahoo league gets a recap for its final week too. Before, the recap stopped one week short once the season ended.
- GroupMe posts are cut to 1000 characters without splitting an emoji.
- The bot only keeps the last 1000 transaction and trade ids it has seen, so `data/state.json` stops growing.
- Tests cover every transaction type, the trade block, recap weeks, Yahoo's JSON and the Sleeper and ESPN requests (with `fetch` stubbed). CI tests Node 22 and 24.
- The README has a development section.

## 2.0.0 (2026-11-03)

- **Breaking:** the league Hall of Fame site moved to its own repo, [gold-jacket](https://github.com/carsoreo/gold-jacket).
  - The bot no longer builds or serves it: `npm run site`, the site's collectors and stats code, and the `SITE_PORT` setting are gone.
  - Serve the site with any static host. `SITE_URL` still links it in `#welcome`.
- Cleaner README.

## 1.7.0 (2026-11-03)

- Hall of Fame site:
  - A Trades tab: most lopsided trades, trade records, favorite trade partners, and every trade by season.
  - A biggest-steal callout and a best drafters table on the Players tab.

## 1.6.1 (2026-11-03)

- A pick's finish is ranked against every player at his position that season, kept and undrafted included. Before, "WR1" meant only the best of the WRs drafted that year.
- Keepers count as claimed before the draft, so a pick's draft spot is kept players at his position plus his order among real picks.
- A pick that never played counts as finishing last among players claimed at his position, so late-round fliers don't sink draft grades.

## 1.6.0 (2026-11-03)

- Draft value is judged within each position: a pick drafted WR47 who finished WR14 is +33. Late QBs, kickers and defenses no longer crowd the best-value lists.
- Draft grades rank managers by the total spots their picks climbed.
- A player's position is where he started most. Players who never started take their position from Sleeper's player list.

## 1.5.4 (2026-11-03)

- The site is served with `Cache-Control: no-cache`, so browsers show the latest build instead of a saved copy.

## 1.5.3 (2026-11-03)

- The lineup collector reads points by real column position. 2026 pages have an extra column, so every 2026 player's bye week was being read as his points.
- Players Yahoo shows as "Bye" are saved as unknown. When a starter is the only unknown in a lineup, his points come from the team's score.

## 1.5.2 (2026-11-03)

- Draft value counts a player's points that season on any roster, so a pick traded away is no longer a zero-point bust.
- Keeper picks match their lineups: Yahoo's keeper icon left a hidden character in the names, and the collectors now strip it.
- 2023, which Yahoo didn't mark, gets its keepers worked out from rosters. A pick counts if the same manager or team ended 2022 with the player, or if it's in the usual keeper rounds and the player was on any roster.

## 1.5.1 (2026-11-03)

- Draft grades, best-value picks and busts leave out keepers. A keeper is a pick Yahoo marks as one, or a player the same manager had at the end of the season before. Keepers are labeled on the draft board.
- The history collector saves Yahoo's keeper marks.

## 1.5.0 (2026-11-03)

- Player stats on the Hall of Fame site, from every team's weekly lineup:
  - A Players tab with the best player games, the most points left on the bench, each manager's top players, and the best and worst draft picks.
  - Each season's draft now has grades, its best-value and worst early picks, and every pick's points on the board.
  - `scripts/yahoo-lineups-browser.js` collects the lineups.

## 1.4.1 (2026-11-03)

- `#welcome` links the Hall of Fame site when `SITE_URL` is set.

## 1.4.0 (2026-11-03)

- The Hall of Fame site has motion:
  - On first load the champions step in one by one and the hash marks are chalked left to right.
  - Tabs fade in and the yellow bar slides between them.
  - Changing the season, draft year or rivalry fades the new results in.
  - With "reduce motion" turned on, everything stays as plain fades.

## 1.3.1 (2026-11-03)

- The Hall of Fame site's wording is plainer: head-to-head shows "Andrew leads 3-2" or "Tied 2-2".

## 1.3.0 (2026-11-02)

- League Hall of Fame site: champions, all-time standings, season pages with awards, record book, head-to-head rivalries and draft boards. Built with `npm run site` from your league's Yahoo history; the bot serves it when `SITE_PORT` is set. See the README.
- The record book includes the highest-scoring games (both teams' points combined).
- The site's look is a chalked football field: an end-zone masthead, champions as yard markers and chalk-ruled tables. It's built for phones, with name columns pinned while tables scroll. The design system is in DESIGN.md.
- `scripts/yahoo-history-browser.js` collects a league's past seasons from Yahoo's pages, since Yahoo's API is closed to new apps.

## 1.2.0 (2026-10-21)

- `#welcome` is read-only: members can read and react, only the bot posts. Needs the **Manage Roles** permission.

## 1.1.0 (2026-10-21)

- `/link` gives the member the server's **Manager** role, and the Sleeper commissioner also gets **Commissioner**. The bot uses roles you create yourself (matched by name) and needs the **Manage Roles** permission.
- Members who linked before this release get their roles when the bot starts.
- The `#welcome` message mentions the Manager role.

## 1.0.0 (2026-10-20)

First versioned release: the bot as it runs in The Boys' Discord and on the Oracle server.

**Discord**
- League category with `#welcome` (setup steps, kept up to date), `#transactions` and `#trade-block`
- A category per Sleeper team with `#team-moves` and `#player-news`, renamed when someone claims the team
- Trades, waiver claims (with bids), free-agent pickups and commissioner moves posted league-wide and to each team
- Short player updates from ESPN's fantasy news API and injury status changes, routed to the team that rosters the player
- `/link` connects a Discord account to a Sleeper team and @mentions the member in their team channel
- `/tradeblock add|remove|clear`, with players dropping off automatically when traded or dropped

**GroupMe** (off on the server until the Sleeper league goes live)
- `🚨🚨 A NEW TRADE IS PENDING 🚨🚨` alert when a trade appears
- Weekly recap: top 3 scorers, most points, BUM OF THE WEEK, biggest blowout and standings

**Tools**
- `npm run recap` previews a week's recap without posting it
- `npm run yahoo-auth` and an optional Yahoo recap source, waiting on Yahoo's API approval
