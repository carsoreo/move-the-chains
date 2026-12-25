# move-the-chains

[![test](https://github.com/carsoreo/move-the-chains/actions/workflows/test.yml/badge.svg)](https://github.com/carsoreo/move-the-chains/actions/workflows/test.yml)

**CO Fantasy Bot** connects a [Sleeper](https://sleeper.com) fantasy football league to a Discord server and, optionally, a GroupMe chat.

- **On Discord:** every team gets its own channels for roster moves and player news, and the league shares channels for transactions and a trade block.
- **On GroupMe:** the bot posts trade alerts and a weekly recap.

The league's history site lives in its own repo, [gold-jacket](https://github.com/carsoreo/gold-jacket). It can use the same Yahoo keys to refresh itself every week ([how](https://github.com/carsoreo/gold-jacket#weekly-refresh)).

## Features

### Discord

- **Team channels.** A **League** category holds the shared channels:
  - `#welcome`: read-only setup steps, kept up to date by the bot.
  - `#transactions` and `#trade-block`.
  - `#all-player-news`: news and injury updates for every rostered player, tagged with their team.
  - `#nfl-headlines`: league-wide NFL news.
  - `#weekly-recap`: the weekly recap (the same one GroupMe gets, shown below), once a week's games are final.

  Each Sleeper team gets its own category, named after the team, with:
  - `#team-moves`: that team's trades, waiver claims and pickups.
  - `#player-news`: news and injury updates for that team's players.
- **New owners.** Unclaimed teams show as "Open Team N". When someone claims a team on Sleeper, its category is renamed and the bot welcomes them.
- **Alerts you choose.** Nobody is pinged by default. The **Choose my alerts** button in `#welcome`, or `/alerts`, opens a private menu where each member picks what pings them: their own players' news, trades, the weekly recap, NFL headlines or all player news.
- **Transactions.** Every minute the bot checks Sleeper and posts completed moves to `#transactions` and to each team involved:
  - Trades, including draft picks and FAAB.
  - Waiver claims, with the winning bid.
  - Free-agent pickups and commissioner moves.
  - With a [Yahoo league](#yahoo-leagues) set, its trades too, in `#transactions` only: once when a trade is accepted, or when it is vetoed.
- **Player news.** Short updates from [RotoWire's RSS feed](https://www.rotowire.com/rss/) go to the `#player-news` of the team that rosters the player and to `#all-player-news`, with the player's photo and a link. The bot checks again as soon as the feed's cached copy expires, so news arrives within about five minutes of RotoWire publishing it. Injury status changes from Sleeper's daily player list are posted as one report.
- **NFL headlines.** `#nfl-headlines` follows [Pro Football Rumors](https://www.profootballrumors.com). Set `HEADLINES_FEED` to use another RSS feed, or to `off`.
- **Linking and roles.** `/link sleeper_username` connects a Discord account to a Sleeper team, mentions the member in their team channel, and gives them the **Manager** role. The bot makes the role if the server doesn't have one, with no special permissions. If your own Manager role can manage the server or its members, `/link` won't hand it out.
  - A Sleeper account can be linked to one Discord account. `/unlink` undoes it; someone who can manage the server can unlink anyone.
  - Sleeper has no way to prove who owns a username, so the league commissioner only gets the **Commissioner** role if they can already manage the Discord server.
- **`/trending`** lists the most-added players on Sleeper who are still free in your league.
- **Trade block.**
  - `/tradeblock add|remove|clear` manages a team's block, with player names autocompleted from its roster and an optional asking price.
  - Each team keeps one message in `#trade-block`.
  - Players drop off the block when they're traded or released.

#### Commands

| Command | What it does |
|---|---|
| `/help` | What the bot does, and every command |
| `/link sleeper_username` | Connects you to your Sleeper team |
| `/unlink` | Undoes it. With Manage Server, `/unlink member` does it for someone else |
| `/alerts` | Choose what pings you |
| `/tradeblock add`, `remove`, `clear` | Manage your trade block |
| `/trending` | The most-added players still free in your league |

### GroupMe

- **Trade alert:** "🚨🚨 A NEW TRADE IS PENDING 🚨🚨" when a trade is proposed on Sleeper, with no details. Off while a [Yahoo league](#yahoo-leagues) is set, since that is the league being played.
- **Weekly recap** once a week's games are final:

```
🏈 Week 7 recap

🔥 Top scorers:
1. Christian McCaffrey (RB, SF): 34.80 for The Durham Haribon
2. Amon-Ra St. Brown (WR, DET): 29.60 for Ryan's Ravenous Team
3. Jahmyr Gibbs (RB, DET): 24.90 for The Downtown Champs

📈 Most points: The Durham Haribon (142.36)
📉 Fewest points: Ryan's Ravenous Team (88.12)

💥 Biggest blowout: The Durham Haribon beat Ryan's Ravenous Team by 54.24 (142.36 to 88.12)

🪑 Biggest bench mistake: The Downtown Champs sat Jaylen Waddle (WR, MIA) (22.40) for Zay Flowers (WR, BAL) (6.10), 16.30 points lost
🛒 Best pickup of the week: Tyrone Tracy Jr. (RB, NYG), 19.70 for Ryan's Ravenous Team

🏆 Standings:
1. The Durham Haribon 6-1 (820.00)
2. Ryan's Ravenous Team 5-2 (803.07)
...
```

Top scorers count starters only. Standings use Sleeper's tiebreaker: wins, then points for. The bench mistake is the benched player who most outscored a starter he could have replaced, in the same position or in a flex slot that takes it; the best pickup is the top-scoring starter his team added from waivers or free agency that week. Either line is left out when there is nothing to report.

To change the recap, copy `recap.example.js` to `recap.local.js` and edit it: pick which sections it has and in what order, and add lines of your own, such as a league in-joke or a rivalry table. Git ignores `recap.local.js`, so it stays on your machine; copy it to the server yourself.

### Notes

- On first run the bot records existing transactions and news without posting them, so a fresh start doesn't flood the channels. The one thing it does post is the last finished week's recap, once.
- Sleeper caches its API for up to ten minutes, so new moves can take that long to appear.
- `npm run recap` prints the latest recap without posting it. `npm run recap -- <week> [leagueId]` prints a week of a Sleeper league.
- A recap longer than GroupMe's 1000 characters goes out as two or more posts, split between sections.
- `npm run yahoo-to-sleeper` lists what a commissioner has to change in Sleeper (drops, adds, moves, starters) to match the Yahoo league's rosters. It only prints; it changes nothing in either league.

## Setup

Requirements:
- [Node.js](https://nodejs.org) 22.15 or newer.
- A Discord server you manage.
- A Sleeper league.

### 1. Create the Discord bot

1. At https://discord.com/developers/applications, choose **New Application** and name it.
2. On the **Bot** tab, choose **Reset Token** and copy the token. Discord shows it only once.
3. On the **General Information** tab, copy the **Application ID**.
4. Invite the bot with this link, replacing `APP_ID`:
   ```
   https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot+applications.commands&permissions=268520464
   ```
   This grants View Channels, Send Messages, Embed Links, Read Message History, Manage Channels and Manage Roles.
5. Turn on **User Settings → Advanced → Developer Mode**, then right-click your server and choose **Copy Server ID**.

### 2. Configure and run

```bash
git clone https://github.com/carsoreo/move-the-chains.git
cd move-the-chains
npm install
cp .env.example .env
```

| Setting | Value |
|---|---|
| `DISCORD_TOKEN` | The bot token from step 1.2 |
| `GUILD_ID` | The server ID from step 1.5 |
| `LEAGUE_ID` | The number in your Sleeper league's URL (`sleeper.com/leagues/<LEAGUE_ID>`). Each new season has a new ID. |
| `GROUPME_BOT_ID` | Optional. See step 3. |
| `HEADLINES_FEED` | Optional. An RSS feed for `#nfl-headlines`, or `off`. |
| `SITE_URL` | Optional. A league history site to link in `#welcome`. |

Check it, then start it:

```bash
npm run check   # tests every setting and says how to fix what's wrong; changes nothing
npm start
```

The bot builds its channels and roles on the first run. If you already have **Manager** or **Commissioner** roles, it uses them; its own role must sit above them.

Tip: with alerts in place, set **Server Settings → Overview → Default Notification Settings** to **Only @mentions**. Then a phone only buzzes for what its owner picked.

`.env` holds your secrets, and `data/state.json` holds the bot's memory: channels, links, trade blocks and what it has posted. Both are gitignored. Back up `data/state.json`; without it the bot forgets links and trade blocks.

### 3. Connect GroupMe (optional)

1. At https://dev.groupme.com/bots, choose **Create Bot**, pick your group, and leave **Callback URL** blank.
2. Set `GROUPME_BOT_ID` to its Bot ID and restart. Keep the ID private: anyone with it can post as the bot.

### 4. Host it on Oracle Cloud (free)

Oracle's **Always Free** tier includes a small server that easily runs the bot, which peaks at about 130 MB of memory.

1. Create an SSH key:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/oracle_ff_bot
   ```
2. Sign up at https://www.oracle.com/cloud/free/. A card is needed for verification, but Always Free resources aren't charged.
3. Create the network: **Networking → Virtual cloud networks → Start VCN Wizard → Create VCN with Internet Connectivity**.
4. Create the server under **Compute → Instances → Create instance**:
   - **Image:** Canonical Ubuntu 24.04
   - **Shape:** VM.Standard.E2.1.Micro (Always Free-eligible), in an availability domain that offers it
   - **Networking:** the new VCN's public subnet, with a public IPv4 address
   - **SSH keys:** the contents of `~/.ssh/oracle_ff_bot.pub`
5. Install the bot, replacing `SERVER_IP`:
   ```bash
   ssh -i ~/.ssh/oracle_ff_bot ubuntu@SERVER_IP
   sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs git
   sudo npm install -g pm2
   git clone https://github.com/carsoreo/move-the-chains.git && cd move-the-chains && npm ci --omit=dev && mkdir -p data
   ```
6. Copy your settings and the bot's memory. Stop any local copy first, or both will post everything:
   ```bash
   scp -i ~/.ssh/oracle_ff_bot .env ubuntu@SERVER_IP:move-the-chains/.env
   scp -i ~/.ssh/oracle_ff_bot data/state.json ubuntu@SERVER_IP:move-the-chains/data/state.json
   ```
7. Start it and keep it running across crashes and reboots:
   ```bash
   cd move-the-chains && chmod 600 .env
   pm2 start npm --name ff-bot -- start && pm2 save
   pm2 startup   # then run the command it prints
   pm2 install pm2-logrotate   # keeps the logs from filling the disk
   ```

To deploy an update, run on the server:

```bash
cd move-the-chains && git pull && npm ci --omit=dev && pm2 restart ff-bot
```

After editing `.env`, for example for a new season's `LEAGUE_ID`, run `pm2 restart ff-bot --update-env`.

## Yahoo leagues

The weekly recap can read a Yahoo league instead of Sleeper. Yahoo only serves fantasy data to approved apps, so apply at https://sports.yahoo.com/developer/access/ first.

1. Create an app at https://developer.yahoo.com/apps/create/:
   - **Redirect URI:** `https://localhost:8080`
   - **API Permissions:** Fantasy Sports → Read
2. In `.env`, set:
   - `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET` from the app.
   - `YAHOO_LEAGUE_ID` to the league number from the Yahoo URL.
3. Run `npm run yahoo-auth` and follow the prompts. It saves `YAHOO_REFRESH_TOKEN` to `.env`.

With `YAHOO_LEAGUE_ID` set, the bot also checks the Yahoo league every two minutes and posts each trade to `#transactions` when it is accepted or vetoed. On first run it records the existing trades without posting them.

The Yahoo recap includes the league standings and, until the playoffs start, the playoff picture: who has clinched a spot or a bye, who is eliminated, and who gets in with a win next week. From the last regular-season week on, it also shows the playoff bracket: each round's results and the next round's games, with seeds and byes, then the league champion.

Remove `YAHOO_LEAGUE_ID` to switch the recap back to Sleeper.

## Development

```bash
npm install
npm test
```

Tests use Node's built-in runner and never touch the network. `test/bot.test.js` runs the whole bot against a pretend Discord server and pretend APIs.

| Path | What's in it |
|---|---|
| `src/bot.js` | The Discord client: channels, slash commands, roles and the polling loops |
| `src/format.js` | Every message the bot posts, and the recap logic |
| `src/news.js` | The RSS feeds, and matching news to rostered players |
| `src/alerts.js` | Who gets pinged for what, and the alerts menu |
| `src/loop.js` | The polling loop: repeats a job and backs off while it fails |
| `src/sleeper.js` | Sleeper's API and its cached player list |
| `src/yahoo.js` | Yahoo's Fantasy API, for recaps and trade alerts from a Yahoo league |
| `scripts/` | `npm run check`, `recap`, `yahoo-auth` and `yahoo-to-sleeper` |
| `test/fake/` | The pretend Discord server the tests use |

To try a change, run it against a test Discord server with its own `.env`. Never run a second copy against the real server while the production bot is up, or both will post everything.

CI runs the tests on Node 22 and 24 for every push.

## Support

If this saved you some time, you can buy me a coffee. It stays free either way.

[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-187542?style=for-the-badge&logo=buymeacoffee&logoColor=white)](https://buymeacoffee.com/carsore)

## License

[MIT](LICENSE)
